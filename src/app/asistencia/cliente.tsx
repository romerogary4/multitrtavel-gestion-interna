"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { startRegistration, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Coffee, LogIn, LogOut, Palmtree, Play, Plus, ShieldCheck, Smartphone, TriangleAlert, X } from "lucide-react";
import {
  api, Aviso, Avatar, Boton, Campo, Contenedor, diaSemana, DIAS_SEM, ESTADO_DIA, Etiqueta, EtiquetaEstado, ETIQUETA_AUSENCIA, ETIQUETA_EVENTO,
  fechaCorta, hm, hmCorto, horasDec, Kpi, MESES, Pestanas, rojo, Tabla, Tarjeta, Titulo, useCarga, useMensaje, Vacio,
} from "./_ui";
import { enHorario } from "@/lib/horario";

type Estado = {
  ficha: boolean; estado: "fuera" | "trabajando" | "en_pausa"; hoy: { id: string; tipo: string; hora: string; origen: string }[]; fechaHoy: string;
  periodo: { anio: number; mes: number };
  resumen: {
    totales: { teoricosMin: number; trabajadosMin: number; saldoMin: number; extraMin: number; deficitMin: number; diasTrabajados: number; faltasSinRegistro: number; anomalias: number };
    anomalias: { fecha: string; tipo: string; detalle: string }[];
    dias: { fecha: string; estado: string; teoricosMin: number; trabajadosMin: number; saldoMin: number; sesiones: { entrada: string; salida: string | null; abierta: boolean }[] }[];
  };
  vacaciones: { anio: number; anuales: number; aprobadas: number; pendientes: number; restantes: number };
  dispositivos: { id: string; nombre: string; tipo: string; estado: string; creadoEn: string; ultimoUsoEn: string | null }[];
  pausas: { id: string; nombre: string; retribuida: boolean }[];
  perfil: { tipoJornada: string; horasSemanales: number };
};
type Ausencia = { id: string; userId: string; nombre: string; tipo: string; desde: string; hasta: string; dias: number; estado: string; motivo: string | null; tieneJustificante: boolean; comentarioAdmin: string | null };
type Correccion = { id: string; fecha: string; estado: string; motivo: string; comentarioAdmin: string | null; eventos: { tipo: string; hora: string }[] };

type Tab = "hoy" | "horas" | "ausencias" | "dispositivos";

const ICONO_EVENTO: Record<string, typeof LogIn> = { entrada: LogIn, salida: LogOut, pausa_inicio: Coffee, pausa_fin: Play };
const COLOR_EVENTO: Record<string, string> = { entrada: "#138a5b", salida: "#c8102e", pausa_inicio: "#c47a0a", pausa_fin: "#138a5b" };

export function MiAsistencia({ nombre, userId }: { nombre: string; userId: string }) {
  const [tab, setTab] = useState<Tab>("hoy");
  const [periodo, setPeriodo] = useState(() => { const d = new Date(); return { anio: d.getFullYear(), mes: d.getMonth() + 1 }; });
  const est = useCarga<Estado>(`/api/asistencia/estado?anio=${periodo.anio}&mes=${periodo.mes}`);
  const msg = useMensaje();

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab") as Tab | null;
    if (t && ["hoy", "horas", "ausencias", "dispositivos"].includes(t)) setTab(t);
  }, []);

  // El contador de «hoy» se mantiene al día sin tener que recargar la página.
  useEffect(() => {
    if (tab !== "hoy") return;
    const id = setInterval(() => { if (!document.hidden && enHorario()) est.recargar(); }, 60_000);
    return () => clearInterval(id);
  }, [tab, est.recargar]);

  const sinAprobado = est.datos && !est.datos.dispositivos.some((d) => d.estado === "aprobado");

  return (
    <Contenedor>
      <Titulo sub="Tu jornada, tus horas y tus días libres, tal como quedan registrados.">Mi asistencia</Titulo>
      {msg.aviso}
      {est.error && <Aviso tipo="error">{est.error}</Aviso>}
      <Pestanas valor={tab} onCambio={setTab} opciones={[
        { id: "hoy", texto: "Hoy" }, { id: "horas", texto: "Mis horas" }, { id: "ausencias", texto: "Vacaciones y ausencias" },
        { id: "dispositivos", texto: "Mis dispositivos", badge: sinAprobado ? 1 : undefined },
      ]} />
      {!est.datos ? <Vacio>Cargando…</Vacio> : (
        <>
          {tab === "hoy" && <Hoy d={est.datos} nombre={nombre} irA={setTab} sinAprobado={!!sinAprobado} />}
          {tab === "horas" && <Horas d={est.datos} periodo={periodo} setPeriodo={setPeriodo} recargar={est.recargar} msg={msg} />}
          {tab === "ausencias" && <Ausencias d={est.datos} msg={msg} recargar={est.recargar} yo={userId} />}
          {tab === "dispositivos" && <Dispositivos d={est.datos} msg={msg} recargar={est.recargar} />}
        </>
      )}
    </Contenedor>
  );
}

