import { z } from "zod";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { asistenciaAusencia, asistenciaFestivo, user } from "@/db/schema";
import { ruta, json, fallo, leerJson, limitar } from "@/lib/asistencia/servidor";
import { auditar } from "@/lib/asistencia/auditoria";
import { crearNotificacion } from "@/lib/notificaciones";
import { coincidencias, diasNaturales, diasPorAnio, saldoVacaciones, validarRango, type AusenciaVac } from "@/lib/asistencia/vacaciones";
import { perfilDe } from "@/lib/asistencia/consultas";
import { hoyMadrid } from "@/lib/asistencia/tiempo";

const TIPOS_EMPLEADO = ["vacaciones", "baja_medica", "permiso_retribuido", "falta_justificada"] as const;
const ETIQUETA: Record<string, string> = {
  vacaciones: "vacaciones", baja_medica: "baja médica", permiso_retribuido: "permiso retribuido",
  falta_justificada: "falta justificada", falta_injustificada: "falta injustificada",
};
const fmt = (f: string) => f.split("-").reverse().join("/");

const aVac = (a: typeof asistenciaAusencia.$inferSelect): AusenciaVac => ({
  id: a.id, userId: a.userId, tipo: a.tipo, desde: a.desde, hasta: a.hasta, estado: a.estado, solicitadaEn: a.solicitadaEn,
});

// GET /api/asistencia/ausencias?anio=
//  - Empleado: las mías (todos los tipos) + vacaciones de los demás con nombre (calendario de equipo).
//  - Administrador: todo, con las coincidencias de cada solicitud pendiente.
export const GET = ruta({}, async ({ req, session }) => {
  const u = session.user.id;
  const esAdmin = session.user.rol === "administrador";
  const anio = Number(new URL(req.url).searchParams.get("anio")) || Number(hoyMadrid().slice(0, 4));
  const desde = `${anio}-01-01`, hasta = `${anio}-12-31`;

  const filas = await db
    .select({ a: asistenciaAusencia, nombre: user.name })
    .from(asistenciaAusencia)
    .innerJoin(user, eq(user.id, asistenciaAusencia.userId))
    .where(and(lte(asistenciaAusencia.desde, hasta), gte(asistenciaAusencia.hasta, desde)))
    .orderBy(asc(asistenciaAusencia.desde));

  const visibles = filas.filter(({ a }) => esAdmin || a.userId === u || (a.tipo === "vacaciones" && (a.estado === "aprobada" || a.estado === "pendiente")));
  const vac = filas.map(({ a }) => aVac(a));

  const lista = visibles.map(({ a, nombre }) => ({
    id: a.id, userId: a.userId, nombre, tipo: a.tipo, desde: a.desde, hasta: a.hasta, dias: a.dias, estado: a.estado,
    motivo: esAdmin || a.userId === u ? a.motivo : null,
    tieneJustificante: !!a.justificanteRuta && (esAdmin || a.userId === u),
    comentarioAdmin: esAdmin || a.userId === u ? a.comentarioAdmin : null,
    solicitadaEn: a.solicitadaEn,
    coincidencias: esAdmin && a.tipo === "vacaciones" && a.estado === "pendiente"
      ? coincidencias({ userId: a.userId, desde: a.desde, hasta: a.hasta, solicitadaEn: a.solicitadaEn }, vac.filter((x) => x.id !== a.id))
          .map((c) => ({ ...c, nombre: filas.find((f) => f.a.id === c.ausenciaId)?.nombre ?? "" }))
      : [],
  }));

  const perfil = await perfilDe(db, u);
  const mias = filas.filter(({ a }) => a.userId === u).map(({ a }) => aVac(a));
  const saldo = saldoVacaciones(anio, perfil.diasVacacionesAnuales, mias);
  const festivos = await db.select({ fecha: asistenciaFestivo.fecha, nombre: asistenciaFestivo.nombre })
    .from(asistenciaFestivo).where(and(eq(asistenciaFestivo.activo, true), gte(asistenciaFestivo.fecha, desde), lte(asistenciaFestivo.fecha, hasta)));

  return json({ anio, ausencias: lista, saldo, festivos });
});

const Crear = z.object({
  tipo: z.enum(["vacaciones", "baja_medica", "permiso_retribuido", "falta_justificada", "falta_injustificada"]),
  desde: z.string(), hasta: z.string(),
  motivo: z.string().max(500).optional(),
  // Solo administrador:
  userId: z.string().max(100).optional(),
  aprobar: z.boolean().optional(),
});

