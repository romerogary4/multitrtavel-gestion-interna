import { and, asc, eq, gte, lt } from "drizzle-orm";
import { asistenciaFichaje, asistenciaTipoPausa, type EventoCorreccion } from "@/db/schema";
import { ErrorAsistencia, type Ejecutor, type TipoEvento } from "./tipos";
import { validarSecuencia } from "./estado";
import { esFechaValida, esHoraValida, hoyMadrid, instanteDesdeMadrid, sumarDias, diasEntre, horaMadrid } from "./tiempo";

export const MAX_DIAS_ATRAS = 90;

export type EventoDia = { tipo: TipoEvento; ocurridoEn: Date; propuesto: boolean };

export async function eventosDelDia(ex: Ejecutor, userId: string, fecha: string) {
  return ex.select({ tipo: asistenciaFichaje.tipo, ocurridoEn: asistenciaFichaje.ocurridoEn, tipoPausaId: asistenciaFichaje.tipoPausaId })
    .from(asistenciaFichaje)
    .where(and(eq(asistenciaFichaje.userId, userId), gte(asistenciaFichaje.ocurridoEn, instanteDesdeMadrid(fecha)), lt(asistenciaFichaje.ocurridoEn, instanteDesdeMadrid(sumarDias(fecha, 1)))))
    .orderBy(asc(asistenciaFichaje.ocurridoEn), asc(asistenciaFichaje.seq));
}

/**
 * Comprueba que, sumando los eventos propuestos a los que ya hay ese día, la jornada queda
 * coherente (entrada → pausas → salida) y devuelve los eventos listos para insertar.
 */
export async function prepararCorreccion(ex: Ejecutor, userId: string, fecha: string, eventos: EventoCorreccion[]) {
  if (!esFechaValida(fecha)) throw new ErrorAsistencia("datos_invalidos", "Fecha no válida");
  const hoy = hoyMadrid();
  if (fecha >= hoy) throw new ErrorAsistencia("datos_invalidos", "Solo se pueden corregir días anteriores a hoy");
  if (diasEntre(fecha, hoy) > MAX_DIAS_ATRAS) throw new ErrorAsistencia("datos_invalidos", `Solo se admiten correcciones de los últimos ${MAX_DIAS_ATRAS} días`);
  if (eventos.length === 0 || eventos.length > 12) throw new ErrorAsistencia("datos_invalidos", "Indica entre 1 y 12 fichajes");

  const pausas = await ex.select({ id: asistenciaTipoPausa.id, activo: asistenciaTipoPausa.activo }).from(asistenciaTipoPausa);
  const pausasOk = new Set(pausas.map((p) => p.id));
  const nuevos = eventos.map((e) => {
    if (!esHoraValida(e.hora)) throw new ErrorAsistencia("datos_invalidos", `Hora no válida: ${e.hora}`);
    if (e.tipo === "pausa_inicio" && (!e.tipoPausaId || !pausasOk.has(e.tipoPausaId))) throw new ErrorAsistencia("pausa_sin_tipo", "Elige el tipo de pausa");
    return { tipo: e.tipo, tipoPausaId: e.tipo === "pausa_inicio" ? e.tipoPausaId ?? null : null, ocurridoEn: instanteDesdeMadrid(fecha, e.hora) };
  });

  const existentes = await eventosDelDia(ex, userId, fecha);
  const todos = [
    ...existentes.map((e) => ({ ...e, propuesto: false })),
    ...nuevos.map((e) => ({ ...e, propuesto: true })),
  ].sort((a, b) => a.ocurridoEn.getTime() - b.ocurridoEn.getTime());

  for (let i = 1; i < todos.length; i++) {
    if (todos[i].ocurridoEn.getTime() === todos[i - 1].ocurridoEn.getTime()) {
      throw new ErrorAsistencia("datos_invalidos", `Dos fichajes coinciden a las ${horaMadrid(todos[i].ocurridoEn)}`);
    }
  }
  const v = validarSecuencia(todos, true);
  if (!v.ok) throw new ErrorAsistencia("transicion_invalida", `La jornada resultante no es coherente: ${v.error}`);

  return { nuevos: nuevos.sort((a, b) => a.ocurridoEn.getTime() - b.ocurridoEn.getTime()), existentes };
}
