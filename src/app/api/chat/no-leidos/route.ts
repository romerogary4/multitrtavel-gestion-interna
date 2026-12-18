import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ruta, json } from "@/lib/asistencia/servidor";

// GET — total de mensajes sin leer (para el globo del menú).
export const GET = ruta({}, async ({ session }) => {
  const uid = session.user.id;
  const r = await db.execute(sql`
    SELECT count(*)::int AS n
    FROM chat_mensaje m
    JOIN chat_conversacion c ON c.id = m.conversacion_id
    LEFT JOIN chat_lectura l ON l.conversacion_id = c.id AND l.user_id = ${uid}
    WHERE m.autor_id <> ${uid}
      AND (c.tipo = 'general' OR ${uid} = ANY(string_to_array(c.clave, '|')))
      AND m.creado_en > COALESCE(l.leido_hasta, (SELECT created_at FROM "user" WHERE id = ${uid}))
  `);
  return json({ n: (r.rows[0] as any)?.n ?? 0 });
});
