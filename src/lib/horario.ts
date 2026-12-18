/**
 * Horario de actividad de la app (hora de Madrid). Fuera de él, las pantallas dejan de consultar
 * al servidor de forma periódica para que la base de datos pueda "dormirse" de noche y no gaste cómputo.
 * Se puede cambiar con NEXT_PUBLIC_HORARIO_DESDE / NEXT_PUBLIC_HORARIO_HASTA (horas, 0-24) y volver a compilar.
 */
const DESDE = Number(process.env.NEXT_PUBLIC_HORARIO_DESDE ?? 8);
const HASTA = Number(process.env.NEXT_PUBLIC_HORARIO_HASTA ?? 22);

export function enHorario(d: Date = new Date()): boolean {
  const h = Number(new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", hour12: false }).format(d)) % 24;
  return h >= DESDE && h < HASTA;
}
export const HORARIO_TEXTO = `${String(DESDE).padStart(2, "0")}:00 a ${String(HASTA).padStart(2, "0")}:00`;
