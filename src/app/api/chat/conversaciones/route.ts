import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ruta, json, fallo, leerJson } from "@/lib/asistencia/servidor";
import { claveDirecto, esSupervisor, iso } from "@/lib/chat/servidor";

// GET: conversaciones de la persona (general + directos) con último mensaje y no leídos, y el equipo para iniciar chats.
export const GET = ruta({}, async ({ session }) => {
  const uid = session.user.id;
  const convs = await db.execute(sql`
    SELECT c.id, c.tipo, c.clave, lm.texto AS ultimo_texto, lm.autor_id AS ultimo_autor, lm.creado_en AS ultimo_en, lm.retirado_en AS ultimo_retirado,
      (SELECT count(*) FROM chat_mensaje m WHERE m.conversacion_id = c.id AND m.autor_id <> ${uid}
         AND m.creado_en > COALESCE(l.leido_hasta, (SELECT created_at FROM "user" WHERE id = ${uid})))::int AS no_leidos
    FROM chat_conversacion c
    LEFT JOIN chat_lectura l ON l.conversacion_id = c.id AND l.user_id = ${uid}
    LEFT JOIN LATERAL (SELECT texto, autor_id, creado_en, retirado_en FROM chat_mensaje WHERE conversacion_id = c.id ORDER BY creado_en DESC LIMIT 1) lm ON true
    WHERE c.tipo = 'general' OR ${uid} = ANY(string_to_array(c.clave, '|'))
  `);
  const equipo = await db.execute(sql`SELECT id, name AS nombre, rol, image FROM "user" WHERE activo = true ORDER BY name`);
  const nombres = new Map((equipo.rows as any[]).map((u) => [u.id, u.nombre as string]));
  const lista = (convs.rows as any[]).map((c) => {
    const otro = c.tipo === "directo" ? c.clave.split("|").find((x: string) => x !== uid) : null;
    return {
      id: c.id, tipo: c.tipo, otroId: otro ?? null,
      nombre: c.tipo === "general" ? "Todo el equipo" : (nombres.get(otro) ?? "Persona"),
      ultimoTexto: c.ultimo_retirado ? "Mensaje retirado" : c.ultimo_texto,
      ultimoAutorYo: c.ultimo_autor === uid,
      ultimoEn: iso(c.ultimo_en),
      noLeidos: c.no_leidos,
    };
  });
  let supervision: any[] = [];
  if (esSupervisor(session.user.email)) {
    const t = await db.execute(sql`
      SELECT c.id, c.clave, lm.texto AS ultimo_texto, lm.creado_en AS ultimo_en, lm.retirado_en AS ultimo_retirado
      FROM chat_conversacion c
      LEFT JOIN LATERAL (SELECT texto, creado_en, retirado_en FROM chat_mensaje WHERE conversacion_id = c.id ORDER BY creado_en DESC LIMIT 1) lm ON true
      WHERE c.tipo = 'directo' AND NOT (${uid} = ANY(string_to_array(c.clave, '|')))
      ORDER BY lm.creado_en DESC NULLS LAST`);
    const todos = await db.execute(sql`SELECT id, name FROM "user"`);
    const nom = new Map((todos.rows as any[]).map((u) => [u.id, u.name as string]));
    supervision = (t.rows as any[]).map((c) => ({
      id: c.id,
      nombre: c.clave.split("|").map((x: string) => nom.get(x) ?? "Persona").join(" ↔ "),
      ultimoTexto: c.ultimo_retirado ? "Mensaje retirado" : c.ultimo_texto,
      ultimoEn: iso(c.ultimo_en),
    }));
  }
  return json({
    yo: uid,
    admin: session.user.rol === "administrador",
    supervision,
    conversaciones: lista,
    equipo: (equipo.rows as any[]).filter((u) => u.id !== uid).map((u) => ({ id: u.id, nombre: u.nombre, rol: u.rol, image: u.image ?? null })),
  });
});

// POST { conUserId }: abre (o crea) el directo con otra persona.
export const POST = ruta({}, async ({ req, session }) => {
  const { conUserId } = await leerJson(req, z.object({ conUserId: z.string().min(1).max(100) }));
  const uid = session.user.id;
  if (conUserId === uid) return fallo("No puedes chatear contigo mismo", 400);
  const otro = await db.execute(sql`SELECT id FROM "user" WHERE id = ${conUserId} AND activo = true`);
  if (!otro.rows.length) return fallo("Persona no encontrada", 404);
  const clave = claveDirecto(uid, conUserId);
  await db.execute(sql`INSERT INTO chat_conversacion (tipo, clave) VALUES ('directo', ${clave}) ON CONFLICT (clave) DO NOTHING`);
  const r = await db.execute(sql`SELECT id FROM chat_conversacion WHERE clave = ${clave}`);
  return json({ id: (r.rows[0] as any).id });
});
