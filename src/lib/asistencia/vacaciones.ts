import type { EstadoSolicitud, TipoAusencia } from "./tipos";
import { diasEntre, esFechaValida } from "./tiempo";

/** Vacaciones en días naturales, con control de coincidencias entre personas. */

export function validarRango(desde: string, hasta: string): string | null {
  if (!esFechaValida(desde) || !esFechaValida(hasta)) return "Las fechas no son válidas";
  if (desde > hasta) return "La fecha de inicio no puede ser posterior a la de fin";
  if (diasEntre(desde, hasta) > 366) return "El periodo no puede superar un año";
  return null;
}

export const diasNaturales = (desde: string, hasta: string) => diasEntre(desde, hasta);

/** Reparte un periodo entre años naturales (unas vacaciones de 28/12 a 05/01 cuentan en dos años). */
export function diasPorAnio(desde: string, hasta: string): Record<number, number> {
  const out: Record<number, number> = {};
  const a1 = +desde.slice(0, 4), a2 = +hasta.slice(0, 4);
  for (let a = a1; a <= a2; a++) {
    const ini = a === a1 ? desde : `${a}-01-01`;
    const fin = a === a2 ? hasta : `${a}-12-31`;
    out[a] = diasEntre(ini, fin);
  }
  return out;
}

export type AusenciaVac = {
  id?: string;
  userId: string;
  tipo: TipoAusencia;
  desde: string;
  hasta: string;
  estado: EstadoSolicitud;
  solicitadaEn: Date;
};

/** Saldo de vacaciones de una persona en un año. Solo cuentan las de tipo "vacaciones". */
export function saldoVacaciones(anio: number, diasAnuales: number, ausencias: AusenciaVac[]) {
  let disfrutadas = 0, pendientes = 0;
  for (const a of ausencias) {
    if (a.tipo !== "vacaciones") continue;
    const d = diasPorAnio(a.desde, a.hasta)[anio] ?? 0;
    if (a.estado === "aprobada") disfrutadas += d;
    else if (a.estado === "pendiente") pendientes += d;
  }
  return { anuales: diasAnuales, aprobadas: disfrutadas, pendientes, restantes: diasAnuales - disfrutadas - pendientes };
}

export type Coincidencia = {
  ausenciaId?: string;
  userId: string;
  desde: string;
  hasta: string;
  estado: EstadoSolicitud;
  /** Días que se pisan con la solicitud nueva. */
  diasEnComun: number;
  /** true si la otra persona la pidió antes: tiene prioridad por orden de solicitud. */
  tienePrioridad: boolean;
};

/**
 * Busca vacaciones de otras personas (pendientes o aprobadas) que coincidan con la solicitud.
 * Solo avisa: la decisión es del administrador.
 */
export function coincidencias(
  nueva: { userId: string; desde: string; hasta: string; solicitadaEn: Date },
  existentes: AusenciaVac[]
): Coincidencia[] {
  const out: Coincidencia[] = [];
  for (const e of existentes) {
    if (e.tipo !== "vacaciones" || e.userId === nueva.userId) continue;
    if (e.estado !== "pendiente" && e.estado !== "aprobada") continue;
    const ini = e.desde > nueva.desde ? e.desde : nueva.desde;
    const fin = e.hasta < nueva.hasta ? e.hasta : nueva.hasta;
    if (ini > fin) continue;
    out.push({
      ausenciaId: e.id, userId: e.userId, desde: e.desde, hasta: e.hasta, estado: e.estado,
      diasEnComun: diasEntre(ini, fin),
      tienePrioridad: e.solicitadaEn.getTime() < nueva.solicitadaEn.getTime(),
    });
  }
  return out.sort((a, b) => a.desde.localeCompare(b.desde));
}
