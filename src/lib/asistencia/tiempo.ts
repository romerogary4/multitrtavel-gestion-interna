/**
 * Fechas y horas en la zona de negocio (Europe/Madrid), sin dependencias externas.
 * Todo instante se guarda en UTC; estas funciones solo traducen de y hacia hora de Madrid,
 * incluidos los cambios de hora de marzo y octubre.
 * Una "fecha" es siempre un texto YYYY-MM-DD de calendario de Madrid.
 */

export const ZONA = "Europe/Madrid";

const formateador = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONA,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
  hourCycle: "h23",
});

function partes(ts: number) {
  const o: Record<string, number> = {};
  for (const p of formateador.formatToParts(new Date(ts))) {
    if (p.type !== "literal") o[p.type] = parseInt(p.value, 10);
  }
  return o as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

const dos = (n: number) => String(n).padStart(2, "0");

/** Diferencia (ms) entre la hora de pared de Madrid y UTC en un instante dado: +1h invierno, +2h verano. */
export function desfaseMadridMs(ts: number): number {
  const p = partes(ts);
  const comoUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return comoUtc - (ts - (((ts % 1000) + 1000) % 1000));
}

export function fechaMadrid(d: Date): string {
  const p = partes(d.getTime());
  return `${p.year}-${dos(p.month)}-${dos(p.day)}`;
}

export function horaMadrid(d: Date): string {
  const p = partes(d.getTime());
  return `${dos(p.hour)}:${dos(p.minute)}`;
}

export const hoyMadrid = (ahora: Date = new Date()) => fechaMadrid(ahora);

const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const RE_HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function esFechaValida(f: string): boolean {
  const m = RE_FECHA.exec(f);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

export const esHoraValida = (h: string) => RE_HORA.test(h);

/** Instante UTC que corresponde a "esa fecha a esa hora" en Madrid. */
export function instanteDesdeMadrid(fecha: string, hora = "00:00"): Date {
  if (!esFechaValida(fecha)) throw new Error(`Fecha inválida: ${fecha}`);
  if (!esHoraValida(hora)) throw new Error(`Hora inválida: ${hora}`);
  const [y, mo, d] = fecha.split("-").map(Number);
  const [h, mi] = hora.split(":").map(Number);
  const supuesto = Date.UTC(y, mo - 1, d, h, mi, 0);
  let t = supuesto - desfaseMadridMs(supuesto);
  t = supuesto - desfaseMadridMs(t); // segunda pasada: corrige si cruza un cambio de hora
  return new Date(t);
}

export function sumarDias(fecha: string, n: number): string {
  const [y, mo, d] = fecha.split("-").map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d + n));
  return `${t.getUTCFullYear()}-${dos(t.getUTCMonth() + 1)}-${dos(t.getUTCDate())}`;
}

/** Días de calendario entre dos fechas, ambas incluidas. */
export function diasEntre(desde: string, hasta: string): number {
  const [y1, m1, d1] = desde.split("-").map(Number);
  const [y2, m2, d2] = hasta.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000) + 1;
}

/** 1 = lunes … 7 = domingo. */
export function diaSemanaISO(fecha: string): 1 | 2 | 3 | 4 | 5 | 6 | 7 {
  const [y, mo, d] = fecha.split("-").map(Number);
  const js = new Date(Date.UTC(y, mo - 1, d)).getUTCDay(); // 0 = domingo
  return (js === 0 ? 7 : js) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

export function* rangoFechas(desde: string, hasta: string): Generator<string> {
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) yield f;
}

/** Límites de un mes natural de Madrid. mes: 1-12. */
export function limitesMes(anio: number, mes: number) {
  const desde = `${anio}-${dos(mes)}-01`;
  const siguiente = mes === 12 ? `${anio + 1}-01-01` : `${anio}-${dos(mes + 1)}-01`;
  const hasta = sumarDias(siguiente, -1);
  return { desde, hasta, inicio: instanteDesdeMadrid(desde), finExclusivo: instanteDesdeMadrid(siguiente) };
}