// ─── Hoy ──────────────────────────────────────────────────────────────────────
function lunesDe(fecha: string) {
  const t = new Date(`${fecha}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() - diaSemana(fecha));
  return Array.from({ length: 7 }, (_, i) => { const x = new Date(t); x.setUTCDate(t.getUTCDate() + i); return x.toISOString().slice(0, 10); });
}

function Hoy({ d, nombre, irA, sinAprobado }: { d: Estado; nombre: string; irA: (t: Tab) => void; sinAprobado: boolean }) {
  const texto = { fuera: "Fuera de jornada", trabajando: "Trabajando", en_pausa: "En pausa" }[d.estado];
  const color = { fuera: "#8b91a0", trabajando: "#138a5b", en_pausa: "#c47a0a" }[d.estado];
  const hoyDia = d.resumen.dias.find((x) => x.fecha === d.fechaHoy);
  const trabajado = hoyDia?.trabajadosMin ?? 0;
  const previsto = hoyDia?.teoricosMin ?? 0;
  const pct = previsto > 0 ? Math.min(100, Math.round((trabajado / previsto) * 100)) : 0;
  const semana = lunesDe(d.fechaHoy).map((f) => ({ f, dia: d.resumen.dias.find((x) => x.fecha === f) }));
  const maxSem = Math.max(480, ...semana.map((x) => Math.max(x.dia?.trabajadosMin ?? 0, x.dia?.teoricosMin ?? 0)));
  const totSem = semana.reduce((a, x) => a + (x.dia?.trabajadosMin ?? 0), 0);
  const v = d.vacaciones;
  const R = 46, C = 2 * Math.PI * R;
  const frac = (n: number) => Math.min(1, n / Math.max(v.anuales, 1));

  return (
    <div style={{ display: "grid", gap: 18 }}>
      {sinAprobado && (
        <Aviso tipo="aviso">
          Aún no tienes ningún móvil autorizado para fichar. <button className="as-link" onClick={() => irA("dispositivos")}>Regístralo ahora</button> y el administrador lo aprobará.
        </Aviso>
      )}

      <section className="as-hero as-entra" aria-label="Tu jornada de hoy">
        <div style={{ padding: "26px 28px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className={d.estado === "trabajando" ? "as-pulso" : ""} aria-hidden style={{ width: 12, height: 12, borderRadius: 99, background: color, display: "inline-block" }} />
            <span style={{ fontSize: 13, fontWeight: 700, color }}>{texto}</span>
          </div>
          <h2 style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-0.035em", marginTop: 10, lineHeight: 1.1 }}>Hola, {nombre.split(" ")[0]}</h2>
          <p style={{ color: "var(--as-ink2)", fontSize: 14.5, marginTop: 8, lineHeight: 1.5, maxWidth: 440 }}>
            {d.ficha
              ? d.estado === "fuera" && d.hoy.length === 0 ? "Para empezar la jornada, abre la cámara del móvil y escanea el QR de la tablet de la oficina."
                : "Escanea el QR de la tablet cuando quieras registrar una pausa o terminar la jornada."
              : "Tu perfil no tiene control de jornada."}
          </p>

          {d.hoy.length > 0 && (
            <ol style={{ listStyle: "none", marginTop: 22, display: "grid", gap: 0 }}>
              {d.hoy.map((f, i) => {
                const I = ICONO_EVENTO[f.tipo] ?? Clock3;
                return (
                  <li key={f.id} style={{ display: "grid", gridTemplateColumns: "34px 1fr auto", gap: 12, alignItems: "center", position: "relative", paddingBottom: i === d.hoy.length - 1 ? 0 : 14 }}>
                    {i < d.hoy.length - 1 && <span aria-hidden style={{ position: "absolute", left: 16, top: 34, bottom: 0, borderLeft: "2px dotted #cfd2dc" }} />}
                    <span aria-hidden style={{ width: 34, height: 34, borderRadius: 99, background: COLOR_EVENTO[f.tipo] + "1a", color: COLOR_EVENTO[f.tipo], display: "inline-flex", alignItems: "center", justifyContent: "center" }}><I size={17} /></span>
                    <span style={{ fontWeight: 600, fontSize: 14.5 }}>{ETIQUETA_EVENTO[f.tipo]} {f.origen === "correccion" && <Etiqueta>Corregido</Etiqueta>}</span>
                    <span className="as-num" style={{ fontWeight: 700, fontSize: 15 }}>{f.hora}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <div className="as-hero-talon">
          <p style={{ fontSize: 12, color: "#ffffffa8", fontWeight: 600 }}>Trabajado hoy</p>
          <p className="as-num" style={{ fontSize: 44, fontWeight: 800, lineHeight: 1 }}>{Math.floor(trabajado / 60)}<span style={{ opacity: 0.55 }}>:</span>{String(Math.round(trabajado % 60)).padStart(2, "0")}</p>
          {previsto > 0 ? (
            <>
              <div style={{ height: 6, background: "#ffffff26", borderRadius: 99, marginTop: 10, overflow: "hidden" }} role="img" aria-label={`${pct}% de la jornada prevista`}>
                <div style={{ width: `${pct}%`, height: "100%", background: "#fff", borderRadius: 99, transition: "width .6s ease" }} />
              </div>
              <p style={{ fontSize: 12, color: "#ffffffa8", marginTop: 6 }}>de {horasDec(previsto)} previstas</p>
            </>
          ) : <p style={{ fontSize: 12, color: "#ffffffa8", marginTop: 6 }}>Sin jornada prevista hoy</p>}
        </div>
      </section>

      <div style={{ display: "grid", gap: 18, gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))" }}>
        <Tarjeta titulo="Esta semana" sub={`${horasDec(totSem)} trabajadas`}>
          <div role="img" aria-label={`Horas trabajadas por día esta semana: ${semana.map((x) => `${DIAS_SEM[diaSemana(x.f)]} ${horasDec(x.dia?.trabajadosMin ?? 0)}`).join(", ")}`}
            style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 8, alignItems: "end", height: 150 }}>
            {semana.map((x) => {
              const t = x.dia?.trabajadosMin ?? 0, p = x.dia?.teoricosMin ?? 0;
              const esHoy = x.f === d.fechaHoy;
              return (
                <div key={x.f} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, height: "100%", justifyContent: "flex-end" }}>
                  <span className="as-num" style={{ fontSize: 11, color: "var(--as-ink2)", fontWeight: 600, minHeight: 14 }}>{t ? (t / 60).toLocaleString("es-ES", { maximumFractionDigits: 1 }) : ""}</span>
                  <div style={{ position: "relative", width: "100%", maxWidth: 30, height: `${(t / maxSem) * 100}%`, minHeight: t ? 4 : 0, background: esHoy ? rojo : "#16213a", borderRadius: "6px 6px 2px 2px", opacity: esHoy ? 1 : 0.88 }} />
                  <span style={{ fontSize: 12, fontWeight: esHoy ? 800 : 600, color: esHoy ? rojo : "var(--as-ink3)" }}>{DIAS_SEM[diaSemana(x.f)][0].toUpperCase()}</span>
                </div>
              );
            })}
          </div>
        </Tarjeta>

        <Tarjeta titulo="Mis vacaciones" sub={`${v.anuales} días al año · ${v.anio}`}>
          <div style={{ display: "flex", alignItems: "center", gap: 22, flexWrap: "wrap" }}>
            <svg width="116" height="116" viewBox="0 0 116 116" role="img" aria-label={`${v.restantes} días disponibles, ${v.aprobadas} aprobados, ${v.pendientes} pendientes`}>
              <circle cx="58" cy="58" r={R} fill="none" stroke="#f0f1f5" strokeWidth="12" />
              <circle cx="58" cy="58" r={R} fill="none" stroke="#2456d6" strokeWidth="12" strokeLinecap="round" strokeDasharray={`${C * frac(v.aprobadas)} ${C}`} transform="rotate(-90 58 58)" />
              <circle cx="58" cy="58" r={R} fill="none" stroke="#9db8f2" strokeWidth="12" strokeLinecap="round" strokeDasharray={`${C * frac(v.pendientes)} ${C}`} strokeDashoffset={-C * frac(v.aprobadas)} transform="rotate(-90 58 58)" />
              <text x="58" y="60" textAnchor="middle" fontSize="26" fontWeight="800" fill="#12141a">{v.restantes}</text>
              <text x="58" y="78" textAnchor="middle" fontSize="11" fill="#8b91a0">disponibles</text>
            </svg>
            <ul style={{ listStyle: "none", display: "grid", gap: 8, fontSize: 13.5 }}>
              <li style={{ display: "flex", gap: 8, alignItems: "center" }}><span aria-hidden style={{ width: 10, height: 10, borderRadius: 3, background: "#2456d6" }} />{v.aprobadas} aprobados o disfrutados</li>
              <li style={{ display: "flex", gap: 8, alignItems: "center" }}><span aria-hidden style={{ width: 10, height: 10, borderRadius: 3, background: "#9db8f2" }} />{v.pendientes} pendientes de aprobar</li>
            </ul>
          </div>
          <div style={{ marginTop: 16 }}><Boton onClick={() => irA("ausencias")}><Palmtree size={16} />Pedir vacaciones o ausencia</Boton></div>
        </Tarjeta>
      </div>
    </div>
  );
}

// ─── Horas ────────────────────────────────────────────────────────────────────
function Horas({ d, periodo, setPeriodo, recargar, msg }: { d: Estado; periodo: { anio: number; mes: number }; setPeriodo: (p: { anio: number; mes: number }) => void; recargar: () => void; msg: ReturnType<typeof useMensaje> }) {
  const t = d.resumen.totales;
  const corr = useCarga<{ correcciones: Correccion[] }>("/api/asistencia/correcciones");
  const [form, setForm] = useState<string | null>(null);
  const mover = (n: number) => { let m = periodo.mes + n, a = periodo.anio; if (m < 1) { m = 12; a--; } if (m > 12) { m = 1; a++; } setPeriodo({ anio: a, mes: m }); };
  const primero = d.resumen.dias[0]?.fecha;
  const huecos = primero ? diaSemana(primero) : 0;
  const leyenda = ["trabajado", "incompleto", "sin_registro", "vacaciones", "baja_medica", "festivo", "no_laborable"];

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Boton tipo="suave" onClick={() => mover(-1)} titulo="Mes anterior"><ChevronLeft size={18} /></Boton>
        <strong style={{ minWidth: 170, textAlign: "center", fontSize: 18, letterSpacing: "-0.02em", textTransform: "capitalize" }}>{MESES[periodo.mes - 1]} {periodo.anio}</strong>
        <Boton tipo="suave" onClick={() => mover(1)} titulo="Mes siguiente"><ChevronRight size={18} /></Boton>
      </div>

      <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
        <Kpi titulo="Trabajadas" valor={hm(t.trabajadosMin)} sub="en el mes" />
        <Kpi titulo="Jornada debida" valor={hm(t.teoricosMin)} sub="hasta hoy" />
        <Kpi titulo="Saldo del mes" valor={hm(t.saldoMin)} color={t.saldoMin < 0 ? rojo : "#138a5b"} sub={t.saldoMin < 0 ? "te faltan horas" : "estás al día"} />
        <Kpi titulo="Incidencias" valor={String(t.anomalias)} color={t.anomalias ? "#c47a0a" : undefined} sub={t.anomalias ? "fichajes por revisar" : "todo en orden"} />
      </div>

      <Tarjeta titulo="El mes de un vistazo">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 6, maxWidth: 560 }}>
          {DIAS_SEM.map((x) => <span key={x} style={{ fontSize: 11.5, color: "var(--as-ink3)", fontWeight: 600, textAlign: "center" }}>{x}</span>)}
          {Array.from({ length: huecos }).map((_, i) => <span key={`h${i}`} />)}
          {d.resumen.dias.map((x) => {
            const e = ESTADO_DIA[x.estado] ?? ESTADO_DIA.no_laborable;
            const lleno = !["futuro", "previo_alta", "no_laborable"].includes(x.estado);
            const texto = `${fechaCorta(x.fecha)}: ${e.texto}${x.trabajadosMin ? `, ${hm(x.trabajadosMin)}` : ""}`;
            return (
              <div key={x.fecha} title={texto} aria-label={texto} role="img"
                style={{ aspectRatio: "1", borderRadius: 11, background: e.fondo, color: e.tinta, border: x.estado === "futuro" ? "1.5px dashed #e3e5ec" : x.fecha === d.fechaHoy ? "2px solid #12141a" : "none",
                  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontSize: 12, lineHeight: 1.15 }}>
                <span style={{ fontWeight: 700, opacity: lleno ? 1 : 0.8 }}>{x.fecha.slice(8)}</span>
                {x.trabajadosMin > 0 && <span className="as-num" style={{ fontSize: 10.5, opacity: 0.92 }}>{(x.trabajadosMin / 60).toLocaleString("es-ES", { maximumFractionDigits: 1 })}h</span>}
              </div>
            );
          })}
        </div>
        <ul aria-label="Leyenda" style={{ listStyle: "none", display: "flex", gap: 14, flexWrap: "wrap", marginTop: 16, fontSize: 12, color: "var(--as-ink2)" }}>
          {leyenda.map((k) => <li key={k} style={{ display: "flex", gap: 6, alignItems: "center" }}><span aria-hidden style={{ width: 11, height: 11, borderRadius: 4, background: ESTADO_DIA[k].fondo, border: k === "no_laborable" ? "1px solid #d3d6df" : "none" }} />{ESTADO_DIA[k].texto}</li>)}
        </ul>
      </Tarjeta>

      {d.resumen.anomalias.length > 0 && (
        <Tarjeta titulo="Para revisar" sub="Fichajes que no cuadran. Puedes pedir que se corrijan.">
          <ul className="as-lista" style={{ listStyle: "none" }}>
            {d.resumen.anomalias.map((a, i) => (
              <li key={i} style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                <span style={{ display: "flex", gap: 10, alignItems: "center" }}><TriangleAlert size={18} color="#c47a0a" aria-hidden /><span><strong>{fechaCorta(a.fecha)}</strong> · {a.detalle}</span></span>
                <Boton onClick={() => setForm(a.fecha)}>Pedir corrección</Boton>
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}

      <Tarjeta titulo="Día a día" acciones={<Boton onClick={() => setForm("")}><Plus size={16} />Pedir corrección de otro día</Boton>}>
        <Tabla cabecera={["Día", "Estado", "Fichajes", "Trabajadas", "Saldo"]} filas={d.resumen.dias.filter((x) => x.estado !== "futuro").map((x) => {
          const e = ESTADO_DIA[x.estado];
          return [
            <span key="d"><strong>{DIAS_SEM[diaSemana(x.fecha)]}</strong> {fechaCorta(x.fecha).slice(0, 5)}</span>,
            <Etiqueta key="e" color={e.tinta} fondo={e.fondo}>{e.texto}</Etiqueta>,
            <span key="f" className="as-num">{x.sesiones.map((s) => `${s.entrada}–${s.salida ?? "…"}`).join("  ·  ") || "—"}</span>,
            x.trabajadosMin ? hm(x.trabajadosMin) : "—",
            x.teoricosMin || x.trabajadosMin ? <span key="s" className="as-num" style={{ color: x.saldoMin < 0 ? rojo : x.saldoMin > 0 ? "#138a5b" : "var(--as-ink3)", fontWeight: 700 }}>{hmCorto(x.saldoMin)}</span> : "—",
          ];
        })} />
      </Tarjeta>

      <Tarjeta titulo="Mis correcciones">
        {!corr.datos?.correcciones.length ? <Vacio>No has pedido ninguna corrección.</Vacio> : (
          <Tabla cabecera={["Día", "Cambio pedido", "Motivo", "Estado", ""]} filas={corr.datos.correcciones.map((c) => [
            fechaCorta(c.fecha), c.eventos.map((e) => `${ETIQUETA_EVENTO[e.tipo].toLowerCase()} ${e.hora}`).join(", "), c.motivo,
            <span key="e"><EtiquetaEstado estado={c.estado} />{c.comentarioAdmin && <em style={{ display: "block", fontSize: 12, color: "var(--as-ink3)", marginTop: 4 }}>{c.comentarioAdmin}</em>}</span>,
            c.estado === "pendiente" ? <Boton key="b" tipo="fantasma" onClick={async () => { try { await api(`/api/asistencia/correcciones/${c.id}`, { method: "PATCH", json: { accion: "cancelar" } }); corr.recargar(); } catch (e: any) { msg.error(e.message); } }}>Retirar</Boton> : "",
          ])} />
        )}
      </Tarjeta>

      {form !== null && <FormCorreccion fecha={form} pausas={d.pausas} cerrar={() => setForm(null)} listo={() => { setForm(null); corr.recargar(); recargar(); msg.ok("Corrección enviada. El administrador la revisará."); }} />}
    </div>
  );
}

function FormCorreccion({ fecha, pausas, cerrar, listo }: { fecha: string; pausas: Estado["pausas"]; cerrar: () => void; listo: () => void }) {
  const ayer = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const [f, setF] = useState(fecha || ayer);
  const [motivo, setMotivo] = useState("");
  const [ev, setEv] = useState<{ tipo: string; hora: string; tipoPausaId?: string }[]>([{ tipo: "salida", hora: "18:00" }]);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  async function enviar() {
    setError(null); setEnviando(true);
    try { await api("/api/asistencia/correcciones", { method: "POST", json: { fecha: f, motivo, eventos: ev.map((e) => ({ ...e, tipoPausaId: e.tipo === "pausa_inicio" ? e.tipoPausaId || pausas[0]?.id : undefined })) } }); listo(); }
    catch (e: any) { setError(e.message); } finally { setEnviando(false); }
  }
  return (
    <Modal titulo="Pedir corrección de fichajes" cerrar={cerrar}>
      <p style={{ color: "var(--as-ink2)", fontSize: 13.5, marginBottom: 16, lineHeight: 1.5 }}>Indica solo los fichajes que faltan: se añaden a los que ya hay ese día. Lo que ya está registrado no se modifica.</p>
      <div style={{ display: "grid", gap: 14 }}>
        <Campo etiqueta="Día"><input type="date" max={ayer} value={f} onChange={(e) => setF(e.target.value)} /></Campo>
        {ev.map((e, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr auto", gap: 8, alignItems: "end" }}>
            <Campo etiqueta="Fichaje">
              <select value={e.tipo} onChange={(x) => setEv(ev.map((y, j) => j === i ? { ...y, tipo: x.target.value } : y))}>
                {Object.entries(ETIQUETA_EVENTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Hora"><input type="time" value={e.hora} onChange={(x) => setEv(ev.map((y, j) => j === i ? { ...y, hora: x.target.value } : y))} /></Campo>
            <Boton tipo="fantasma" onClick={() => setEv(ev.filter((_, j) => j !== i))} deshabilitado={ev.length === 1} titulo="Quitar"><X size={16} /></Boton>
            {e.tipo === "pausa_inicio" && (
              <Campo etiqueta="Tipo de pausa"><select value={e.tipoPausaId ?? pausas[0]?.id} onChange={(x) => setEv(ev.map((y, j) => j === i ? { ...y, tipoPausaId: x.target.value } : y))}>{pausas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Campo>
            )}
          </div>
        ))}
        <div><Boton onClick={() => setEv([...ev, { tipo: "entrada", hora: "09:00" }])} deshabilitado={ev.length >= 12}><Plus size={16} />Añadir otro fichaje</Boton></div>
        <Campo etiqueta="Motivo"><textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={500} placeholder="Ej.: olvidé fichar la salida" /></Campo>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}><Boton onClick={cerrar}>Cancelar</Boton><Boton tipo="primario" onClick={enviar} deshabilitado={enviando || motivo.trim().length < 5}>Enviar corrección</Boton></div>
      </div>
    </Modal>
  );
}

export function Modal({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: React.ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  const cierra = useRef(cerrar);
  cierra.current = cerrar;
  // Accesibilidad: el foco entra en el cuadro, no se escapa con Tab, Escape cierra, la página de fondo no se desplaza y el foco vuelve al botón de origen.
  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    const desborde = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const foco = () => Array.from(caja.current?.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])') ?? []);
    (foco().find((e) => e.tagName !== "BUTTON") ?? foco()[0])?.focus();
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape") return cierra.current();
      if (e.key !== "Tab") return;
      const l = foco(); if (!l.length) return;
      const [p, u] = [l[0], l[l.length - 1]];
      if (e.shiftKey && document.activeElement === p) { e.preventDefault(); u.focus(); }
      else if (!e.shiftKey && document.activeElement === u) { e.preventDefault(); p.focus(); }
    };
    window.addEventListener("keydown", f);
    return () => { window.removeEventListener("keydown", f); document.body.style.overflow = desborde; previo?.focus?.(); };
  }, []);
  return (
    <div role="dialog" aria-modal="true" aria-label={titulo} onClick={cerrar}
      style={{ position: "fixed", inset: 0, background: "rgba(18,20,26,0.5)", backdropFilter: "blur(3px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div ref={caja} className="as as-entra" onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 24, padding: 26, width: "100%", maxWidth: 540, maxHeight: "90vh", overflowY: "auto", boxShadow: "0 30px 80px #12141a40" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 8 }}>
          <h2 style={{ fontSize: 21, fontWeight: 800, letterSpacing: "-0.03em" }}>{titulo}</h2>
          <button onClick={cerrar} aria-label="Cerrar" className="as-btn as-btn-fantasma" style={{ minHeight: 34, padding: "0 8px" }}><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ─── Vacaciones y ausencias ───────────────────────────────────────────────────
function Ausencias({ d, msg, recargar, yo }: { d: Estado; msg: ReturnType<typeof useMensaje>; recargar: () => void; yo: string }) {
  const [anio, setAnio] = useState(d.vacaciones.anio);
  const aus = useCarga<{ ausencias: Ausencia[]; saldo: Estado["vacaciones"]; festivos: { fecha: string; nombre: string }[] }>(`/api/asistencia/ausencias?anio=${anio}`);
  const [tipo, setTipo] = useState("vacaciones");
  const hoy = d.fechaHoy;
  const [desde, setDesde] = useState(hoy);
  const [hasta, setHasta] = useState(hoy);
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);

  const todas = aus.datos?.ausencias ?? [];
  const mias = useMemo(() => todas.filter((a) => a.userId === yo), [todas, yo]);

  const dias = desde && hasta && hasta >= desde ? Math.round((Date.parse(hasta) - Date.parse(desde)) / 86400000) + 1 : 0;
  const choques = tipo === "vacaciones" && dias > 0
    ? todas.filter((a) => a.userId !== yo && a.tipo === "vacaciones" && (a.estado === "aprobada" || a.estado === "pendiente") && a.desde <= hasta && a.hasta >= desde) : [];

  async function pedir() {
    setEnviando(true);
    try {
      await api("/api/asistencia/ausencias", { method: "POST", json: { tipo, desde, hasta, motivo: motivo || undefined } });
      msg.ok("Solicitud enviada. Te avisaremos cuando el administrador la resuelva."); setMotivo(""); aus.recargar(); recargar();
    } catch (e: any) { msg.error(e.message); } finally { setEnviando(false); }
  }
  async function cambiar(id: string, accion: string) {
    try { await api(`/api/asistencia/ausencias/${id}`, { method: "PATCH", json: { accion } }); aus.recargar(); recargar(); } catch (e: any) { msg.error(e.message); }
  }
  async function subir(id: string, f: File | undefined) {
    if (!f) return;
    const fd = new FormData(); fd.append("archivo", f);
    try { await api(`/api/asistencia/ausencias/${id}/justificante`, { method: "POST", body: fd }); msg.ok("Justificante guardado de forma privada."); aus.recargar(); } catch (e: any) { msg.error(e.message); }
  }

  const equipo = todas.filter((a) => a.userId !== yo && a.tipo === "vacaciones" && (a.estado === "aprobada" || a.estado === "pendiente"));
  return (
    <div style={{ display: "grid", gap: 18, gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
      <Tarjeta titulo="Nueva solicitud">
        <div style={{ display: "grid", gap: 14 }}>
          <Campo etiqueta="Tipo">
            <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
              {["vacaciones", "permiso_retribuido", "baja_medica", "falta_justificada"].map((t) => <option key={t} value={t}>{ETIQUETA_AUSENCIA[t]}</option>)}
            </select>
          </Campo>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <Campo etiqueta="Desde"><input type="date" value={desde} min={tipo === "vacaciones" ? hoy : undefined} onChange={(e) => { setDesde(e.target.value); if (hasta < e.target.value) setHasta(e.target.value); }} /></Campo>
            <Campo etiqueta="Hasta"><input type="date" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} /></Campo>
          </div>
          <Campo etiqueta="Motivo (opcional)"><input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} /></Campo>
          {dias > 0 && (
            <p style={{ fontSize: 14, display: "flex", gap: 8, alignItems: "center" }}>
              <CalendarDays size={17} aria-hidden /><span><strong>{dias}</strong> días naturales{tipo === "vacaciones" ? ` · te quedan ${d.vacaciones.restantes} en ${d.vacaciones.anio}` : ""}</span>
            </p>
          )}
          {choques.length > 0 && (
            <Aviso tipo="aviso">
              <strong>Coincides con otras vacaciones:</strong>
              <ul style={{ marginTop: 6, paddingLeft: 18 }}>{choques.map((c) => <li key={c.id}>{c.nombre}: {fechaCorta(c.desde)} – {fechaCorta(c.hasta)} ({c.estado === "aprobada" ? "aprobadas" : "pendientes"})</li>)}</ul>
              <p style={{ marginTop: 6 }}>Puedes enviarla igualmente: decide el administrador, con prioridad por orden de solicitud.</p>
            </Aviso>
          )}
          {tipo === "baja_medica" && <Aviso>Podrás adjuntar el parte de baja después de enviar la solicitud. Se guarda en acceso restringido y solo lo ve el administrador.</Aviso>}
          <Boton tipo="primario" onClick={pedir} deshabilitado={enviando || dias <= 0}>Enviar solicitud</Boton>
        </div>
      </Tarjeta>

      <Tarjeta titulo="Mis solicitudes" acciones={<AnioSel anio={anio} setAnio={setAnio} />}>
        {!mias.length ? <Vacio ilustracion="calendario">No tienes ausencias en {anio}.</Vacio> : (
          <ul className="as-lista" style={{ listStyle: "none" }}>
            {mias.map((a) => (
              <li key={a.id} style={{ display: "block" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <strong>{ETIQUETA_AUSENCIA[a.tipo]}</strong><EtiquetaEstado estado={a.estado} />
                </div>
                <p style={{ fontSize: 13.5, color: "var(--as-ink2)", marginTop: 4 }}>{fechaCorta(a.desde)} – {fechaCorta(a.hasta)} · {a.dias} días</p>
                {a.comentarioAdmin && <p style={{ fontSize: 12.5, color: "var(--as-ink3)", marginTop: 4 }}>Administrador: {a.comentarioAdmin}</p>}
                <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
                  {["baja_medica", "permiso_retribuido", "falta_justificada"].includes(a.tipo) && a.estado !== "cancelada" && a.estado !== "rechazada" && (
                    <label className="as-link" style={{ fontSize: 13 }}>
                      {a.tieneJustificante ? "Cambiar justificante" : "Adjuntar justificante"}
                      <input type="file" accept="application/pdf,image/jpeg,image/png" style={{ display: "none" }} onChange={(e) => subir(a.id, e.target.files?.[0])} />
                    </label>
                  )}
                  {a.tieneJustificante && <a className="as-link" href={`/api/asistencia/ausencias/${a.id}/justificante`} style={{ fontSize: 13 }}>Descargar</a>}
                  {(a.estado === "pendiente" || (a.estado === "aprobada" && a.desde > hoy)) && <Boton tipo="fantasma" onClick={() => cambiar(a.id, "cancelar")}>Cancelar</Boton>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>

      <Tarjeta titulo={`Vacaciones del equipo en ${anio}`} estilo={{ gridColumn: "1 / -1" }}>
        {!equipo.length ? <Vacio ilustracion="calendario">Nadie más tiene vacaciones pedidas todavía.</Vacio> : (
          <Tabla cabecera={["Persona", "Del", "Al", "Días", "Estado"]} filas={equipo.map((a) => [
            <span key="n" style={{ display: "flex", gap: 10, alignItems: "center" }}><Avatar nombre={a.nombre} tam={30} /><strong>{a.nombre}</strong></span>,
            fechaCorta(a.desde), fechaCorta(a.hasta), a.dias, <EtiquetaEstado key="e" estado={a.estado} />,
          ])} />
        )}
        {!!aus.datos?.festivos.length && <p style={{ fontSize: 12.5, color: "var(--as-ink3)", marginTop: 14, lineHeight: 1.6 }}>Festivos: {aus.datos.festivos.map((f) => `${fechaCorta(f.fecha).slice(0, 5)} ${f.nombre}`).join(" · ")}</p>}
      </Tarjeta>
    </div>
  );
}

export function AnioSel({ anio, setAnio }: { anio: number; setAnio: (a: number) => void }) {
  return (
    <span style={{ display: "flex", gap: 4, alignItems: "center" }}>
      <Boton tipo="suave" onClick={() => setAnio(anio - 1)} titulo="Año anterior"><ChevronLeft size={16} /></Boton>
      <strong className="as-num" style={{ minWidth: 48, textAlign: "center" }}>{anio}</strong>
      <Boton tipo="suave" onClick={() => setAnio(anio + 1)} titulo="Año siguiente"><ChevronRight size={16} /></Boton>
    </span>
  );
}

// ─── Dispositivos ─────────────────────────────────────────────────────────────
function Dispositivos({ d, msg, recargar }: { d: Estado; msg: ReturnType<typeof useMensaje>; recargar: () => void }) {
  const [nombre, setNombre] = useState("");
  const [trabajando, setTrabajando] = useState(false);
  const soporta = typeof window !== "undefined" ? browserSupportsWebAuthn() : true;

  async function registrar() {
    setTrabajando(true);
    try {
      const { opciones, estado } = await api<{ opciones: any; estado: string }>("/api/asistencia/dispositivos/registro", { method: "POST" });
      const respuesta = await startRegistration({ optionsJSON: opciones });
      await api("/api/asistencia/dispositivos/verificar", { method: "POST", json: { respuesta, estado, nombre: nombre.trim() || "Mi móvil" } });
      msg.ok("Móvil registrado. Falta que el administrador lo apruebe."); setNombre(""); recargar();
    } catch (e: any) {
      msg.error(e?.name === "NotAllowedError" ? "No se completó la verificación del móvil." : e.message);
    } finally { setTrabajando(false); }
  }
  async function baja(id: string) {
    try { await api(`/api/asistencia/dispositivos/${id}`, { method: "DELETE" }); recargar(); } catch (e: any) { msg.error(e.message); }
  }
  return (
    <div style={{ display: "grid", gap: 18, gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
      <Tarjeta titulo="Registrar este móvil">
        <div style={{ display: "flex", gap: 12, alignItems: "flex-start", marginBottom: 16 }}>
          <span aria-hidden style={{ flex: "none", width: 42, height: 42, borderRadius: 14, background: "#eaf0fd", color: "#2456d6", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><ShieldCheck size={22} /></span>
          <p style={{ color: "var(--as-ink2)", fontSize: 14, lineHeight: 1.55 }}>Abre esta página desde el móvil con el que vas a fichar. Te pedirá huella, cara o PIN y quedará vinculado a tu persona. La clave nunca sale del móvil.</p>
        </div>
        {!soporta && <Aviso tipo="error">Este navegador no admite huella, cara o PIN. Usa Safari o Chrome actualizados.</Aviso>}
        <div style={{ display: "grid", gap: 14 }}>
          <Campo etiqueta="Nombre del dispositivo"><input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} placeholder="Ej.: iPhone de Marta" /></Campo>
          <Boton tipo="primario" onClick={registrar} deshabilitado={trabajando || !soporta}><Smartphone size={17} />Registrar este móvil</Boton>
        </div>
      </Tarjeta>
      <Tarjeta titulo="Mis dispositivos">
        {!d.dispositivos.length ? <Vacio ilustracion="movil">Aún no has registrado ninguno.</Vacio> : (
          <ul className="as-lista" style={{ listStyle: "none" }}>
            {d.dispositivos.map((x) => (
              <li key={x.id} style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                <span style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <span aria-hidden style={{ width: 38, height: 38, borderRadius: 12, background: "#f1f2f6", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><Smartphone size={18} /></span>
                  <span><strong>{x.nombre}</strong><span style={{ display: "block", fontSize: 12.5, color: "var(--as-ink3)" }}>{x.tipo === "asignado" ? "Móvil de empresa" : "Personal"}{x.ultimoUsoEn ? ` · último uso ${new Date(x.ultimoUsoEn).toLocaleDateString("es-ES")}` : ""}</span></span>
                </span>
                <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <EtiquetaEstado estado={x.estado} />
                  {x.estado !== "revocado" && <Boton tipo="fantasma" onClick={() => baja(x.id)}>Dar de baja</Boton>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>
    </div>
  );
}
