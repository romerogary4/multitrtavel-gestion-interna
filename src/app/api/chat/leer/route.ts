import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ruta, json, leerJson } from "@/lib/asistencia/servidor";
import { conversacionDe, UUID } from "@/lib/chat/servidor";
import { avisarChat } from "@/lib/chat/eventos";

// POST { conv } — marca la conversación como leída hasta ahora.
export const POST = ruta({}, async ({ req, session }) => {
  const uid = session.user.id;
  const { conv } = await leerJson(req, z.object({ conv: z.string().regex(UUID) }));
  await conversacionDe(conv, uid);
  await db.execute(sql`
    INSERT INTO chat_lectura (conversacion_id, user_id, leido_hasta) VALUES (${conv}::uuid, ${uid}, now())
    ON CONFLICT (conversacion_id, user_id) DO UPDATE SET leido_hasta = now()`);
  await avisarChat(conv, "leido");
  return json({ ok: true });
});
