"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Aviso, Boton, diaSemana, DIAS_SEM, ESTADO_DIA, Etiqueta, fechaCorta, hm, hmCorto, MESES, rojo, Tabla, Tarjeta, Titulo, useCarga, Vacio,
} from "../../../asistencia/_ui";

type Dia = { fecha: string; estado: string; teoricosMin: number; trabajadosMin: number; saldoMin: number; sesiones: { entrada: string; salida: string | null; abierta: boolean }[] };
type Persona = {
  id: string; nombre: string; tipoJornada: string; horasSemanales: number;
  mes: { teoricosMin: number; trabajadosMin: number; saldoMin: number; extraMin: number; deficitMin: number; diasTrabajados: number; faltasSinRegistro: number; anomalias: number };
  acumuladoAnio: { saldoMin: number; trabajadosMin: number; teoricosMin: number };
  vacaciones: { anuales: number; aprobadas: number; pendientes: number; restantes: number };
  ausenciasMes: Record<string, number>; anomalias: { fecha: string; tipo: string; detalle: string }[]; dias: Dia[];
};
type Datos = {
  periodo: { anio: number; mes: number; desde: string; hasta: string }; personas: Persona[];
  total: { teoricosMin: number; trabajadosMin: number; extraMin: number; deficitMin: number; anomalias: number };
  festivos: { fecha: string; nombre: string }[]; pendientes: { ausencias: number; correcciones: number; dispositivos: number };
};

const ORDEN_LEYENDA = ["trabajado", "incompleto", "sin_registro", "vacaciones", "baja_medica", "permiso_retribuido", "falta_justificada", "falta_injustificada", "festivo", "no_laborable"];