// POST /api/asistencia/ausencias — solicitar (empleado) o registrar (administrador).
export const POST = ruta({}, async ({ req, session, ip }) => {
  limitar(`aus:${session.user.id}`, 20, 10 * 60_000);
  const c = await leerJson(req, Crear);
  const esAdmin = session.user.rol === "administrador";
  const objetivo = esAdmin && c.userId ? c.userId : session.user.id;
  if (!esAdmin && !(TIPOS_EMPLEADO as readonly string[]).includes(c.tipo)) return fallo("Ese tipo solo lo registra el administrador", 403);
  if (!esAdmin && (c.userId || c.aprobar)) return fallo("No tienes permiso", 403);

  const errRango = validarRango(c.desde, c.hasta);
  if (errRango) return fallo(errRango);
  const hoy = hoyMadrid();
  if (!esAdmin && c.tipo === "vacaciones" && c.desde < hoy) return fallo("Las vacaciones deben empezar hoy o más adelante");

  const [persona] = await db.select({ id: user.id, nombre: user.name }).from(user).where(and(eq(user.id, objetivo), eq(user.activo, true))).limit(1);
  if (!persona) return fallo("Persona no encontrada", 404);

  const existentes = await db.select().from(asistenciaAusencia)
    .where(and(lte(asistenciaAusencia.desde, `${c.hasta.slice(0, 4)}-12-31`), gte(asistenciaAusencia.hasta, `${c.desde.slice(0, 4)}-01-01`)));
  const propias = existentes.filter((a) => a.userId === objetivo && (a.estado === "pendiente" || a.estado === "aprobada"));
  if (propias.some((a) => a.desde <= c.hasta && a.hasta >= c.desde)) return fallo("Ya hay una ausencia solicitada o aprobada en esas fechas");

  const dias = diasNaturales(c.desde, c.hasta);
  const ahora = new Date();

  if (c.tipo === "vacaciones") {
    const perfil = await perfilDe(db, objetivo);
    const reparto = diasPorAnio(c.desde, c.hasta);
    for (const [anio, d] of Object.entries(reparto)) {
      const s = saldoVacaciones(Number(anio), perfil.diasVacacionesAnuales, propias.map(aVac));
      if (d > s.restantes && !esAdmin) return fallo(`En ${anio} te quedan ${s.restantes} días y pides ${d}`);
    }
  }

  const aprobada = esAdmin && c.aprobar === true;
  const [nueva] = await db.insert(asistenciaAusencia).values({
    userId: objetivo, tipo: c.tipo, desde: c.desde, hasta: c.hasta, dias, motivo: c.motivo?.trim() || null,
    estado: aprobada ? "aprobada" : "pendiente", creadaPor: session.user.id, solicitadaEn: ahora,
    resueltaPor: aprobada ? session.user.id : null, resueltaEn: aprobada ? ahora : null,
  }).returning();

  const choques = c.tipo === "vacaciones"
    ? coincidencias({ userId: objetivo, desde: c.desde, hasta: c.hasta, solicitadaEn: ahora }, existentes.map(aVac))
        .map((x) => ({ ...x, nombre: "" }))
    : [];
  for (const x of choques) x.nombre = (await db.select({ n: user.name }).from(user).where(eq(user.id, x.userId)).limit(1))[0]?.n ?? "";

  await auditar(db, { actorId: session.user.id, accion: aprobada ? "ausencia_registrada_aprobada" : "ausencia_solicitada", recursoTipo: "ausencia", recursoId: nueva.id, detalle: { tipo: c.tipo, desde: c.desde, hasta: c.hasta, persona: objetivo }, ip });

  if (!aprobada) {
    await crearNotificacion({
      tipo: "asistencia_ausencia_solicitada", paraAdmin: true,
      titulo: `🗓️ Solicitud de ${ETIQUETA[c.tipo]}`,
      mensaje: `${persona.nombre}: del ${fmt(c.desde)} al ${fmt(c.hasta)} (${dias} días)${choques.length ? ` · coincide con ${choques.length} persona(s)` : ""}`,
    });
  } else if (objetivo !== session.user.id) {
    await crearNotificacion({
      tipo: "asistencia_ausencia_resuelta", paraAgenteId: objetivo,
      titulo: `✅ ${ETIQUETA[c.tipo][0].toUpperCase()}${ETIQUETA[c.tipo].slice(1)} registrada`,
      mensaje: `Del ${fmt(c.desde)} al ${fmt(c.hasta)} (${dias} días)`,
    });
  }
  return json({ ok: true, id: nueva.id, estado: nueva.estado, dias, coincidencias: choques }, 201);
});
