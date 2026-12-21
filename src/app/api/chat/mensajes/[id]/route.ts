import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ruta, json, fallo, leerJson } from "@/lib/asistencia/servidor";
import { idValido } from "@/lib/chat/servidor";
import { avisarChat } from "@/lib/chat/eventos";

// PATCH { texto } edita; PATCH { retirar: true } retira. Nada se borra: el texto anterior queda guardado en chat_mensaje_version.
export const PATCH = ruta({}, async ({ req, session, params }) => {
  const uid = session.user.id;
  const id = idValido(params.id);
  const b = await leerJson(req, z.union([
    z.object({ texto: z.string().trim().min(1).max(4000) }),
    z.object({ retirar: z.literal(true) }),
  ]));
  const r = await db.execute(sql`SELECT autor_id, texto, retirado_en, conversacion_id FROM chat_mensaje WHERE id = ${id}::uuid`);
  const m = r.rows[0] as any;
  if (!m) return fallo("Mensaje no encontrado", 404);
  if (m.autor_id !== uid) return fallo("Solo puedes modificar tus propios mensajes", 403);
  if (m.retirado_en) return fallo("Este mensaje ya está retirado", 409);

  if ("retirar" in b) {
    await db.execute(sql`UPDATE chat_mensaje SET retirado_en = now(), retirado_por = ${uid} WHERE id = ${id}::uuid`);
    await avisarChat(m.conversacion_id);
    return json({ ok: true });
  }
  if (b.texto === m.texto) return json({ ok: true });
  await db.transaction(async (tx) => {
    await tx.execute(sql`INSERT INTO chat_mensaje_version (mensaje_id, texto) VALUES (${id}::uuid, ${m.texto})`);
    await tx.execute(sql`UPDATE chat_mensaje SET texto = ${b.texto}, editado_en = now() WHERE id = ${id}::uuid`);
  });
  await avisarChat(m.conversacion_id);
  return json({ ok: true });
});
