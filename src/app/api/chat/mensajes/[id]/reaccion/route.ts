import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ruta, json, fallo, leerJson } from "@/lib/asistencia/servidor";
import { conversacionDe, idValido } from "@/lib/chat/servidor";
import { avisarChat } from "@/lib/chat/eventos";

// POST { clave } — pone o quita la reacción de la persona en un mensaje.
export const POST = ruta({}, async ({ req, session, params }) => {
  const uid = session.user.id;
  const id = idValido(params.id);
  const { clave } = await leerJson(req, z.object({ clave: z.string().min(1).max(16).regex(/^[^\p{L}\p{N}<>&"']+$/u) }));
  const m = await db.execute(sql`SELECT conversacion_id FROM chat_mensaje WHERE id = ${id}::uuid`);
  if (!m.rows.length) return fallo("Mensaje no encontrado", 404);
  await conversacionDe((m.rows[0] as any).conversacion_id, uid);
  const ya = await db.execute(sql`SELECT 1 FROM chat_reaccion WHERE mensaje_id = ${id}::uuid AND user_id = ${uid} AND clave = ${clave}`);
  if (ya.rows.length) await db.execute(sql`DELETE FROM chat_reaccion WHERE mensaje_id = ${id}::uuid AND user_id = ${uid} AND clave = ${clave}`);
  else await db.execute(sql`INSERT INTO chat_reaccion (mensaje_id, user_id, clave) VALUES (${id}::uuid, ${uid}, ${clave}) ON CONFLICT DO NOTHING`);
  await avisarChat((m.rows[0] as any).conversacion_id);
  return json({ ok: true });
});
