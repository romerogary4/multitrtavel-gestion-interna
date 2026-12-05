import type { HorarioSemanal } from "@/db/schema";
import type { EstadoSolicitud, TipoAusencia, TipoEvento } from "./tipos";
import { diaSemanaISO, fechaMadrid, hoyMadrid, rangoFechas } from "./tiempo";

/**
 * Cálculo de horas trabajadas, horas teóricas y bolsa de horas. Son funciones puras: reciben
 * datos y devuelven resultados, sin tocar la base de datos, para poder comprobarlas con casos reales.
 *
 * Criterios (ver especificación):
 *  - Una sesión es entrada → salida. Se asigna al día de Madrid de su entrada.
 *  - Las pausas no retribuidas se descuentan; las retribuidas cuentan como trabajo.
 *    Una pausa sin tipo conocido se trata como no retribuida.
 *  - Una sesión sin salida de un día anterior NO suma horas (no se inventan horas): queda como
 *    anomalía hasta que se corrija. La del día de hoy se cuenta de forma provisional.
 *  - Vacaciones, baja médica, permiso retribuido y falta justificada aprobados: ese día no se debe jornada.
 *  - Falta injustificada aprobada: se sigue debiendo la jornada (resta de la bolsa).
 *  - Festivos y días sin jornada prevista: no se debe jornada; si se trabaja, suma.
 */

export type Evento = { tipo: TipoEvento; ocurridoEn: Date; tipoPausaId?: string | null };

export type Sesion = {
  fecha: string;
  entrada: Date;
  salida: Date | null;
  abierta: boolean;
  brutosMin: number;
  pausaNoRetribuidaMin: number;
  pausaRetribuidaMin: number;
  trabajadosMin: number;
};

export type Anomalia = {
  fecha: string;
  tipo: "salida_sin_entrada" | "entrada_duplicada" | "pausa_fuera_de_sesion" | "pausa_sin_cerrar" | "sesion_abierta";
  detalle: string;
};

const MIN = 60_000;
const aMin = (ms: number) => Math.max(0, Math.round(ms / MIN));

type PausaEnCurso = { inicio: Date; fin: Date | null; retribuida: boolean };
type SesionEnCurso = { entrada: Date; pausas: PausaEnCurso[] };

function cerrar(s: SesionEnCurso, salida: Date | null, ahora: Date): Sesion {
  const fin = salida ?? ahora;
  let noRetr = 0, retr = 0;
  for (const p of s.pausas) {
    const f = p.fin ?? fin;
    const dur = Math.max(0, Math.min(f.getTime(), fin.getTime()) - p.inicio.getTime());
    if (p.retribuida) retr += dur; else noRetr += dur;
  }
  const brutos = Math.max(0, fin.getTime() - s.entrada.getTime());
  return {
    fecha: fechaMadrid(s.entrada),
    entrada: s.entrada,
    salida,
    abierta: salida === null,
    brutosMin: aMin(brutos),
    pausaNoRetribuidaMin: aMin(noRetr),
    pausaRetribuidaMin: aMin(retr),
    trabajadosMin: aMin(brutos - noRetr),
  };
}

