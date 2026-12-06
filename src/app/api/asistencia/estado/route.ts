import { and, desc, eq, gte, lt } from "drizzle-orm";
import { db } from "@/db";
import { asistenciaAusencia, asistenciaDispositivo, asistenciaFichaje, asistenciaTipoPausa } from "@/db/schema";
import { ruta, json } from "@/lib/asistencia/servidor";
import { cargarContexto, perfilDe, resumenDe } from "@/lib/asistencia/consultas";
import { accionesPermitidas, estadoDesdeUltimo } from "@/lib/asistencia/estado";
import { hoyMadrid, instanteDesdeMadrid, limitesMes, sumarDias, horaMadrid } from "@/lib/asistencia/tiempo";
import { saldoVacaciones } from "@/lib/asistencia/vacaciones";

// GET /api/asistencia/estado?anio=&mes= — todo lo de "mi asistencia": estado actual, hoy, mes, vacaciones, dispositivos.
export const GET = ruta({}, async ({ req, session }) => {
  const u = session.user.id;
  const ahora = new Date();
  const hoy = hoyMadrid(ahora);
  const sp = new URL(req.url).searchParams;
  const anio = Number(sp.get("anio")) || Number(hoy.slice(0, 4));
  const mes = Number(sp.get("mes")) || Number(hoy.slice(5, 7));
  if (mes < 1 || mes > 12 || anio < 2020 || anio > 2100) return json({ error: "Periodo no válido" }, 400);

  const perfil = await perfilDe(db, u);
  const { desde, hasta } = limitesMes(anio, mes);
  const ctx = await cargarContexto(db, desde, hasta, [u]);
  const resumen = resumenDe(ctx, u, perfil, desde, hasta, ahora);

  // Estado actual: último evento en el tiempo (no el último insertado)
  const [ultimo] = await db.select().from(asistenciaFichaje).where(eq(asistenciaFichaje.userId, u))
    .orderBy(desc(asistenciaFichaje.ocurridoEn), desc(asistenciaFichaje.seq)).limit(1);
  const estado = estadoDesdeUltimo(ultimo?.tipo);

  const hoyIni = instanteDesdeMadrid(hoy), hoyFin = instanteDesdeMadrid(sumarDias(hoy, 1));
  const deHoy = await db.select().from(asistenciaFichaje)
    .where(and(eq(asistenciaFichaje.userId, u), gte(asistenciaFichaje.ocurridoEn, hoyIni), lt(asistenciaFichaje.ocurridoEn, hoyFin)))
    .orderBy(asistenciaFichaje.ocurridoEn);

  const dispositivos = await db.select({
    id: asistenciaDispositivo.id, nombre: asistenciaDispositivo.nombre, tipo: asistenciaDispositivo.tipo,
    estado: asistenciaDispositivo.estado, creadoEn: asistenciaDispositivo.creadoEn, ultimoUsoEn: asistenciaDispositivo.ultimoUsoEn,
  }).from(asistenciaDispositivo).where(eq(asistenciaDispositivo.userId, u)).orderBy(desc(asistenciaDispositivo.creadoEn));

  const vacaciones = await db.select().from(asistenciaAusencia).where(and(eq(asistenciaAusencia.userId, u), eq(asistenciaAusencia.tipo, "vacaciones")));
  const anioActual = Number(hoy.slice(0, 4));
  const saldo = saldoVacaciones(anioActual, perfil.diasVacacionesAnuales, vacaciones);

  const pausas = await db.select({ id: asistenciaTipoPausa.id, nombre: asistenciaTipoPausa.nombre, retribuida: asistenciaTipoPausa.retribuida })
    .from(asistenciaTipoPausa).where(eq(asistenciaTipoPausa.activo, true));

  return json({
    ahora: ahora.toISOString(),
    ficha: perfil.ficha,
    estado,
    acciones: accionesPermitidas(estado),
    hoy: deHoy.map((f) => ({ id: f.id, tipo: f.tipo, hora: horaMadrid(f.ocurridoEn), origen: f.origen, tipoPausaId: f.tipoPausaId })),
    fechaHoy: hoy,
    periodo: { anio, mes, desde, hasta },
    resumen: {
      totales: resumen.totales,
      anomalias: resumen.anomalias,
      dias: resumen.dias.map((d) => ({ fecha: d.fecha, estado: d.estado, teoricosMin: d.teoricosMin, trabajadosMin: d.trabajadosMin, saldoMin: d.saldoMin, sesiones: d.sesiones.map((s) => ({ entrada: horaMadrid(s.entrada), salida: s.salida ? horaMadrid(s.salida) : null, abierta: s.abierta, trabajadosMin: s.trabajadosMin })) })),
    },
    vacaciones: { anio: anioActual, ...saldo },
    dispositivos,
    pausas,
    perfil: { tipoJornada: perfil.tipoJornada, horasSemanales: Number(perfil.horasSemanales), diasVacacionesAnuales: perfil.diasVacacionesAnuales },
    festivos: ctx.festivosLista.map((f) => ({ fecha: f.fecha, nombre: f.nombre })),
  });
});
