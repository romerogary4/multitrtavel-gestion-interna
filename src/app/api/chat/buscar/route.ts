import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ruta, json } from "@/lib/asistencia/servidor";
import { iso } from "@/lib/chat/servidor";

// GET ?q= — busca en los mensajes de las conversaciones de la persona (no incluye retirados).
export const GET = ruta({}, async ({ req, session }) => {
  const uid = session.user.id;
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return json({ resultados: [] });
  const patron = "%" + q.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
  const r = await db.execute(sql`
    SELECT m.id, m.conversacion_id, m.texto, m.creado_en, m.autor_id, u.name AS autor, c.tipo, c.clave
    FROM chat_mensaje m
    JOIN chat_conversacion c ON c.id = m.conversacion_id
    JOIN "user" u ON u.id = m.autor_id
    WHERE m.retirado_en IS NULL AND m.texto ILIKE ${patron}
      AND (c.tipo = 'general' OR ${uid} = ANY(string_to_array(c.clave, '|')))
    ORDER BY m.creado_en DESC LIMIT 30`);
  return json({
    resultados: (r.rows as any[]).map((m) => ({
      id: m.id, convId: m.conversacion_id, texto: m.texto.slice(0, 160), creadoEn: iso(m.creado_en),
      autor: m.autor, general: m.tipo === "general",
      otroId: m.tipo === "directo" ? m.clave.split("|").find((x: string) => x !== uid) : null,
    })),
  });
});