export function calcularSesiones(
  eventos: Evento[],
  pausaRetribuida: (tipoPausaId: string | null | undefined) => boolean,
  ahora: Date = new Date()
): { sesiones: Sesion[]; anomalias: Anomalia[] } {
  const orden = [...eventos].sort((a, b) => a.ocurridoEn.getTime() - b.ocurridoEn.getTime());
  const sesiones: Sesion[] = [];
  const anomalias: Anomalia[] = [];
  let cur: SesionEnCurso | null = null;

  for (const e of orden) {
    const fecha = fechaMadrid(e.ocurridoEn);
    if (e.tipo === "entrada") {
      if (cur) {
        anomalias.push({ fecha: fechaMadrid(cur.entrada), tipo: "entrada_duplicada", detalle: "Hay una entrada sin su salida antes de otra entrada" });
        sesiones.push(cerrar(cur, null, ahora));
      }
      cur = { entrada: e.ocurridoEn, pausas: [] };
    } else if (e.tipo === "salida") {
      if (!cur) { anomalias.push({ fecha, tipo: "salida_sin_entrada", detalle: "Salida sin entrada previa" }); continue; }
      const abierta = cur.pausas.find((p) => p.fin === null);
      if (abierta) {
        abierta.fin = e.ocurridoEn;
        anomalias.push({ fecha, tipo: "pausa_sin_cerrar", detalle: "La pausa no se cerró antes de la salida" });
      }
      sesiones.push(cerrar(cur, e.ocurridoEn, ahora));
      cur = null;
    } else if (e.tipo === "pausa_inicio") {
      if (!cur) { anomalias.push({ fecha, tipo: "pausa_fuera_de_sesion", detalle: "Pausa iniciada fuera de una jornada" }); continue; }
      if (cur.pausas.some((p) => p.fin === null)) continue; // pausa duplicada: se ignora
      cur.pausas.push({ inicio: e.ocurridoEn, fin: null, retribuida: pausaRetribuida(e.tipoPausaId) });
    } else {
      const p = cur?.pausas.find((x) => x.fin === null);
      if (!cur || !p) { anomalias.push({ fecha, tipo: "pausa_fuera_de_sesion", detalle: "Fin de pausa sin pausa abierta" }); continue; }
      p.fin = e.ocurridoEn;
    }
  }
  if (cur) sesiones.push(cerrar(cur, null, ahora));

  const hoy = hoyMadrid(ahora);
  for (const s of sesiones) {
    // Si ya se avisó como "entrada duplicada" ese mismo día, no se repite el aviso.
    const yaAvisada = anomalias.some((a) => a.tipo === "entrada_duplicada" && a.fecha === s.fecha);
    if (s.abierta && s.fecha < hoy && !yaAvisada) {
      anomalias.push({ fecha: s.fecha, tipo: "sesion_abierta", detalle: "Entrada sin salida registrada" });
    }
  }
  return { sesiones, anomalias };
}

// ─── Horas teóricas ───────────────────────────────────────────────────────────

export type PerfilCalculo = {
  tipoJornada: "fija" | "turnos" | "flexible";
  horasSemanales: number;
  horarioSemanal?: HorarioSemanal | null;
  fechaAlta?: string | null;
};
export type TurnoCalculo = { inicio: string; fin: string; descansoMin: number };
export type AusenciaCalculo = { tipo: TipoAusencia; desde: string; hasta: string; estado: EstadoSolicitud };

/** Minutos entre dos horas HH:MM; si el fin es anterior al inicio se entiende que cruza la medianoche. */
export function minutosEntre(inicio: string, fin: string): number {
  const [h1, m1] = inicio.split(":").map(Number);
  const [h2, m2] = fin.split(":").map(Number);
  let d = h2 * 60 + m2 - (h1 * 60 + m1);
  if (d < 0) d += 1440;
  return d;
}

export function teoricosDia(perfil: PerfilCalculo, fecha: string, turno?: TurnoCalculo | null): number {
  const dow = diaSemanaISO(fecha);
  if (perfil.tipoJornada === "turnos") {
    return turno ? Math.max(0, minutosEntre(turno.inicio, turno.fin) - turno.descansoMin) : 0;
  }
  if (perfil.tipoJornada === "fija" && perfil.horarioSemanal) {
    const t = perfil.horarioSemanal[String(dow) as "1"];
    return t ? Math.max(0, minutosEntre(t.inicio, t.fin) - (t.descansoMin ?? 0)) : 0;
  }
  // flexible, o fija sin horario definido: la jornada semanal se reparte de lunes a viernes
  return dow <= 5 ? Math.round((perfil.horasSemanales * 60) / 5) : 0;
}

// ─── Resumen mensual ──────────────────────────────────────────────────────────

export type EstadoDia =
  | "trabajado" | "incompleto" | "festivo" | "vacaciones" | "baja_medica" | "permiso_retribuido"
  | "falta_justificada" | "falta_injustificada" | "sin_registro" | "no_laborable" | "futuro" | "previo_alta";

export type DiaResumen = {
  fecha: string;
  estado: EstadoDia;
  teoricosMin: number;
  trabajadosMin: number;
  saldoMin: number;
  sesiones: Sesion[];
};

