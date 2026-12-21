import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ruta, json, fallo, leerJson, limitar } from "@/lib/asistencia/servidor";
import { guardarSticker } from "@/lib/chat/archivos";

// POST { url, nombre? } → guarda un GIF de Giphy como sticker en mi colección (el archivo se copia al servidor).
export const POST = ruta({}, async ({ req, session }) => {
  const uid = session.user.id;
  limitar(`chat-stk-gif:${uid}`, 30, 60_000);
  const { url, nombre } = await leerJson(req, z.object({ url: z.string().url().max(600), nombre: z.string().max(40).optional() }));
  if (!/^https:\/\/media\d*\.giphy\.com\//.test(url)) return fallo("Solo se pueden guardar GIFs de Giphy", 400);
  let archivo: File;
  try {
    const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!r.ok) return fallo("No se pudo descargar el GIF", 502);
    const buf = await r.arrayBuffer();
    archivo = new File([buf], "gif.gif", { type: "image/gif" });
  } catch { return fallo("No se pudo descargar el GIF", 502); }
  let g;
  try { g = await guardarSticker(archivo); } catch (e: any) { return fallo(e?.message ?? "GIF no válido", 400); }
  const id = await db.transaction(async (tx) => {
    const r = await tx.execute(sql`INSERT INTO chat_sticker (nombre, ruta, mime, creado_por) VALUES (${(nombre ?? "GIF").trim() || "GIF"}, ${g.ruta}, ${g.mime}, ${uid}) RETURNING id`);
    const sid = (r.rows[0] as any).id;
    await tx.execute(sql`INSERT INTO chat_sticker_guardado (user_id, sticker_id) VALUES (${uid}, ${sid}::uuid)`);
    return sid;
  });
  return json({ id }, 201);
});
