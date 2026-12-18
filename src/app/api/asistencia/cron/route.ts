import { timingSafeEqual } from "node:crypto";
import { and, desc, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { asistenciaFichaje, notificacion } from "@/db/schema";
import { fallo, json, rutaAbierta } from "@/lib/asistencia/servidor";
import { cargarContexto, personasQueFichan, resumenDe } from "@/lib/asistencia/consultas";
import { crearNotificacion } from "@/lib/notificaciones";
import { diaSemanaISO, hoyMadrid, instanteDesdeMadrid, horaMadrid } from "@/lib/asistencia/tiempo";
import { estadoDesdeUltimo } from "@/lib/asistencia/estado";
import { enHorario } from "@/lib/horario";

/**
 * Tarea periódica (cron del servidor cada 10 minutos). Genera dos avisos, sin repetirlos en el día:
 *  1. Recordatorio de entrada: pasados 15 min de la hora prevista y sin haber fichado.
 *  2. Salida olvidada: jornada abierta desde un día anterior o con más de 14 horas.
 * Se autentica con la cabecera x-cron-secret (variable ASISTENCIA_CRON_SECRET).
 */
const MIN = 60_000;

function secretoValido(recibido: string | null) {
  const esperado = process.env.ASISTENCIA_CRON_SECRET;
  if (!esperado || esperado.length < 24 || !recibido) return false;
  const a = Buffer.from(recibido), b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const POST = rutaAbierta(async (req) => {
  if (!secretoValido(req.headers.get("x-cron-secret"))) return fallo("No autorizado", 401);
  // De noche no se toca la base de datos: así Neon puede suspenderse y no consume cómputo.
  if (!enHorario()) return json({ omitido: "fuera de horario" });
  const ahora = new Date();
  const hoy = hoyMadrid(ahora);
  const inicioHoy = instanteDesdeMadrid(hoy);
  const personas = await personasQueFichan(db);
  const ctx = await cargarContexto(db, hoy, hoy, personas.map((p) => p.id));

  const yaAvisado = async (tipo: "asistencia_recordatorio" | "asistencia_salida_olvidada", userId: string | null, titulo: string, mensaje?: string) => {
    const filas = await db.select({ id: notificacion.id, mensaje: notificacion.mensaje }).from(notificacion)
      .where(and(eq(notificacion.tipo, tipo), userId ? eq(notificacion.userId, userId) : eq(notificacion.paraAdmin, true), eq(notificacion.titulo, titulo), gte(notificacion.creadoEn, inicioHoy)));
    return mensaje ? filas.some((f) => f.mensaje === mensaje) : filas.length > 0;
  };

  let recordatorios = 0, olvidos = 0;
  for (const p of personas) {
    const [ultimo] = await db.select({ tipo: asistenciaFichaje.tipo, en: asistenciaFichaje.ocurridoEn }).from(asistenciaFichaje)
      .where(eq(asistenciaFichaje.userId, p.id)).orderBy(desc(asistenciaFichaje.ocurridoEn), desc(asistenciaFichaje.seq)).limit(1);
    const estado = estadoDesdeUltimo(ultimo?.tipo);

    // 2. Salida olvidada
    if (estado !== "fuera" && ultimo && (ultimo.en < inicioHoy || ahora.getTime() - ultimo.en.getTime() > 14 * 60 * MIN)) {
      const t = "⚠️ Falta tu salida";
      if (!(await yaAvisado("asistencia_salida_olvidada", p.id, t))) {
        await crearNotificacion({ tipo: "asistencia_salida_olvidada", paraAgenteId: p.id, titulo: t, mensaje: `Tu última jornada sigue abierta desde las ${horaMadrid(ultimo.en)}. Pide una corrección en Mi asistencia.` });
        olvidos++;
      }
      const ta = "⚠️ Jornada sin cerrar", m = `${p.nombre} tiene la jornada abierta desde las ${horaMadrid(ultimo.en)}.`;
      if (!(await yaAvisado("asistencia_salida_olvidada", null, ta, m))) {
        await crearNotificacion({ tipo: "asistencia_salida_olvidada", paraAdmin: true, titulo: ta, mensaje: m });
      }
      continue;
    }

    // 1. Recordatorio de entrada
    if (estado !== "fuera") continue;
    const r = resumenDe(ctx, p.id, p.perfil, hoy, hoy, ahora);
    const dia = r.dias[0];
    if (!dia || dia.estado !== "sin_registro" || dia.sesiones.length > 0) continue;
    let inicio: string | undefined;
    if (p.perfil.tipoJornada === "fija") inicio = p.perfil.horarioSemanal?.[String(diaSemanaISO(hoy)) as "1"]?.inicio;
    else if (p.perfil.tipoJornada === "turnos") {
      const c = ctx.cuadrante.find((x) => x.userId === p.id && x.fecha === hoy);
      inicio = ctx.turnos.find((t) => t.id === c?.turnoId)?.inicio;
    }
    if (!inicio) continue;
    if (ahora.getTime() < instanteDesdeMadrid(hoy, inicio).getTime() + 15 * MIN) continue;
    const t = "⏰ ¿Has fichado la entrada?";
    if (await yaAvisado("asistencia_recordatorio", p.id, t)) continue;
    await crearNotificacion({ tipo: "asistencia_recordatorio", paraAgenteId: p.id, titulo: t, mensaje: `Tu jornada empezaba a las ${inicio} y todavía no hay entrada registrada.` });
    recordatorios++;
  }
  return json({ ok: true, recordatorios, olvidos });
});

