import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ruta, json, fallo, limitar } from "@/lib/asistencia/servidor";
import { guardarSticker } from "@/lib/chat/archivos";

// GET → MIS stickers (los que he creado o guardado de otras personas).
export const GET = ruta({}, async ({ session }) => {
  const uid = session.user.id;
  const r = await db.execute(sql`
    SELECT s.id, s.nombre, u.name AS autor, s.creado_por
    FROM chat_sticker_guardado g
    JOIN chat_sticker s ON s.id = g.sticker_id
    JOIN "user" u ON u.id = s.creado_por
    WHERE g.user_id = ${uid} AND g.activo = true
    ORDER BY g.guardado_en DESC LIMIT 300`);
  return json({ stickers: (r.rows as any[]).map((s) => ({ id: s.id, nombre: s.nombre, autor: s.autor, mio: s.creado_por === uid })) });
});

// POST multipart { nombre, archivo } → crea un sticker y lo guarda en mi colección.
export const POST = ruta({}, async ({ req, session }) => {
  const uid = session.user.id;
  limitar(`chat-stk:${uid}`, 60, 60_000); // permite subir un pack entero de una vez
  const fd = await req.formData();
  const nombre = String(fd.get("nombre") ?? "").trim().slice(0, 40);
  const archivo = fd.get("archivo");
  if (!nombre) return fallo("Ponle un nombre al sticker", 400);
  if (!archivo || typeof archivo === "string" || archivo.size === 0) return fallo("Falta la imagen", 400);
  let g;
  try { g = await guardarSticker(archivo); } catch (e: any) { return fallo(e?.message ?? "Imagen no válida", 400); }
  const id = await db.transaction(async (tx) => {
    const r = await tx.execute(sql`INSERT INTO chat_sticker (nombre, ruta, mime, creado_por) VALUES (${nombre}, ${g.ruta}, ${g.mime}, ${uid}) RETURNING id`);
    const sid = (r.rows[0] as any).id;
    await tx.execute(sql`INSERT INTO chat_sticker_guardado (user_id, sticker_id) VALUES (${uid}, ${sid}::uuid)`);
    return sid;
  });
  return json({ id }, 201);
});
