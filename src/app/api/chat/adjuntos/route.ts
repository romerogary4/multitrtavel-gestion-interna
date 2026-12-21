import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ruta, json, fallo, limitar } from "@/lib/asistencia/servidor";
import { conversacionDe, idValido, UUID } from "@/lib/chat/servidor";
import { guardarAdjunto, MAX_ADJUNTOS } from "@/lib/chat/archivos";
import { avisarChat } from "@/lib/chat/eventos";

// POST multipart: conv, texto?, respondeA?, archivo (hasta 4) → crea un mensaje con fotos o PDF.
export const POST = ruta({}, async ({ req, session }) => {
  const uid = session.user.id;
  limitar(`chat-adj:${uid}`, 15, 60_000);
  const fd = await req.formData();
  const conv = idValido(String(fd.get("conv") ?? ""));
  const texto = String(fd.get("texto") ?? "").trim().slice(0, 4000);
  const respondeA = String(fd.get("respondeA") ?? "") || null;
  if (respondeA && !UUID.test(respondeA)) return fallo("Respuesta no válida", 400);
  await conversacionDe(conv, uid);
  const archivos = fd.getAll("archivo").filter((x): x is File => typeof x !== "string" && x.size > 0);
  if (!archivos.length) return fallo("Falta el archivo", 400);
  if (archivos.length > MAX_ADJUNTOS) return fallo(`Máximo ${MAX_ADJUNTOS} archivos por mensaje`, 400);
  if (respondeA) {
    const ok = await db.execute(sql`SELECT 1 FROM chat_mensaje WHERE id = ${respondeA}::uuid AND conversacion_id = ${conv}::uuid`);
    if (!ok.rows.length) return fallo("El mensaje al que respondes no existe", 400);
  }
  let guardados;
  try { guardados = await Promise.all(archivos.map(guardarAdjunto)); }
  catch (e: any) { return fallo(e?.message ?? "Archivo no válido", 400); }

  const id = await db.transaction(async (tx) => {
    const r = await tx.execute(sql`INSERT INTO chat_mensaje (conversacion_id, autor_id, texto, responde_a) VALUES (${conv}::uuid, ${uid}, ${texto}, ${respondeA}::uuid) RETURNING id`);
    const mid = (r.rows[0] as any).id;
    for (const g of guardados) await tx.execute(sql`INSERT INTO chat_adjunto (mensaje_id, ruta, nombre, mime, bytes) VALUES (${mid}::uuid, ${g.ruta}, ${g.nombre}, ${g.mime}, ${g.bytes})`);
    await tx.execute(sql`INSERT INTO chat_lectura (conversacion_id, user_id, leido_hasta) VALUES (${conv}::uuid, ${uid}, now()) ON CONFLICT (conversacion_id, user_id) DO UPDATE SET leido_hasta = now()`);
    return mid;
  });
  await avisarChat(conv);
  return json({ id }, 201);
});
