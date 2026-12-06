import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { asistenciaAusencia, asistenciaCorreccion, asistenciaDispositivo } from "@/db/schema";
import { ruta, json, fallo } from "@/lib/asistencia/servidor";
import { auditar } from "@/lib/asistencia/auditoria";
import { cargarContexto, personasQueFichan, resumenDe } from "@/lib/asistencia/consultas";
import { hoyMadrid, limitesMes, rangoFechas, horaMadrid } from "@/lib/asistencia/tiempo";
import { saldoVacaciones } from "@/lib/asistencia/vacaciones";
import type { DiaResumen } from "@/lib/asistencia/calculo";

const horas = (min: number) => (min / 60).toFixed(2).replace(".", ",");
// Evita que Excel interprete como fórmula un texto que empiece por = + - @
const celda = (v: string | number) => {
  const s = String(v);
  const seguro = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[;"\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
};
const fila = (v: (string | number)[]) => v.map(celda).join(";");

function totalesDe(dias: DiaResumen[]) {
  let teoricosMin = 0, trabajadosMin = 0, extraMin = 0, deficitMin = 0, diasTrabajados = 0, faltasSinRegistro = 0;
  for (const d of dias) {
    teoricosMin += d.teoricosMin; trabajadosMin += d.trabajadosMin;
    if (d.saldoMin > 0) extraMin += d.saldoMin; else deficitMin += -d.saldoMin;
    if (d.trabajadosMin > 0) diasTrabajados++;
    if (d.estado === "sin_registro") faltasSinRegistro++;
  }
  return { teoricosMin, trabajadosMin, saldoMin: trabajadosMin - teoricosMin, extraMin, deficitMin, diasTrabajados, faltasSinRegistro };
}

// GET /api/asistencia/reportes?anio=&mes=[&formato=csv[&detalle=1]]  (solo administrador)
export const GET = ruta({ admin: true }, async ({ req, session, ip }) => {
  const sp = new URL(req.url).searchParams;
  const hoy = hoyMadrid();
  const anio = Number(sp.get("anio")) || Number(hoy.slice(0, 4));
  const mes = Number(sp.get("mes")) || Number(hoy.slice(5, 7));
  if (mes < 1 || mes > 12 || anio < 2020 || anio > 2100) return fallo("Periodo no válido");
  const { desde, hasta } = limitesMes(anio, mes);
  const desdeAnio = `${anio}-01-01`;

  const personas = await personasQueFichan(db);
  const ids = personas.map((p) => p.id);
  const ctx = await cargarContexto(db, desdeAnio, hasta, ids);
  const ahora = new Date();

  const salida = personas.map((p) => {
    const anioRes = resumenDe(ctx, p.id, p.perfil, desdeAnio, hasta, ahora);
    const mesRes = resumenDe(ctx, p.id, p.perfil, desde, hasta, ahora);
    const diasMes = mesRes.dias;
    const propias = ctx.ausencias.filter((a) => a.userId === p.id);
    const ausenciasMes: Record<string, number> = {};
    for (const a of propias) {
      if (a.estado !== "aprobada") continue;
      const ini = a.desde > desde ? a.desde : desde, fin = a.hasta < hasta ? a.hasta : hasta;
      if (ini > fin) continue;
      let n = 0; for (const _ of rangoFechas(ini, fin)) n++;
      ausenciasMes[a.tipo] = (ausenciasMes[a.tipo] ?? 0) + n;
    }
    const vac = saldoVacaciones(anio, p.perfil.diasVacacionesAnuales, propias);
    return {
      id: p.id, nombre: p.nombre, tipoJornada: p.perfil.tipoJornada, horasSemanales: Number(p.perfil.horasSemanales),
      mes: { ...totalesDe(diasMes), anomalias: mesRes.totales.anomalias },
      acumuladoAnio: { saldoMin: totalesDe(anioRes.dias).saldoMin, trabajadosMin: totalesDe(anioRes.dias).trabajadosMin, teoricosMin: totalesDe(anioRes.dias).teoricosMin },
      vacaciones: vac, ausenciasMes, anomalias: mesRes.anomalias,
      dias: diasMes.map((d) => ({ fecha: d.fecha, estado: d.estado, teoricosMin: d.teoricosMin, trabajadosMin: d.trabajadosMin, saldoMin: d.saldoMin, sesiones: d.sesiones.map((s) => ({ entrada: horaMadrid(s.entrada), salida: s.salida ? horaMadrid(s.salida) : null, abierta: s.abierta })) })),
    };
  });

  if (sp.get("formato") === "csv") {
    await auditar(db, { actorId: session.user.id, accion: "reporte_exportado", recursoTipo: "reporte", detalle: { anio, mes, detalle: sp.get("detalle") === "1" }, ip });
    const lineas: string[] = [];
    if (sp.get("detalle") === "1") {
      lineas.push(fila(["Persona", "Fecha", "Estado", "Horas teóricas", "Horas trabajadas", "Saldo", "Fichajes"]));
      for (const p of salida) for (const d of p.dias) {
        lineas.push(fila([p.nombre, d.fecha.split("-").reverse().join("/"), d.estado, horas(d.teoricosMin), horas(d.trabajadosMin), horas(d.saldoMin),
          d.sesiones.map((s) => `${s.entrada}-${s.salida ?? "?"}`).join(" | ")]));
      }
    } else {
      lineas.push(fila(["Persona", "Horas teóricas", "Horas trabajadas", "Saldo del mes", "Horas extra", "Horas pendientes", "Días trabajados", "Días sin registro", "Incidencias", "Bolsa acumulada del año", "Vacaciones disfrutadas", "Vacaciones pendientes de aprobar", "Vacaciones restantes"]));
      for (const p of salida) lineas.push(fila([p.nombre, horas(p.mes.teoricosMin), horas(p.mes.trabajadosMin), horas(p.mes.saldoMin), horas(p.mes.extraMin), horas(p.mes.deficitMin), p.mes.diasTrabajados, p.mes.faltasSinRegistro, p.mes.anomalias, horas(p.acumuladoAnio.saldoMin), p.vacaciones.aprobadas, p.vacaciones.pendientes, p.vacaciones.restantes]));
    }
    return new NextResponse("﻿" + lineas.join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="asistencia-${anio}-${String(mes).padStart(2, "0")}${sp.get("detalle") === "1" ? "-detalle" : ""}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  }

  const [pAus, pCor, pDis] = await Promise.all([
    db.select({ id: asistenciaAusencia.id }).from(asistenciaAusencia).where(eq(asistenciaAusencia.estado, "pendiente")),
    db.select({ id: asistenciaCorreccion.id }).from(asistenciaCorreccion).where(eq(asistenciaCorreccion.estado, "pendiente")),
    db.select({ id: asistenciaDispositivo.id }).from(asistenciaDispositivo).where(and(eq(asistenciaDispositivo.estado, "pendiente"))),
  ]);
  const total = salida.reduce((a, p) => ({
    teoricosMin: a.teoricosMin + p.mes.teoricosMin, trabajadosMin: a.trabajadosMin + p.mes.trabajadosMin,
    extraMin: a.extraMin + p.mes.extraMin, deficitMin: a.deficitMin + p.mes.deficitMin, anomalias: a.anomalias + p.mes.anomalias,
  }), { teoricosMin: 0, trabajadosMin: 0, extraMin: 0, deficitMin: 0, anomalias: 0 });

  return json({
    periodo: { anio, mes, desde, hasta },
    personas: salida, total,
    festivos: ctx.festivosLista.filter((f) => f.fecha >= desde && f.fecha <= hasta).map((f) => ({ fecha: f.fecha, nombre: f.nombre })),
    pendientes: { ausencias: pAus.length, correcciones: pCor.length, dispositivos: pDis.length },
  });
});

