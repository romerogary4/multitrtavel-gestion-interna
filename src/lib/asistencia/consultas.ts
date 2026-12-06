import { and, asc, eq, gte, inArray, lt, lte } from "drizzle-orm";
import {
  asistenciaAusencia, asistenciaCuadrante, asistenciaFestivo, asistenciaFichaje,
  asistenciaPerfil, asistenciaTipoPausa, asistenciaTurno, user,
  type AsistenciaPerfil,
} from "@/db/schema";
import type { Ejecutor } from "./tipos";
import {
  resumenMensual, type AusenciaCalculo, type PerfilCalculo, type TurnoCalculo, type ResumenMensual,
} from "./calculo";
import { instanteDesdeMadrid, sumarDias } from "./tiempo";

export const PERFIL_POR_DEFECTO = {
  tipoJornada: "fija" as const,
  horasSemanales: "40.0",
  diasVacacionesAnuales: 30,
  fechaAlta: null as string | null,
  ficha: true,
  horarioSemanal: null,
};

export async function perfilDe(ex: Ejecutor, userId: string): Promise<AsistenciaPerfil> {
  const [p] = await ex.select().from(asistenciaPerfil).where(eq(asistenciaPerfil.userId, userId)).limit(1);
  if (p) return p;
  return { userId, ...PERFIL_POR_DEFECTO, creadoEn: new Date(), actualizadoEn: new Date() } as AsistenciaPerfil;
}

export const aPerfilCalculo = (p: AsistenciaPerfil): PerfilCalculo => ({
  tipoJornada: p.tipoJornada,
  horasSemanales: Number(p.horasSemanales),
  horarioSemanal: p.horarioSemanal,
  fechaAlta: p.fechaAlta,
});

export async function mapaPausas(ex: Ejecutor) {
  const filas = await ex.select().from(asistenciaTipoPausa);
  const retribuida = new Map(filas.map((f) => [f.id, f.retribuida]));
  return { filas, esRetribuida: (id: string | null | undefined) => (id ? retribuida.get(id) === true : false) };
}

/** Contexto común para calcular periodos de una o varias personas. */
export async function cargarContexto(ex: Ejecutor, desde: string, hasta: string, userIds: string[]) {
  const desdeInst = instanteDesdeMadrid(sumarDias(desde, -2));
  const hastaInst = instanteDesdeMadrid(sumarDias(hasta, 3));
  const [fichajes, festivosF, ausenciasF, cuadranteF, turnos, pausas] = await Promise.all([
    userIds.length
      ? ex.select().from(asistenciaFichaje)
          .where(and(inArray(asistenciaFichaje.userId, userIds), gte(asistenciaFichaje.ocurridoEn, desdeInst), lt(asistenciaFichaje.ocurridoEn, hastaInst)))
          .orderBy(asc(asistenciaFichaje.ocurridoEn), asc(asistenciaFichaje.seq))
      : Promise.resolve([]),
    ex.select().from(asistenciaFestivo).where(and(eq(asistenciaFestivo.activo, true), gte(asistenciaFestivo.fecha, desde), lte(asistenciaFestivo.fecha, hasta))),
    userIds.length
      ? ex.select().from(asistenciaAusencia)
          .where(and(inArray(asistenciaAusencia.userId, userIds), lte(asistenciaAusencia.desde, hasta), gte(asistenciaAusencia.hasta, desde)))
      : Promise.resolve([]),
    userIds.length
      ? ex.select().from(asistenciaCuadrante)
          .where(and(inArray(asistenciaCuadrante.userId, userIds), gte(asistenciaCuadrante.fecha, desde), lte(asistenciaCuadrante.fecha, hasta)))
      : Promise.resolve([]),
    ex.select().from(asistenciaTurno),
    mapaPausas(ex),
  ]);
  return { fichajes, festivos: new Set(festivosF.map((f) => f.fecha)), festivosLista: festivosF, ausencias: ausenciasF, cuadrante: cuadranteF, turnos, pausas };
}

export type Contexto = Awaited<ReturnType<typeof cargarContexto>>;

export function resumenDe(ctx: Contexto, userId: string, perfil: AsistenciaPerfil, desde: string, hasta: string, ahora = new Date()): ResumenMensual {
  const turnoPorId = new Map(ctx.turnos.map((t) => [t.id, t]));
  const cuadrante = new Map<string, TurnoCalculo>();
  for (const c of ctx.cuadrante) {
    if (c.userId !== userId) continue;
    const t = turnoPorId.get(c.turnoId);
    if (t) cuadrante.set(c.fecha, { inicio: t.inicio, fin: t.fin, descansoMin: t.descansoMin });
  }
  return resumenMensual({
    perfil: aPerfilCalculo(perfil),
    desde, hasta,
    eventos: ctx.fichajes.filter((f) => f.userId === userId).map((f) => ({ tipo: f.tipo, ocurridoEn: f.ocurridoEn, tipoPausaId: f.tipoPausaId })),
    pausaRetribuida: ctx.pausas.esRetribuida,
    festivos: ctx.festivos,
    ausencias: ctx.ausencias.filter((a) => a.userId === userId).map((a): AusenciaCalculo => ({ tipo: a.tipo, desde: a.desde, hasta: a.hasta, estado: a.estado })),
    cuadrante,
    ahora,
  });
}

/** Personas que fichan (activas, con perfil de fichaje activo; sin perfil = fichan). */
export async function personasQueFichan(ex: Ejecutor) {
  const filas = await ex
    .select({ id: user.id, nombre: user.name, email: user.email, rol: user.rol, perfil: asistenciaPerfil })
    .from(user)
    .leftJoin(asistenciaPerfil, eq(asistenciaPerfil.userId, user.id))
    .where(eq(user.activo, true))
    .orderBy(asc(user.name));
  return filas
    .map((f) => ({ id: f.id, nombre: f.nombre, email: f.email, rol: f.rol, perfil: (f.perfil ?? ({ userId: f.id, ...PERFIL_POR_DEFECTO, creadoEn: new Date(), actualizadoEn: new Date() } as AsistenciaPerfil)) }))
    .filter((f) => f.perfil.ficha);
}

export const minutosAHoras = (m: number) => Math.round((m / 60) * 100) / 100;