export type ResumenMensual = {
  dias: DiaResumen[];
  totales: {
    teoricosMin: number;   // jornada debida hasta hoy
    trabajadosMin: number;
    saldoMin: number;      // trabajados − teóricos (puede ser negativo)
    extraMin: number;      // exceso trabajado por encima de la jornada de cada día (incluye festivos y descansos trabajados)
    deficitMin: number;    // jornada no cumplida
    diasTrabajados: number;
    faltasSinRegistro: number;
    anomalias: number;
  };
  anomalias: Anomalia[];
};

export function resumenMensual(args: {
  perfil: PerfilCalculo;
  desde: string;
  hasta: string;
  eventos: Evento[];
  pausaRetribuida: (id: string | null | undefined) => boolean;
  festivos: Set<string>;
  ausencias: AusenciaCalculo[];
  cuadrante?: Map<string, TurnoCalculo>;
  ahora?: Date;
}): ResumenMensual {
  const ahora = args.ahora ?? new Date();
  const hoy = hoyMadrid(ahora);
  const { sesiones, anomalias } = calcularSesiones(args.eventos, args.pausaRetribuida, ahora);

  const porDia = new Map<string, Sesion[]>();
  for (const s of sesiones) {
    if (s.fecha < args.desde || s.fecha > args.hasta) continue;
    (porDia.get(s.fecha) ?? porDia.set(s.fecha, []).get(s.fecha)!).push(s);
  }

  const aprobadas = args.ausencias.filter((a) => a.estado === "aprobada");
  const ausenciaDe = (f: string) => aprobadas.find((a) => a.desde <= f && f <= a.hasta);

  const dias: DiaResumen[] = [];
  const t = { teoricosMin: 0, trabajadosMin: 0, extraMin: 0, deficitMin: 0, diasTrabajados: 0, faltasSinRegistro: 0 };

  for (const fecha of rangoFechas(args.desde, args.hasta)) {
    const ses = porDia.get(fecha) ?? [];
    // Una sesión abierta de un día anterior no suma; la de hoy cuenta de forma provisional.
    const trabajados = ses.reduce((acc, s) => acc + (s.abierta && fecha < hoy ? 0 : s.trabajadosMin), 0);
    const hayAbiertaPasada = ses.some((s) => s.abierta && fecha < hoy);

    let estado: EstadoDia;
    let teoricos = teoricosDia(args.perfil, fecha, args.cuadrante?.get(fecha));
    const aus = ausenciaDe(fecha);

    if (args.perfil.fechaAlta && fecha < args.perfil.fechaAlta) { estado = "previo_alta"; teoricos = 0; }
    else if (aus && aus.tipo !== "falta_injustificada") { estado = aus.tipo; teoricos = 0; }
    else if (args.festivos.has(fecha)) { estado = "festivo"; teoricos = 0; }
    else if (aus) { estado = "falta_injustificada"; }
    else if (teoricos === 0) { estado = "no_laborable"; }
    else if (fecha > hoy) { estado = "futuro"; }
    else if (hayAbiertaPasada) { estado = "incompleto"; }
    else if (trabajados > 0) { estado = "trabajado"; }
    else { estado = "sin_registro"; }

    const cuenta = fecha <= hoy && estado !== "futuro";
    const teoricosContados = cuenta ? teoricos : 0;
    const saldo = cuenta ? trabajados - teoricosContados : 0;

    if (cuenta) {
      t.teoricosMin += teoricosContados;
      t.trabajadosMin += trabajados;
      if (saldo > 0) t.extraMin += saldo; else t.deficitMin += -saldo;
      if (trabajados > 0) t.diasTrabajados++;
      if (estado === "sin_registro") t.faltasSinRegistro++;
    }
    dias.push({ fecha, estado, teoricosMin: teoricosContados, trabajadosMin: cuenta ? trabajados : 0, saldoMin: saldo, sesiones: ses });
  }

  const delMes = anomalias.filter((a) => a.fecha >= args.desde && a.fecha <= args.hasta);
  return {
    dias,
    totales: { ...t, saldoMin: t.trabajadosMin - t.teoricosMin, anomalias: delMes.length },
    anomalias: delMes,
  };
}
