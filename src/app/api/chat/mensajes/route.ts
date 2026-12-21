import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ruta, json, fallo, leerJson, limitar } from "@/lib/asistencia/servidor";
import { esSupervisor, conversacionDe, idValido, iso, UUID } from "@/lib/chat/servidor";
import { auditar } from "@/lib/asistencia/auditoria";
import { avisarChat } from "@/lib/chat/eventos";

const LIMITE = 60;

// GET ?conv=<id>[&antes=<iso>] — los últimos mensajes (o los anteriores a "antes"), con reacciones y estado de lectura.
export const GET = ruta({}, async ({ req, session, ip }) => {
  const uid = session.user.id;
  const url = new URL(req.url);
  const convId = idValido(url.searchParams.get("conv"));
  const antes = url.searchParams.get("antes");
  const c = await conversacionDe(convId, uid, { supervisor: esSupervisor(session.user.email), lectura: true });
  if (c.supervision && !url.searchParams.has("poll") && !antes) {
    await auditar(db, { actorId: uid, accion: "chat_consulta", recursoTipo: "chat_conversacion", recursoId: convId, ip });
  }
  const filtroAntes = antes && !isNaN(Date.parse(antes)) ? sql`AND m.creado_en < ${antes}::timestamptz` : sql``;

  const r = await db.execute(sql`
    SELECT m.id, m.autor_id, u.name AS autor, m.texto, m.responde_a, m.creado_en, m.editado_en, m.retirado_en, m.gif_url, m.sticker_id,
           p.texto AS p_texto, p.retirado_en AS p_retirado, pu.name AS p_autor
    FROM chat_mensaje m
    JOIN "user" u ON u.id = m.autor_id
    LEFT JOIN chat_mensaje p ON p.id = m.responde_a
    LEFT JOIN "user" pu ON pu.id = p.autor_id
    WHERE m.conversacion_id = ${convId}::uuid ${filtroAntes}
    ORDER BY m.creado_en DESC LIMIT ${LIMITE + 1}
  `);
  const filas = (r.rows as any[]);
  const hayMas = filas.length > LIMITE;
  const tramo = filas.slice(0, LIMITE).reverse();

  let reacciones: any[] = [];
  if (tramo.length) {
    const ids = sql.join(tramo.map((m) => sql`${m.id}::uuid`), sql`, `);
    reacciones = (await db.execute(sql`SELECT mensaje_id, clave, user_id FROM chat_reaccion WHERE mensaje_id IN (${ids})`)).rows as any[];
  }

  let adjuntos: any[] = [];
  if (tramo.length) {
    const ids = sql.join(tramo.map((m) => sql`${m.id}::uuid`), sql`, `);
    adjuntos = (await db.execute(sql`SELECT id, mensaje_id, nombre, mime, bytes FROM chat_adjunto WHERE mensaje_id IN (${ids}) ORDER BY creado_en`)).rows as any[];
  }

  let otroLeidoHasta: string | null = null;
  if (c.tipo === "directo" && !c.supervision) {
    const otro = c.clave.split("|").find((x) => x !== uid);
    const l = await db.execute(sql`SELECT leido_hasta FROM chat_lectura WHERE conversacion_id = ${convId}::uuid AND user_id = ${otro ?? ""}`);
    otroLeidoHasta = iso((l.rows[0] as any)?.leido_hasta);
  }

  return json({
    hayMas,
    supervision: c.supervision,
    otroLeidoHasta,
    mensajes: tramo.map((m) => {
      const retirado = !!m.retirado_en;
      const mias = reacciones.filter((x) => x.mensaje_id === m.id);
      const resumen: Record<string, { n: number; yo: boolean }> = {};
      for (const x of mias) { const e = (resumen[x.clave] ??= { n: 0, yo: false }); e.n++; if (x.user_id === uid) e.yo = true; }
      return {
        id: m.id, autorId: m.autor_id, autor: m.autor,
        texto: retirado ? null : m.texto,
        gif: retirado ? null : m.gif_url ?? null,
        sticker: retirado ? null : m.sticker_id ?? null,
        adjuntos: retirado ? [] : adjuntos.filter((a) => a.mensaje_id === m.id).map((a) => ({ id: a.id, nombre: a.nombre, mime: a.mime, bytes: a.bytes })),
        creadoEn: iso(m.creado_en), editadoEn: iso(m.editado_en), retirado,
        responde: m.responde_a ? { id: m.responde_a, autor: m.p_autor, texto: m.p_retirado ? null : m.p_texto } : null,
        reacciones: resumen,
      };
    }),
  });
});

// POST { conv, texto, respondeA? }
export const POST = ruta({}, async ({ req, session }) => {
  const uid = session.user.id;
  limitar(`chat:${uid}`, 40, 60_000);
  const b = await leerJson(req, z.object({
    conv: z.string().regex(UUID),
    texto: z.string().trim().max(4000).default(""),
    stickerId: z.string().regex(UUID).nullish(),
    gifUrl: z.string().url().max(400).regex(/^https:\/\/media\d*\.giphy\.com\//).nullish(),
    respondeA: z.string().regex(UUID).nullish(),
  }));
  if (!b.texto && !b.gifUrl && !b.stickerId) return fallo("Escribe un mensaje", 400);
  await conversacionDe(b.conv, uid);
  if (b.respondeA) {
    const ok = await db.execute(sql`SELECT 1 FROM chat_mensaje WHERE id = ${b.respondeA}::uuid AND conversacion_id = ${b.conv}::uuid`);
    if (!ok.rows.length) return fallo("El mensaje al que respondes no existe", 400);
  }
  const r = await db.execute(sql`
    INSERT INTO chat_mensaje (conversacion_id, autor_id, texto, responde_a, gif_url, sticker_id)
    VALUES (${b.conv}::uuid, ${uid}, ${b.texto}, ${b.respondeA ?? null}::uuid, ${b.gifUrl ?? null}, ${b.stickerId ?? null}::uuid) RETURNING id`);
  // Quien escribe ya ha leído hasta aquí.
  await db.execute(sql`
    INSERT INTO chat_lectura (conversacion_id, user_id, leido_hasta) VALUES (${b.conv}::uuid, ${uid}, now())
    ON CONFLICT (conversacion_id, user_id) DO UPDATE SET leido_hasta = now()`);
  await avisarChat(b.conv);
  return json({ id: (r.rows[0] as any).id }, 201);
});