export function Reportes() {
  const hoy = new Date();
  const [p, setP] = useState({ anio: hoy.getFullYear(), mes: hoy.getMonth() + 1 });
  const r = useCarga<Datos>(`/api/asistencia/reportes?anio=${p.anio}&mes=${p.mes}`);
  const [abierto, setAbierto] = useState<string | null>(null);
  const mover = (n: number) => { let m = p.mes + n, a = p.anio; if (m < 1) { m = 12; a--; } if (m > 12) { m = 1; a++; } setP({ anio: a, mes: m }); setAbierto(null); };
  const d = r.datos;
  const mx = d ? Math.max(1, ...d.personas.map((x) => Math.max(x.mes.trabajadosMin, x.mes.teoricosMin))) : 1;
  const csv = (detalle: boolean) => `/api/asistencia/reportes?anio=${p.anio}&mes=${p.mes}&formato=csv${detalle ? "&detalle=1" : ""}`;
  const pend = d ? d.pendientes.ausencias + d.pendientes.correcciones + d.pendientes.dispositivos : 0;

  return (
    <>
      <style>{`@media print { .sidebar, .sidebar-toggle, .no-imprimir { display: none !important; } .main-content { margin-left: 0 !important; padding: 0 !important; } body { background: #fff !important; } section { break-inside: avoid; } }`}</style>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div>
          <Link href="/admin/asistencia" className="no-imprimir" style={{ fontSize: 13, color: "#6b7280" }}>‹ Control de asistencia</Link>
          <div style={{ marginTop: 8 }}><Titulo sub="Horas de cada persona, bolsa de horas, ausencias y vacaciones. Datos listos para contabilidad y para una inspección.">Reportes de asistencia</Titulo></div>
        </div>
        <div className="no-imprimir" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Boton onClick={() => window.print()}>Imprimir o guardar en PDF</Boton>
          <a href={csv(false)}><Boton>Descargar resumen (Excel)</Boton></a>
          <a href={csv(true)}><Boton>Descargar detalle por día</Boton></a>
        </div>
      </div>

      <div className="no-imprimir" style={{ display: "flex", alignItems: "center", gap: 10, margin: "4px 0 18px" }}>
        <Boton onClick={() => mover(-1)} titulo="Mes anterior">‹</Boton>
        <strong style={{ minWidth: 170, textAlign: "center", fontFamily: "var(--font-playfair)", fontSize: 22, textTransform: "capitalize" }}>{MESES[p.mes - 1]} {p.anio}</strong>
        <Boton onClick={() => mover(1)} titulo="Mes siguiente">›</Boton>
      </div>
      <h2 style={{ display: "none" }} className="solo-imprimir">{MESES[p.mes - 1]} {p.anio}</h2>

      {r.error && <Aviso tipo="error">{r.error}</Aviso>}
      {!d ? <Vacio>Calculando…</Vacio> : !d.personas.length ? <Tarjeta><Vacio>No hay personas con control de jornada activado.</Vacio></Tarjeta> : (
        <div style={{ display: "grid", gap: 16 }}>
          {pend > 0 && <div className="no-imprimir"><Aviso tipo="aviso">Hay {pend} cosas por resolver ({d.pendientes.ausencias} ausencias, {d.pendientes.correcciones} correcciones, {d.pendientes.dispositivos} dispositivos). Los totales cambiarán cuando las resuelvas. <Link href="/admin/asistencia" style={{ fontWeight: 700, textDecoration: "underline" }}>Ir a resolverlas</Link></Aviso></div>}

          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
            {[
              { t: "Horas trabajadas", v: hm(d.total.trabajadosMin), s: `de ${hm(d.total.teoricosMin)} debidas` },
              { t: "Horas extra", v: hm(d.total.extraMin), s: "por encima de la jornada de cada día" },
              { t: "Horas pendientes", v: hm(d.total.deficitMin), s: "jornada no cumplida", c: d.total.deficitMin > 0 ? rojo : undefined },
              { t: "Incidencias", v: String(d.total.anomalias), s: "fichajes por revisar", c: d.total.anomalias > 0 ? "#d97706" : undefined },
            ].map((k) => (
              <Tarjeta key={k.t} estilo={{ padding: 16 }}>
                <p style={{ fontSize: 12, color: "#6b7280", fontWeight: 600 }}>{k.t}</p>
                <p style={{ fontSize: 26, fontWeight: 800, marginTop: 4, color: k.c }}>{k.v}</p>
                <p style={{ fontSize: 12, color: "#9ca3af", marginTop: 2 }}>{k.s}</p>
              </Tarjeta>
            ))}
          </div>

          <Tarjeta titulo="El mes de un vistazo">
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "separate", borderSpacing: 3, fontSize: 11 }}>
                <thead><tr><th scope="col" style={{ textAlign: "left", paddingRight: 12 }}>Persona</th>
                  {d.personas[0].dias.map((x) => <th key={x.fecha} scope="col" style={{ fontWeight: 600, color: diaSemana(x.fecha) >= 5 ? rojo : "#6b7280", minWidth: 28 }}>{DIAS_SEM[diaSemana(x.fecha)][0].toUpperCase()}<br />{x.fecha.slice(8)}</th>)}</tr></thead>
                <tbody>
                  {d.personas.map((u) => (
                    <tr key={u.id}>
                      <th scope="row" style={{ textAlign: "left", whiteSpace: "nowrap", paddingRight: 12, fontSize: 13 }}>{u.nombre}</th>
                      {u.dias.map((x) => {
                        const e = ESTADO_DIA[x.estado];
                        const texto = `${u.nombre}, ${fechaCorta(x.fecha)}: ${e.texto}${x.trabajadosMin ? `, ${hm(x.trabajadosMin)}` : ""}`;
                        return (
                          <td key={x.fecha}>
                            <button onClick={() => setAbierto(abierto === u.id ? null : u.id)} title={texto} aria-label={texto}
                              style={{ width: 28, height: 28, borderRadius: 7, border: x.estado === "futuro" ? "1.5px dashed #e5e7eb" : "none", background: e.fondo, color: e.tinta, fontSize: 10, fontWeight: 700, cursor: "pointer" }}>
                              {x.trabajadosMin ? Math.round(x.trabajadosMin / 60) : ""}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul style={{ listStyle: "none", display: "flex", gap: 14, flexWrap: "wrap", marginTop: 14, fontSize: 12, color: "#4b5563" }} aria-label="Leyenda">
              {ORDEN_LEYENDA.map((k) => <li key={k} style={{ display: "flex", gap: 6, alignItems: "center" }}><span aria-hidden style={{ width: 12, height: 12, borderRadius: 4, background: ESTADO_DIA[k].fondo, border: k === "no_laborable" ? "1px solid #d1d5db" : "none" }} />{ESTADO_DIA[k].texto}</li>)}
            </ul>
            <p style={{ fontSize: 12, color: "#9ca3af", marginTop: 8 }}>El número de cada casilla son las horas trabajadas ese día. Pulsa una persona para ver su detalle.</p>
          </Tarjeta>

          <Tarjeta titulo="Horas por persona">
            <ul style={{ listStyle: "none", display: "grid", gap: 14 }}>
              {d.personas.map((u) => (
                <li key={u.id}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", fontSize: 14 }}>
                    <strong>{u.nombre}</strong>
                    <span><span style={{ color: "#6b7280" }}>{hm(u.mes.trabajadosMin)} de {hm(u.mes.teoricosMin)}</span> · <strong style={{ color: u.mes.saldoMin < 0 ? rojo : "#16a34a" }}>{hmCorto(u.mes.saldoMin)} h</strong></span>
                  </div>
                  <div style={{ position: "relative", height: 10, background: "#f3f4f6", borderRadius: 99, marginTop: 6 }} role="img" aria-label={`${u.nombre}: ${hm(u.mes.trabajadosMin)} trabajadas de ${hm(u.mes.teoricosMin)} debidas`}>
                    <div style={{ width: `${(u.mes.trabajadosMin / mx) * 100}%`, height: "100%", background: u.mes.saldoMin < 0 ? "#d97706" : "#16a34a", borderRadius: 99 }} />
                    <div title="Jornada debida" style={{ position: "absolute", top: -3, bottom: -3, left: `${(u.mes.teoricosMin / mx) * 100}%`, width: 2, background: "#111" }} />
                  </div>
                </li>
              ))}
            </ul>
            <p style={{ fontSize: 12, color: "#9ca3af", marginTop: 12 }}>La barra son las horas trabajadas; la marca negra, la jornada debida hasta hoy.</p>
          </Tarjeta>

          <Tarjeta titulo="Resumen para contabilidad">
            <Tabla cabecera={["Persona", "Jornada", "Debidas", "Trabajadas", "Saldo", "Extra", "Bolsa del año", "Días trab.", "Sin registro", "Incid.", "Vacaciones"]} filas={d.personas.map((u) => [
              <button key="n" onClick={() => setAbierto(abierto === u.id ? null : u.id)} style={{ background: "none", border: "none", cursor: "pointer", fontWeight: 700, fontFamily: "inherit", fontSize: 13, textAlign: "left" }}>{u.nombre}</button>,
              `${u.horasSemanales} h/sem`, hm(u.mes.teoricosMin), hm(u.mes.trabajadosMin),
              <strong key="s" style={{ color: u.mes.saldoMin < 0 ? rojo : "#16a34a" }}>{hmCorto(u.mes.saldoMin)}</strong>, hm(u.mes.extraMin),
              <span key="b" style={{ color: u.acumuladoAnio.saldoMin < 0 ? rojo : "inherit" }}>{hmCorto(u.acumuladoAnio.saldoMin)}</span>,
              u.mes.diasTrabajados, u.mes.faltasSinRegistro || "—", u.mes.anomalias || "—",
              <span key="v" style={{ whiteSpace: "nowrap" }}>{u.vacaciones.aprobadas}/{u.vacaciones.anuales} <span style={{ color: "#6b7280" }}>({u.vacaciones.restantes} libres)</span></span>,
            ])} />
          </Tarjeta>

          {d.personas.filter((u) => abierto === u.id).map((u) => (
            <Tarjeta key={u.id} titulo={`Detalle de ${u.nombre}`} acciones={<span className="no-imprimir"><Boton tipo="fantasma" onClick={() => setAbierto(null)}>Cerrar</Boton></span>}>
              {u.anomalias.length > 0 && <div style={{ marginBottom: 12 }}><Aviso tipo="aviso">{u.anomalias.map((a) => `${fechaCorta(a.fecha)}: ${a.detalle}`).join(" · ")}</Aviso></div>}
              {Object.keys(u.ausenciasMes).length > 0 && <p style={{ fontSize: 13, marginBottom: 10 }}>Ausencias aprobadas este mes: {Object.entries(u.ausenciasMes).map(([k, v]) => `${ESTADO_DIA[k]?.texto ?? k} ${v} d`).join(" · ")}</p>}
              <Tabla cabecera={["Día", "Estado", "Fichajes", "Trabajadas", "Debidas", "Saldo"]} filas={u.dias.filter((x) => x.estado !== "futuro" && x.estado !== "previo_alta").map((x) => {
                const e = ESTADO_DIA[x.estado];
                return [`${DIAS_SEM[diaSemana(x.fecha)]} ${fechaCorta(x.fecha).slice(0, 5)}`, <Etiqueta key="e" color={e.tinta} fondo={e.fondo}>{e.texto}</Etiqueta>,
                  x.sesiones.map((s) => `${s.entrada}–${s.salida ?? "…"}`).join(" · ") || "—", x.trabajadosMin ? hm(x.trabajadosMin) : "—", x.teoricosMin ? hm(x.teoricosMin) : "—",
                  x.saldoMin ? <span key="s" style={{ color: x.saldoMin < 0 ? rojo : "#16a34a", fontWeight: 600 }}>{hmCorto(x.saldoMin)}</span> : "—"];
              })} />
            </Tarjeta>
          ))}

          {d.festivos.length > 0 && <p style={{ fontSize: 12, color: "#6b7280" }}>Festivos del mes: {d.festivos.map((f) => `${fechaCorta(f.fecha).slice(0, 5)} ${f.nombre}`).join(" · ")}</p>}
        </div>
      )}
    </>
  );
}
