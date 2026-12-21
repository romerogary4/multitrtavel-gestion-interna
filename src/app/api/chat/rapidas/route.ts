import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ruta, json, leerJson } from "@/lib/asistencia/servidor";

// GET → respuestas rápidas activas, en orden.
export const GET = ruta({}, async () => {
  const r = await db.execute(sql`SELECT id, texto FROM chat_respuesta_rapida WHERE activa = true ORDER BY orden, creada_en`);
  return json({ rapidas: r.rows });
});

// PUT (solo administradores) { textos: string[] } → fija la lista y su orden.
// Lo que se quita se desactiva (no se borra); lo que ya existía con el mismo texto se reactiva.
export const PUT = ruta({ admin: true }, async ({ req }) => {
  const { textos } = await leerJson(req, z.object({ textos: z.array(z.string().trim().min(1).max(80)).max(12) }));
  const unicos = [...new Set(textos)];
  await db.transaction(async (tx) => {
    await tx.execute(sql`UPDATE chat_respuesta_rapida SET activa = false`);
    for (let i = 0; i < unicos.length; i++) {
      const ya = await tx.execute(sql`SELECT id FROM chat_respuesta_rapida WHERE texto = ${unicos[i]} LIMIT 1`);
      if (ya.rows.length) await tx.execute(sql`UPDATE chat_respuesta_rapida SET activa = true, orden = ${i + 1} WHERE id = ${(ya.rows[0] as any).id}::uuid`);
      else await tx.execute(sql`INSERT INTO chat_respuesta_rapida (texto, orden) VALUES (${unicos[i]}, ${i + 1})`);
    }
  });
  const r = await db.execute(sql`SELECT id, texto FROM chat_respuesta_rapida WHERE activa = true ORDER BY orden`);
  return json({ rapidas: r.rows });
});
