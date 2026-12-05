import type { TipoEvento } from "./tipos";

/**
 * Máquina de estados de la jornada:
 *   fuera --entrada--> trabajando --pausa_inicio--> en_pausa --pausa_fin--> trabajando
 *   trabajando --salida--> fuera
 */
export type EstadoJornada = "fuera" | "trabajando" | "en_pausa";

const TRANSICIONES: Record<EstadoJornada, Partial<Record<TipoEvento, EstadoJornada>>> = {
  fuera: { entrada: "trabajando" },
  trabajando: { salida: "fuera", pausa_inicio: "en_pausa" },
  en_pausa: { pausa_fin: "trabajando" },
};

/** Estado siguiente, o null si la transición no es válida. */
export function estadoTras(estado: EstadoJornada, tipo: TipoEvento): EstadoJornada | null {
  return TRANSICIONES[estado][tipo] ?? null;
}

export function accionesPermitidas(estado: EstadoJornada): TipoEvento[] {
  return Object.keys(TRANSICIONES[estado]) as TipoEvento[];
}

export function estadoDesdeUltimo(ultimo?: TipoEvento | null): EstadoJornada {
  if (ultimo === "entrada" || ultimo === "pausa_fin") return "trabajando";
  if (ultimo === "pausa_inicio") return "en_pausa";
  return "fuera";
}

/** Valida una secuencia completa (la usan las correcciones). Con exigirCierre, debe acabar en "fuera". */
export function validarSecuencia(
  eventos: { tipo: TipoEvento }[],
  exigirCierre = true
): { ok: true } | { ok: false; error: string; indice: number } {
  let estado: EstadoJornada = "fuera";
  for (let i = 0; i < eventos.length; i++) {
    const sig = estadoTras(estado, eventos[i].tipo);
    if (!sig) {
      return { ok: false, indice: i, error: `"${eventos[i].tipo}" no es válido estando "${estado}"` };
    }
    estado = sig;
  }
  if (exigirCierre && estado !== "fuera") {
    return { ok: false, indice: eventos.length, error: "La jornada debe terminar con una salida" };
  }
  return { ok: true };
}
