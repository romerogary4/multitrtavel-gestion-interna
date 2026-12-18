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
  // Último mensaje sin leer, para la burbuja emergente.
  const u = await db.execute(sql`
    SELECT m.id, m.conversacion_id, m.texto, m.gif_url, us.name AS autor, c.tipo,
           (SELECT count(*) FROM chat_adjunto a WHERE a.mensaje_id = m.id)::int AS adj
    FROM chat_mensaje m
    JOIN chat_conversacion c ON c.id = m.conversacion_id
    JOIN "user" us ON us.id = m.autor_id
    LEFT JOIN chat_lectura l ON l.conversacion_id = c.id AND l.user_id = ${uid}
    WHERE m.autor_id <> ${uid} AND m.retirado_en IS NULL
      AND (c.tipo = 'general' OR ${uid} = ANY(string_to_array(c.clave, '|')))
      AND m.creado_en > COALESCE(l.leido_hasta, (SELECT created_at FROM "user" WHERE id = ${uid}))
    ORDER BY m.creado_en DESC LIMIT 1`);
  const m = u.rows[0] as any;
  const ultimo = m ? {
    id: m.id, convId: m.conversacion_id, autor: m.autor, general: m.tipo === "general",
    texto: (m.texto && m.texto.trim()) ? m.texto.slice(0, 140) : m.gif_url ? "Te ha enviado un GIF" : m.adj > 0 ? "Te ha enviado un archivo" : "",
  } : null;
  return json({ n: (r.rows[0] as any)?.n ?? 0, ultimo });
});
