"use client";

import { useEffect, useMemo, useState } from "react";
import { startRegistration, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import {
  api, Aviso, Boton, Campo, campo, diaSemana, DIAS_SEM, ESTADO_DIA, Etiqueta, EtiquetaEstado, ETIQUETA_AUSENCIA, ETIQUETA_EVENTO,
  fechaCorta, hm, hmCorto, MESES, Pestanas, rojo, Tabla, Tarjeta, Titulo, useCarga, useMensaje, Vacio,
} from "./_ui";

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

export function MiAsistencia({ nombre, userId }: { nombre: string; userId: string }) {
  const [tab, setTab] = useState<Tab>("hoy");
  const [periodo, setPeriodo] = useState(() => { const d = new Date(); return { anio: d.getFullYear(), mes: d.getMonth() + 1 }; });
  const est = useCarga<Estado>(`/api/asistencia/estado?anio=${periodo.anio}&mes=${periodo.mes}`);
  const msg = useMensaje();

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab") as Tab | null;
    if (t && ["hoy", "horas", "ausencias", "dispositivos"].includes(t)) setTab(t);
  }, []);

  const sinAprobado = est.datos && !est.datos.dispositivos.some((d) => d.estado === "aprobado");

  return (
    <>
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
    </>
  );
}

// ─── Hoy ──────────────────────────────────────────────────────────────────────
function Hoy({ d, nombre, irA, sinAprobado }: { d: Estado; nombre: string; irA: (t: Tab) => void; sinAprobado: boolean }) {
  const texto = { fuera: "Fuera de jornada", trabajando: "Trabajando", en_pausa: "En pausa" }[d.estado];
  const color = { fuera: "#6b7280", trabajando: "#16a34a", en_pausa: "#d97706" }[d.estado];
  const hoyDia = d.resumen.dias.find((x) => x.fecha === d.fechaHoy);
  return (
    <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
      <Tarjeta estilo={{ gridColumn: "1 / -1", display: "flex", gap: 24, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ width: 14, height: 14, borderRadius: 99, background: color, boxShadow: d.estado === "trabajando" ? `0 0 0 6px ${color}22` : "none" }} aria-hidden />
        <div style={{ flex: 1, minWidth: 220 }}>
          <p style={{ fontFamily: "var(--font-playfair)", fontSize: 26, fontWeight: 700 }}>{texto}</p>
          <p style={{ color: "#6b7280", fontSize: 14, marginTop: 4 }}>
            {d.ficha ? `Hola, ${nombre.split(" ")[0]}. Para fichar, escanea con el móvil el QR de la tablet de la oficina.` : "Tu perfil no tiene control de jornada."}
          </p>
        </div>
        {hoyDia && <div style={{ textAlign: "right" }}><p style={{ fontSize: 30, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{hm(hoyDia.trabajadosMin)}</p><p style={{ fontSize: 12, color: "#6b7280" }}>trabajadas hoy hasta ahora</p></div>}
      </Tarjeta>

      {sinAprobado && (
        <div style={{ gridColumn: "1 / -1" }}>
          <Aviso tipo="aviso">
            Aún no tienes ningún móvil autorizado para fichar. <button onClick={() => irA("dispositivos")} style={{ color: rojo, fontWeight: 700, background: "none", border: "none", cursor: "pointer", textDecoration: "underline", fontFamily: "inherit" }}>Regístralo ahora</button> y el administrador lo aprobará.
          </Aviso>
        </div>
      )}

      <Tarjeta titulo="Fichajes de hoy">
        {d.hoy.length === 0 ? <Vacio>Todavía no has fichado hoy.</Vacio> : (
          <ol style={{ listStyle: "none", display: "grid", gap: 10 }}>
            {d.hoy.map((f) => (
              <li key={f.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #f3f4f6", paddingBottom: 8 }}>
                <span style={{ fontWeight: 600 }}>{ETIQUETA_EVENTO[f.tipo]}</span>
                <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  {f.origen === "correccion" && <Etiqueta>Corregido</Etiqueta>}
                  <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 700 }}>{f.hora}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </Tarjeta>

      <Tarjeta titulo="Mis vacaciones">
        <p style={{ fontSize: 34, fontWeight: 800 }}>{d.vacaciones.restantes} <span style={{ fontSize: 15, fontWeight: 500, color: "#6b7280" }}>días disponibles en {d.vacaciones.anio}</span></p>
        <p style={{ color: "#6b7280", fontSize: 13, marginTop: 6 }}>{d.vacaciones.aprobadas} disfrutadas o aprobadas · {d.vacaciones.pendientes} pendientes de aprobar · {d.vacaciones.anuales} al año</p>
        <div style={{ height: 8, background: "#f3f4f6", borderRadius: 99, marginTop: 14, overflow: "hidden", display: "flex" }} aria-hidden>
          <div style={{ width: `${(d.vacaciones.aprobadas / Math.max(d.vacaciones.anuales, 1)) * 100}%`, background: "#2563eb" }} />
          <div style={{ width: `${(d.vacaciones.pendientes / Math.max(d.vacaciones.anuales, 1)) * 100}%`, background: "#93c5fd" }} />
        </div>
        <div style={{ marginTop: 14 }}><Boton onClick={() => irA("ausencias")}>Pedir vacaciones o ausencia</Boton></div>
      </Tarjeta>
    </div>
  );
}

// ─── Horas ────────────────────────────────────────────────────────────────────
function Horas({ d, periodo, setPeriodo, recargar, msg }: { d: Estado; periodo: { anio: number; mes: number }; setPeriodo: (p: { anio: number; mes: number }) => void; recargar: () => void; msg: ReturnType<typeof useMensaje> }) {
  const t = d.resumen.totales;
  const corr = useCarga<{ correcciones: Correccion[] }>("/api/asistencia/correcciones");
  const [form, setForm] = useState<string | null>(null);
  const mover = (n: number) => { let m = periodo.mes + n, a = periodo.anio; if (m < 1) { m = 12; a--; } if (m > 12) { m = 1; a++; } setPeriodo({ anio: a, mes: m }); };
  const kpi = [
    { t: "Trabajadas", v: hm(t.trabajadosMin) }, { t: "Jornada debida", v: hm(t.teoricosMin) },
    { t: "Saldo del mes", v: hm(t.saldoMin), c: t.saldoMin < 0 ? rojo : "#16a34a" }, { t: "Incidencias", v: String(t.anomalias), c: t.anomalias ? "#d97706" : undefined },
  ];
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <Boton onClick={() => mover(-1)} titulo="Mes anterior">‹</Boton>
        <strong style={{ minWidth: 150, textAlign: "center", textTransform: "capitalize" }}>{MESES[periodo.mes - 1]} {periodo.anio}</strong>
        <Boton onClick={() => mover(1)} titulo="Mes siguiente">›</Boton>
      </div>
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
        {kpi.map((k) => <Tarjeta key={k.t} estilo={{ padding: 16 }}><p style={{ fontSize: 12, color: "#6b7280", fontWeight: 600 }}>{k.t}</p><p style={{ fontSize: 24, fontWeight: 800, marginTop: 4, color: k.c }}>{k.v}</p></Tarjeta>)}
      </div>

      {d.resumen.anomalias.length > 0 && (
        <Tarjeta titulo="Para revisar">
          <ul style={{ display: "grid", gap: 8, listStyle: "none" }}>
            {d.resumen.anomalias.map((a, i) => (
              <li key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <span><strong>{fechaCorta(a.fecha)}</strong> · {a.detalle}</span>
                <Boton onClick={() => setForm(a.fecha)}>Pedir corrección</Boton>
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}

      <Tarjeta titulo="Día a día" acciones={<Boton onClick={() => setForm("")}>Pedir corrección de otro día</Boton>}>
        <Tabla cabecera={["Día", "Estado", "Fichajes", "Trabajadas", "Saldo"]} filas={d.resumen.dias.filter((x) => x.estado !== "futuro").map((x) => {
          const e = ESTADO_DIA[x.estado];
          return [
            <span key="d"><strong>{DIAS_SEM[diaSemana(x.fecha)]}</strong> {fechaCorta(x.fecha).slice(0, 5)}</span>,
            <Etiqueta key="e" color={e.tinta === "#fff" ? "#fff" : e.tinta} fondo={e.fondo}>{e.texto}</Etiqueta>,
            x.sesiones.map((s) => `${s.entrada}–${s.salida ?? "…"}`).join("  ·  ") || "—",
            x.trabajadosMin ? hm(x.trabajadosMin) : "—",
            x.teoricosMin || x.trabajadosMin ? <span key="s" style={{ color: x.saldoMin < 0 ? rojo : x.saldoMin > 0 ? "#16a34a" : "#6b7280", fontWeight: 600 }}>{hmCorto(x.saldoMin)}</span> : "—",
          ];
        })} />
      </Tarjeta>

      <Tarjeta titulo="Mis correcciones">
        {!corr.datos?.correcciones.length ? <Vacio>No has pedido ninguna corrección.</Vacio> : (
          <Tabla cabecera={["Día", "Cambio pedido", "Motivo", "Estado", ""]} filas={corr.datos.correcciones.map((c) => [
            fechaCorta(c.fecha), c.eventos.map((e) => `${ETIQUETA_EVENTO[e.tipo].toLowerCase()} ${e.hora}`).join(", "), c.motivo,
            <span key="e"><EtiquetaEstado estado={c.estado} />{c.comentarioAdmin && <em style={{ display: "block", fontSize: 12, color: "#6b7280" }}>{c.comentarioAdmin}</em>}</span>,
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
      <p style={{ color: "#6b7280", fontSize: 13, marginBottom: 14 }}>Indica solo los fichajes que faltan: se añaden a los que ya hay ese día. Lo que ya está registrado no se modifica.</p>
      <div style={{ display: "grid", gap: 12 }}>
        <Campo etiqueta="Día"><input type="date" max={ayer} value={f} onChange={(e) => setF(e.target.value)} style={campo} /></Campo>
        {ev.map((e, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr auto", gap: 8, alignItems: "end" }}>
            <Campo etiqueta="Fichaje">
              <select value={e.tipo} onChange={(x) => setEv(ev.map((y, j) => j === i ? { ...y, tipo: x.target.value } : y))} style={campo}>
                {Object.entries(ETIQUETA_EVENTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Hora"><input type="time" value={e.hora} onChange={(x) => setEv(ev.map((y, j) => j === i ? { ...y, hora: x.target.value } : y))} style={campo} /></Campo>
            <Boton tipo="fantasma" onClick={() => setEv(ev.filter((_, j) => j !== i))} deshabilitado={ev.length === 1} titulo="Quitar">✕</Boton>
            {e.tipo === "pausa_inicio" && (
              <Campo etiqueta="Tipo de pausa"><select value={e.tipoPausaId ?? pausas[0]?.id} onChange={(x) => setEv(ev.map((y, j) => j === i ? { ...y, tipoPausaId: x.target.value } : y))} style={campo}>{pausas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Campo>
            )}
          </div>
        ))}
        <div><Boton onClick={() => setEv([...ev, { tipo: "entrada", hora: "09:00" }])} deshabilitado={ev.length >= 12}>Añadir otro fichaje</Boton></div>
        <Campo etiqueta="Motivo"><textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={500} style={campo} placeholder="Ej.: olvidé fichar la salida" /></Campo>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}><Boton onClick={cerrar}>Cancelar</Boton><Boton tipo="primario" onClick={enviar} deshabilitado={enviando || motivo.trim().length < 5}>Enviar corrección</Boton></div>
      </div>
    </Modal>
  );
}

export function Modal({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: React.ReactNode }) {
  useEffect(() => { const f = (e: KeyboardEvent) => e.key === "Escape" && cerrar(); window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, [cerrar]);
  return (
    <div role="dialog" aria-modal="true" aria-label={titulo} onClick={cerrar} style={{ position: "fixed", inset: 0, background: "rgba(15,15,15,0.45)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 20, padding: 24, width: "100%", maxWidth: 520, maxHeight: "90vh", overflowY: "auto" }}>
        <h2 style={{ fontFamily: "var(--font-playfair)", fontSize: 22, marginBottom: 6 }}>{titulo}</h2>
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
    <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
      <Tarjeta titulo="Nueva solicitud">
        <div style={{ display: "grid", gap: 12 }}>
          <Campo etiqueta="Tipo">
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} style={campo}>
              {["vacaciones", "permiso_retribuido", "baja_medica", "falta_justificada"].map((t) => <option key={t} value={t}>{ETIQUETA_AUSENCIA[t]}</option>)}
            </select>
          </Campo>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <Campo etiqueta="Desde"><input type="date" value={desde} min={tipo === "vacaciones" ? hoy : undefined} onChange={(e) => { setDesde(e.target.value); if (hasta < e.target.value) setHasta(e.target.value); }} style={campo} /></Campo>
            <Campo etiqueta="Hasta"><input type="date" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} style={campo} /></Campo>
          </div>
          <Campo etiqueta="Motivo (opcional)"><input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} style={campo} /></Campo>
          {dias > 0 && <p style={{ fontSize: 13, color: "#4b5563" }}><strong>{dias}</strong> días naturales{tipo === "vacaciones" ? ` · te quedan ${d.vacaciones.restantes} en ${d.vacaciones.anio}` : ""}</p>}
          {choques.length > 0 && (
            <Aviso tipo="aviso">
              <strong>Coincides con otras vacaciones:</strong>
              <ul style={{ marginTop: 6, paddingLeft: 18 }}>{choques.map((c) => <li key={c.id}>{c.nombre}: {fechaCorta(c.desde)} – {fechaCorta(c.hasta)} ({c.estado === "aprobada" ? "aprobadas" : "pendientes"})</li>)}</ul>
              <p style={{ marginTop: 6 }}>Puedes enviarla igualmente: decide el administrador, con prioridad por orden de solicitud.</p>
            </Aviso>
          )}
          {tipo === "baja_medica" && <Aviso>Podrás adjuntar el parte de baja después de enviar la solicitud. Se guarda cifrado en acceso restringido y solo lo ve el administrador.</Aviso>}
          <Boton tipo="primario" onClick={pedir} deshabilitado={enviando || dias <= 0}>Enviar solicitud</Boton>
        </div>
      </Tarjeta>

      <Tarjeta titulo="Mis solicitudes" acciones={<AnioSel anio={anio} setAnio={setAnio} />}>
        {!mias.length ? <Vacio>No tienes ausencias en {anio}.</Vacio> : (
          <ul style={{ listStyle: "none", display: "grid", gap: 12 }}>
            {mias.map((a) => (
              <li key={a.id} style={{ border: "1px solid #f0f0f3", borderRadius: 12, padding: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <strong>{ETIQUETA_AUSENCIA[a.tipo]}</strong><EtiquetaEstado estado={a.estado} />
                </div>
                <p style={{ fontSize: 13, color: "#4b5563", marginTop: 4 }}>{fechaCorta(a.desde)} – {fechaCorta(a.hasta)} · {a.dias} días</p>
                {a.comentarioAdmin && <p style={{ fontSize: 12, color: "#6b7280", marginTop: 4 }}>Administrador: {a.comentarioAdmin}</p>}
                <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap", alignItems: "center" }}>
                  {["baja_medica", "permiso_retribuido", "falta_justificada"].includes(a.tipo) && a.estado !== "cancelada" && a.estado !== "rechazada" && (
                    <label style={{ fontSize: 12, fontWeight: 600, color: rojo, cursor: "pointer" }}>
                      {a.tieneJustificante ? "Cambiar justificante" : "Adjuntar justificante"}
                      <input type="file" accept="application/pdf,image/jpeg,image/png" style={{ display: "none" }} onChange={(e) => subir(a.id, e.target.files?.[0])} />
                    </label>
                  )}
                  {a.tieneJustificante && <a href={`/api/asistencia/ausencias/${a.id}/justificante`} style={{ fontSize: 12, fontWeight: 600 }}>Descargar</a>}
                  {(a.estado === "pendiente" || (a.estado === "aprobada" && a.desde > hoy)) && <Boton tipo="fantasma" onClick={() => cambiar(a.id, "cancelar")}>Cancelar</Boton>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>

      <Tarjeta titulo={`Vacaciones del equipo en ${anio}`} estilo={{ gridColumn: "1 / -1" }}>
        {!equipo.length ? <Vacio>Nadie más tiene vacaciones pedidas todavía.</Vacio> : (
          <Tabla cabecera={["Persona", "Del", "Al", "Días", "Estado"]} filas={equipo.map((a) => [<strong key="n">{a.nombre}</strong>, fechaCorta(a.desde), fechaCorta(a.hasta), a.dias, <EtiquetaEstado key="e" estado={a.estado} />])} />
        )}
        {!!aus.datos?.festivos.length && <p style={{ fontSize: 12, color: "#6b7280", marginTop: 14 }}>Festivos: {aus.datos.festivos.map((f) => `${fechaCorta(f.fecha).slice(0, 5)} ${f.nombre}`).join(" · ")}</p>}
      </Tarjeta>
    </div>
  );
}

export function AnioSel({ anio, setAnio }: { anio: number; setAnio: (a: number) => void }) {
  return <span style={{ display: "flex", gap: 6, alignItems: "center" }}><Boton onClick={() => setAnio(anio - 1)} titulo="Año anterior">‹</Boton><strong>{anio}</strong><Boton onClick={() => setAnio(anio + 1)} titulo="Año siguiente">›</Boton></span>;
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
    <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
      <Tarjeta titulo="Registrar este móvil">
        <p style={{ color: "#4b5563", fontSize: 14, lineHeight: 1.5, marginBottom: 14 }}>Abre esta página desde el móvil con el que vas a fichar. Te pedirá huella, cara o PIN y quedará vinculado a tu persona. La clave nunca sale del móvil.</p>
        {!soporta && <Aviso tipo="error">Este navegador no admite huella, cara o PIN. Usa Safari o Chrome actualizados.</Aviso>}
        <div style={{ display: "grid", gap: 12 }}>
          <Campo etiqueta="Nombre del dispositivo"><input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} placeholder="Ej.: iPhone de Marta" style={campo} /></Campo>
          <Boton tipo="primario" onClick={registrar} deshabilitado={trabajando || !soporta}>Registrar este móvil</Boton>
        </div>
      </Tarjeta>
      <Tarjeta titulo="Mis dispositivos">
        {!d.dispositivos.length ? <Vacio>Aún no has registrado ninguno.</Vacio> : (
          <ul style={{ listStyle: "none", display: "grid", gap: 10 }}>
            {d.dispositivos.map((x) => (
              <li key={x.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", border: "1px solid #f0f0f3", borderRadius: 12, padding: 12 }}>
                <div><strong>{x.nombre}</strong><p style={{ fontSize: 12, color: "#6b7280" }}>{x.tipo === "asignado" ? "Móvil de empresa" : "Personal"}{x.ultimoUsoEn ? ` · último uso ${new Date(x.ultimoUsoEn).toLocaleDateString("es-ES")}` : ""}</p></div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <EtiquetaEstado estado={x.estado} />
                  {x.estado !== "revocado" && <Boton tipo="fantasma" onClick={() => baja(x.id)}>Dar de baja</Boton>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>
    </div>
  );
}
