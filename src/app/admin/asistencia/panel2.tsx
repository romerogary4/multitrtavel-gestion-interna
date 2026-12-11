"use client";

import { useState } from "react";
import { Armchair, CalendarOff, Check, ChevronLeft, ChevronRight, Coffee, HeartPulse, Monitor, Palmtree, Pencil, TriangleAlert, UserRoundX } from "lucide-react";
import {
  api, Aviso, Avatar, Boton, Campo, diaSemana, DIAS_SEM, ESTADO_DIA, ETIQUETA_AUSENCIA, Etiqueta, fechaCorta, horasDec, MESES, rojo, Tabla, Tarjeta, tintaSobre, useCarga, useMensaje, Vacio,
} from "../../asistencia/_ui";
import { AnioSel, Modal } from "../../asistencia/cliente";

type Msg = ReturnType<typeof useMensaje>;
type Aus = { id: string; userId: string; nombre: string; tipo: string; desde: string; hasta: string; dias: number; estado: string; motivo: string | null };
const ICONO_AUS: Record<string, typeof Palmtree> = { vacaciones: Palmtree, baja_medica: HeartPulse, permiso_retribuido: Armchair, falta_justificada: CalendarOff, falta_injustificada: UserRoundX };
type Turno = { id: string; nombre: string; color: string; inicio: string; fin: string; descansoMin: number; activo: boolean };

// ─── Turnos y cuadrante ───────────────────────────────────────────────────────
const aMin = (h: string) => { const [x, y] = h.split(":").map(Number); return x * 60 + y; };
const minTurno = (t: Turno) => Math.max(0, aMin(t.fin) - aMin(t.inicio) - t.descansoMin);
const sumarDias = (f: string, n: number) => { const d = new Date(`${f}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const lunesDe = (f: string) => sumarDias(f, -diaSemana(f));

export function Turnos({ msg }: { msg: Msg }) {
  const t = useCarga<{ turnos: Turno[] }>("/api/asistencia/admin/turnos");
  const personas = useCarga<{ personas: { id: string; nombre: string; perfil: { tipoJornada: string; ficha: boolean; horasSemanales: string | number } }[] }>("/api/asistencia/admin/perfiles");
  const [f, setF] = useState({ nombre: "", color: "#2456d6", inicio: "08:00", fin: "16:00", descansoMin: 30 });
  const hoy = new Date();
  const [p, setP] = useState({ anio: hoy.getFullYear(), mes: hoy.getMonth() + 1 });
  const dias = new Date(p.anio, p.mes, 0).getDate();
  const fechas = Array.from({ length: dias }, (_, i) => `${p.anio}-${String(p.mes).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`);
  // Se cargan también los días de las semanas que empiezan o acaban fuera del mes, para sumar bien las horas de cada semana.
  const desde = lunesDe(fechas[0]);
  const hasta = sumarDias(lunesDe(fechas[dias - 1]), 6);
  const cuad = useCarga<{ cuadrante: { userId: string; fecha: string; turnoId: string }[] }>(`/api/asistencia/admin/cuadrante?desde=${desde}&hasta=${hasta}`);
  const [pincel, setPincel] = useState<string | null>("");
  const [copiando, setCopiando] = useState(false);
  const [edit, setEdit] = useState<Turno | null>(null);
  const [marcar, setMarcar] = useState(false);
  const [verAus, setVerAus] = useState<Aus | null>(null);
  const ausCarga = useCarga<{ ausencias: Aus[] }>(`/api/asistencia/ausencias?anio=${p.anio}`);
  const ausencias = (ausCarga.datos?.ausencias ?? []).filter((a) => a.estado === "aprobada");
  const ausDe = (uid: string, d: string) => ausencias.find((a) => a.userId === uid && a.desde <= d && d <= a.hasta);

  const todos = t.datos?.turnos ?? [];
  const activos = todos.filter((x) => x.activo);
  const porId = new Map(todos.map((x) => [x.id, x]));
  const mapa = new Map((cuad.datos?.cuadrante ?? []).map((c) => [`${c.userId}|${c.fecha}`, c.turnoId]));
  const rotativos = (personas.datos?.personas ?? []).filter((x) => x.perfil.tipoJornada === "turnos" && x.perfil.ficha);
  const semanas: string[] = [];
  for (let l = desde; l <= hasta; l = sumarDias(l, 7)) semanas.push(l);

  async function crear() {
    try { await api("/api/asistencia/admin/turnos", { method: "POST", json: { ...f, descansoMin: Number(f.descansoMin) } }); setF({ ...f, nombre: "" }); t.recargar(); msg.ok("Turno creado"); } catch (e: any) { msg.error(e.message); }
  }
  async function pintar(userId: string, fecha: string) {
    const aus = ausDe(userId, fecha);
    if (aus) return setVerAus(aus);
    if (pincel === "") return msg.error("Elige primero un turno o «Quitar turno» arriba del cuadrante");
    const antes = mapa.get(`${userId}|${fecha}`);
    const nuevo = pincel === "quitar" ? null : pincel;
    if ((antes ?? null) === nuevo) return;
    try { await api("/api/asistencia/admin/cuadrante", { method: "PUT", json: { userId, fechas: [fecha], turnoId: nuevo } }); cuad.recargar(); } catch (e: any) { msg.error(e.message); }
  }
  // Copia los turnos de una semana a la siguiente (solo añade o cambia lo de la semana de destino; nunca toca fichajes).
  async function copiarSemana(lunes: string) {
    setCopiando(true);
    try {
      for (const u of rotativos) {
        const grupos = new Map<string | null, string[]>();
        for (let i = 0; i < 7; i++) {
          const origen = sumarDias(lunes, i), destino = sumarDias(lunes, i + 7);
          const tid = mapa.get(`${u.id}|${origen}`) ?? null;
          if ((mapa.get(`${u.id}|${destino}`) ?? null) === tid) continue;
          grupos.set(tid, [...(grupos.get(tid) ?? []), destino]);
        }
        for (const [tid, fs] of grupos) await api("/api/asistencia/admin/cuadrante", { method: "PUT", json: { userId: u.id, fechas: fs, turnoId: tid } });
      }
      msg.ok("Semana copiada a la siguiente"); cuad.recargar();
    } catch (e: any) { msg.error(e.message); } finally { setCopiando(false); }
  }
  const mover = (n: number) => { let m = p.mes + n, a = p.anio; if (m < 1) { m = 12; a--; } if (m > 12) { m = 1; a++; } setP({ anio: a, mes: m }); };

  // Horas por persona y semana, y aviso si en lunes–viernes se mezclan turnos distintos.
  const resumen = (uid: string, lunes: string) => {
    let min = 0; const usados = new Set<string>(); let alguno = false; let conAus = false;
    for (let i = 0; i < 7; i++) {
      if (ausDe(uid, sumarDias(lunes, i))) { conAus = true; continue; }
      const tid = mapa.get(`${uid}|${sumarDias(lunes, i)}`);
      const tu = tid ? porId.get(tid) : undefined;
      if (!tu) continue;
      alguno = true; min += minTurno(tu);
      if (i < 5) usados.add(tu.id);
    }
    return { min, mezcla: usados.size > 1, alguno: alguno || conAus, conAus };
  };

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <Tarjeta titulo="Turnos disponibles">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10, alignItems: "end", marginBottom: 16 }}>
          <Campo etiqueta="Nombre"><input value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="Mañana" maxLength={60} /></Campo>
          <Campo etiqueta="Entrada"><input type="time" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} /></Campo>
          <Campo etiqueta="Salida"><input type="time" value={f.fin} onChange={(e) => setF({ ...f, fin: e.target.value })} /></Campo>
          <Campo etiqueta="Descanso (min)"><input type="number" min={0} max={240} value={f.descansoMin} onChange={(e) => setF({ ...f, descansoMin: Number(e.target.value) })} /></Campo>
          <Campo etiqueta="Color"><input type="color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></Campo>
          <Boton tipo="primario" onClick={crear} deshabilitado={!f.nombre.trim()}>Crear turno</Boton>
        </div>
        {!t.datos?.turnos.length ? <Vacio>Aún no hay turnos.</Vacio> : (
          <Tabla cabecera={["Turno", "Horario", "Descanso", "Horas", ""]} filas={t.datos.turnos.map((x) => [
            <span key="n" style={{ display: "inline-flex", gap: 8, alignItems: "center", opacity: x.activo ? 1 : 0.5 }}><span aria-hidden style={{ width: 14, height: 14, borderRadius: 5, background: x.color }} /><strong>{x.nombre}</strong>{!x.activo && <Etiqueta>Desactivado</Etiqueta>}</span>,
            <span key="h" style={{ display: "inline-flex", gap: 7, alignItems: "center" }}><Monitor size={15} color="#2456d6" aria-hidden />{x.inicio} – {x.fin}</span>,
            <span key="d" style={{ display: "inline-flex", gap: 7, alignItems: "center" }}><Coffee size={15} color="#c47a0a" aria-hidden />{x.descansoMin ? `${x.descansoMin} min` : "Sin descanso"}</span>,
            horasDec(minTurno(x)),
            <span key="a" style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
              <Boton onClick={() => setEdit(x)}><Pencil size={14} />Editar</Boton>
              <Boton tipo="fantasma" onClick={async () => { try { await api("/api/asistencia/admin/turnos", { method: "PUT", json: { ...x, activo: !x.activo } }); t.recargar(); } catch (e: any) { msg.error(e.message); } }}>{x.activo ? "Desactivar" : "Activar"}</Boton>
            </span>,
          ])} />
        )}
      </Tarjeta>

      <Tarjeta titulo="Cuadrante" acciones={<span style={{ display: "flex", gap: 6, alignItems: "center" }}><Boton tipo="suave" onClick={() => mover(-1)} titulo="Mes anterior"><ChevronLeft size={16} /></Boton><strong style={{ minWidth: 140, textAlign: "center", textTransform: "capitalize" }}>{MESES[p.mes - 1]} {p.anio}</strong><Boton tipo="suave" onClick={() => mover(1)} titulo="Mes siguiente"><ChevronRight size={16} /></Boton></span>}>
        {!rotativos.length ? <Vacio>Ninguna persona tiene jornada «Turnos rotativos». Cámbiala en Equipo y jornadas.</Vacio> : (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
              <p style={{ fontSize: 13, color: "var(--as-ink2)" }}>1. Elige un turno. 2. Pulsa los días de cada persona para asignarlo.</p>
              <Boton onClick={() => setMarcar(true)}><HeartPulse size={15} />Marcar baja o días libres</Boton>
            </div>
            <div role="group" aria-label="Pincel" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
              {activos.map((x) => (
                <button key={x.id} onClick={() => setPincel(x.id)} aria-pressed={pincel === x.id} className="as-btn"
                  style={{ background: x.color, color: tintaSobre(x.color), border: `2.5px solid ${pincel === x.id ? "#12141a" : "transparent"}`, boxShadow: pincel === x.id ? "0 0 0 3px #12141a22" : "none" }}><Monitor size={15} aria-hidden />{x.nombre} · {x.inicio}–{x.fin}</button>
              ))}
              <button onClick={() => setPincel("quitar")} aria-pressed={pincel === "quitar"} className="as-btn as-btn-suave" style={{ borderColor: pincel === "quitar" ? "#12141a" : undefined }}><Armchair size={15} aria-hidden />Libre (descanso)</button>
            </div>
            <div className="as-scroll">
              <table style={{ borderCollapse: "separate", borderSpacing: 4, fontSize: 11 }}>
                <thead><tr><th style={{ textAlign: "left", paddingRight: 12 }} scope="col">Persona</th>{fechas.map((d) => <th key={d} scope="col" style={{ fontWeight: 600, color: diaSemana(d) >= 5 ? rojo : "var(--as-ink3)", minWidth: 38 }}>{DIAS_SEM[diaSemana(d)][0].toUpperCase()}<br />{d.slice(8)}</th>)}</tr></thead>
                <tbody>
                  {rotativos.map((u) => (
                    <tr key={u.id}>
                      <th scope="row" style={{ textAlign: "left", whiteSpace: "nowrap", paddingRight: 12, fontSize: 13 }}><span style={{ display: "flex", gap: 8, alignItems: "center" }}><Avatar nombre={u.nombre} tam={26} />{u.nombre}</span></th>
                      {fechas.map((d) => {
                        const tu = porId.get(mapa.get(`${u.id}|${d}`) ?? "");
                        const au = ausDe(u.id, d);
                        if (au) {
                          const e = ESTADO_DIA[au.tipo]; const I = ICONO_AUS[au.tipo] ?? Armchair;
                          return (
                            <td key={d}>
                              <button onClick={() => setVerAus(au)} className="as-cell" title={`${ETIQUETA_AUSENCIA[au.tipo]} (${fechaCorta(au.desde)} – ${fechaCorta(au.hasta)})`} aria-label={`${u.nombre} ${fechaCorta(d)}: ${ETIQUETA_AUSENCIA[au.tipo]}`}
                                style={{ width: 38, height: 38, borderRadius: 10, border: "none", background: e.fondo, color: e.tinta, display: "inline-flex", alignItems: "center", justifyContent: "center" }}><I size={18} aria-hidden /></button>
                            </td>
                          );
                        }
                        return (
                          <td key={d}>
                            <button onClick={() => pintar(u.id, d)} aria-label={`${u.nombre} ${fechaCorta(d)}: ${tu ? tu.nombre : "sin turno"}`} title={tu ? `${tu.nombre} ${tu.inicio}–${tu.fin}` : "Sin turno"}
                              className="as-cell" style={{ width: 38, height: 38, borderRadius: 10, border: tu ? "none" : "1.5px dashed #d3d6df", background: tu?.color ?? "#fff", color: tu ? tintaSobre(tu.color) : "#b4b8c4", fontWeight: 800, fontSize: 10, display: "inline-flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 1, lineHeight: 1 }}>
                              {tu ? <><Monitor size={14} aria-hidden /><span>{tu.nombre.replace(/^turno\s+/i, "").slice(0, 3).toUpperCase()}</span></> : <Armchair size={16} aria-hidden />}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {(() => {
              const sabados = fechas.filter((d) => diaSemana(d) === 5);
              const filas = sabados.map((d) => {
                const libres = rotativos.filter((u) => !mapa.get(`${u.id}|${d}`));
                const pintado = libres.length < rotativos.length;
                return { d, libres, pintado };
              }).filter((x) => x.pintado);
              if (!filas.length) return null;
              return (
                <div style={{ marginTop: 16, display: "grid", gap: 6 }}>
                  <p style={{ fontSize: 13, fontWeight: 700 }}>Quién libra cada sábado</p>
                  {filas.map(({ d, libres }) => {
                    const bien = libres.length === 1;
                    return (
                      <p key={d} style={{ fontSize: 13, display: "flex", gap: 8, alignItems: "center", color: bien ? "var(--as-ink2)" : "#8f5a06" }}>
                        {bien ? <Check size={15} color="#138a5b" aria-hidden /> : <TriangleAlert size={15} color="#c47a0a" aria-hidden />}
                        <span><strong>{fechaCorta(d).slice(0, 5)}</strong>: {libres.length === 0 ? "nadie libra" : libres.map((u) => u.nombre).join(", ") + (libres.length > 1 ? " libran" : " libra")}{bien ? "" : " (lo normal es que libre una persona)"}</span>
                      </p>
                    );
                  })}
                </div>
              );
            })()}
          </>
        )}
      </Tarjeta>

      {!!rotativos.length && (
        <Tarjeta titulo="Horas por semana" sub="Comparadas con las horas del contrato. Los avisos no bloquean nada: decides tú.">
          <div className="as-scroll">
            <table className="as-table">
              <thead><tr><th scope="col">Persona</th>{semanas.map((l) => (
                <th key={l} scope="col" style={{ textAlign: "center" }}>
                  {fechaCorta(l).slice(0, 5)}
                  <div><button className="as-link" style={{ fontSize: 11, fontWeight: 600 }} disabled={copiando} onClick={() => copiarSemana(l)} title="Copia los turnos de esta semana a la siguiente">Copiar a la siguiente</button></div>
                </th>))}</tr></thead>
              <tbody>
                {rotativos.map((u) => {
                  const contrato = Number(u.perfil.horasSemanales) * 60;
                  return (
                    <tr key={u.id}>
                      <th scope="row" style={{ textAlign: "left", fontWeight: 600 }}>{u.nombre} <span style={{ color: "var(--as-ink3)", fontWeight: 500 }}>({Number(u.perfil.horasSemanales)} h)</span></th>
                      {semanas.map((l) => {
                        const r = resumen(u.id, l);
                        if (!r.alguno) return <td key={l} style={{ textAlign: "center", color: "var(--as-ink3)" }}>—</td>;
                        const ok = r.conAus || Math.abs(r.min - contrato) <= 30;
                        return (
                          <td key={l} style={{ textAlign: "center" }}>
                            <span className="as-num" style={{ fontWeight: 700, color: ok ? "#138a5b" : "#c47a0a" }}>{horasDec(r.min)}</span>
                            {r.conAus && <div style={{ fontSize: 11, color: "var(--as-ink3)", marginTop: 2 }}>con ausencia</div>}
                            {r.mezcla && <div title="Esta semana mezcla turnos distintos de lunes a viernes" style={{ fontSize: 11, color: "#c47a0a", display: "flex", gap: 3, justifyContent: "center", alignItems: "center", marginTop: 2 }}><TriangleAlert size={12} aria-hidden />turnos mezclados</div>}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Tarjeta>
      )}
      {marcar && <FormAusencia personas={(personas.datos?.personas ?? []).filter((x) => x.perfil.ficha)} cerrar={() => setMarcar(false)} listo={() => { setMarcar(false); ausCarga.recargar(); msg.ok("Ausencia registrada: esos días no cuentan como horas debidas"); }} />}
      {verAus && <VerAusencia a={verAus} cerrar={() => setVerAus(null)} quitado={() => { setVerAus(null); ausCarga.recargar(); msg.ok("Ausencia quitada"); }} />}
      {edit && <FormTurno turno={edit} cerrar={() => setEdit(null)} guardado={() => { setEdit(null); t.recargar(); cuad.recargar(); msg.ok("Turno guardado"); }} />}
    </div>
  );
}

function FormAusencia({ personas, cerrar, listo }: { personas: { id: string; nombre: string }[]; cerrar: () => void; listo: () => void }) {
  const hoy = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({ userId: personas[0]?.id ?? "", tipo: "baja_medica", desde: hoy, hasta: hoy, motivo: "" });
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const dias = f.hasta >= f.desde ? Math.round((Date.parse(f.hasta) - Date.parse(f.desde)) / 86400000) + 1 : 0;
  async function guardar() {
    setError(null); setEnviando(true);
    try { await api("/api/asistencia/ausencias", { method: "POST", json: { userId: f.userId, tipo: f.tipo, desde: f.desde, hasta: f.hasta, motivo: f.motivo.trim() || undefined, aprobar: true } }); listo(); }
    catch (e: any) { setError(e.message); } finally { setEnviando(false); }
  }
  const opciones: [string, string][] = [["baja_medica", "Baja médica"], ["permiso_retribuido", "Día libre o permiso retribuido"], ["vacaciones", "Vacaciones"], ["falta_justificada", "Falta justificada"]];
  return (
    <Modal titulo="Marcar baja o días libres" cerrar={cerrar}>
      <div style={{ display: "grid", gap: 14, marginTop: 8 }}>
        <Campo etiqueta="Persona"><select value={f.userId} onChange={(e) => setF({ ...f, userId: e.target.value })}>{personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Campo>
        <Campo etiqueta="Qué es"><select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{opciones.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Campo etiqueta="Desde"><input type="date" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value, hasta: f.hasta < e.target.value ? e.target.value : f.hasta })} /></Campo>
          <Campo etiqueta="Hasta"><input type="date" value={f.hasta} min={f.desde} onChange={(e) => setF({ ...f, hasta: e.target.value })} /></Campo>
        </div>
        <Campo etiqueta="Nota (opcional)"><input value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} maxLength={500} /></Campo>
        {dias > 0 && <p style={{ fontSize: 13.5, color: "var(--as-ink2)" }}><strong>{dias}</strong> días naturales. Quedan aprobados al guardar, se ven en el calendario de la persona y <strong>no cuentan como horas debidas</strong>.</p>}
        {f.tipo === "vacaciones" && <Aviso>Las vacaciones sí descuentan de los días de vacaciones de la persona.</Aviso>}
        {error && <Aviso tipo="error">{error}</Aviso>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}><Boton onClick={cerrar}>Cancelar</Boton><Boton tipo="primario" onClick={guardar} deshabilitado={enviando || !f.userId || dias <= 0}>Guardar</Boton></div>
      </div>
    </Modal>
  );
}

function VerAusencia({ a, cerrar, quitado }: { a: Aus; cerrar: () => void; quitado: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const I = ICONO_AUS[a.tipo] ?? Armchair; const e = ESTADO_DIA[a.tipo];
  async function quitar() {
    try { await api(`/api/asistencia/ausencias/${a.id}`, { method: "PATCH", json: { accion: "cancelar" } }); quitado(); } catch (x: any) { setError(x.message); }
  }
  return (
    <Modal titulo={ETIQUETA_AUSENCIA[a.tipo]} cerrar={cerrar}>
      <div style={{ display: "flex", gap: 14, alignItems: "center", marginTop: 8 }}>
        <span aria-hidden style={{ width: 52, height: 52, borderRadius: 16, background: e.fondo, color: e.tinta, display: "inline-flex", alignItems: "center", justifyContent: "center" }}><I size={26} /></span>
        <div><strong>{a.nombre}</strong><p style={{ fontSize: 14, color: "var(--as-ink2)" }}>{fechaCorta(a.desde)} – {fechaCorta(a.hasta)} · {a.dias} días</p></div>
      </div>
      {a.motivo && <p style={{ marginTop: 12, fontSize: 14 }}>{a.motivo}</p>}
      <p style={{ marginTop: 12, fontSize: 13, color: "var(--as-ink2)" }}>Estos días no cuentan como horas debidas. Si te equivocaste, quítala y vuelve a marcarla.</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}><Boton onClick={cerrar}>Cerrar</Boton><Boton tipo="peligro" onClick={quitar}>Quitar ausencia</Boton></div>
    </Modal>
  );
}

function FormTurno({ turno, cerrar, guardado }: { turno: Turno; cerrar: () => void; guardado: () => void }) {
  const [f, setF] = useState({ nombre: turno.nombre, color: turno.color, inicio: turno.inicio, fin: turno.fin, descansoMin: turno.descansoMin });
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const horarioCambia = f.inicio !== turno.inicio || f.fin !== turno.fin || Number(f.descansoMin) !== turno.descansoMin;
  const min = Math.max(0, aMin(f.fin) - aMin(f.inicio) - Number(f.descansoMin));
  async function guardar() {
    setError(null); setGuardando(true);
    try { await api("/api/asistencia/admin/turnos", { method: "PUT", json: { id: turno.id, activo: turno.activo, ...f, nombre: f.nombre.trim(), descansoMin: Number(f.descansoMin) } }); guardado(); }
    catch (e: any) { setError(e.message); } finally { setGuardando(false); }
  }
  return (
    <Modal titulo={`Editar turno «${turno.nombre}»`} cerrar={cerrar}>
      <div style={{ display: "grid", gap: 14, marginTop: 8 }}>
        <Campo etiqueta="Nombre"><input value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} maxLength={60} /></Campo>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Campo etiqueta="Entrada"><input type="time" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} /></Campo>
          <Campo etiqueta="Salida"><input type="time" value={f.fin} onChange={(e) => setF({ ...f, fin: e.target.value })} /></Campo>
          <Campo etiqueta="Descanso (min)"><input type="number" min={0} max={240} value={f.descansoMin} onChange={(e) => setF({ ...f, descansoMin: Number(e.target.value) })} /></Campo>
          <Campo etiqueta="Color"><input type="color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></Campo>
        </div>
        <p style={{ fontSize: 13.5, color: "var(--as-ink2)" }}>Jornada del turno: <strong>{horasDec(min)}</strong></p>
        {horarioCambia && (
          <Aviso tipo="aviso">Cambiar el horario afecta a <strong>todos los días ya pintados con este turno</strong>, también los pasados: las horas previstas se recalculan. Los fichajes ya registrados no se modifican. Si solo quieres un horario nuevo a partir de hoy, crea otro turno y píntalo desde hoy.</Aviso>
        )}
        {error && <Aviso tipo="error">{error}</Aviso>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Boton onClick={cerrar}>Cancelar</Boton>
          <Boton tipo="primario" onClick={guardar} deshabilitado={guardando || !f.nombre.trim()}>Guardar cambios</Boton>
        </div>
      </div>
    </Modal>
  );
}

// ─── Pausas y festivos ────────────────────────────────────────────────────────
export function PausasFestivos({ msg }: { msg: Msg }) {
  const pa = useCarga<{ pausas: { id: string; nombre: string; retribuida: boolean; activo: boolean }[] }>("/api/asistencia/admin/pausas");
  const [np, setNp] = useState({ nombre: "", retribuida: false });
  const [anio, setAnio] = useState(new Date().getFullYear());
  const fe = useCarga<{ festivos: { id: string; fecha: string; nombre: string; ambito: string; activo: boolean }[] }>(`/api/asistencia/admin/festivos?anio=${anio}`);
  const [nf, setNf] = useState({ fecha: "", nombre: "", ambito: "autonomico" });

  async function hacer(fn: () => Promise<unknown>, ok: string, despues: () => void) { try { await fn(); msg.ok(ok); despues(); } catch (e: any) { msg.error(e.message); } }
  const AMB: Record<string, string> = { nacional: "Nacional", autonomico: "Comunidad de Madrid", local: "Local" };

  return (
    <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))" }}>
      <Tarjeta titulo="Tipos de pausa">
        <p style={{ fontSize: 13, color: "var(--as-ink2)", marginBottom: 12 }}>Las pausas retribuidas cuentan como trabajo; las no retribuidas se descuentan. Una vez creada, una pausa no puede cambiar de tipo (alteraría las horas ya calculadas): crea otra y desactiva la antigua.</p>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto auto", gap: 10, alignItems: "end", marginBottom: 14 }}>
          <Campo etiqueta="Nombre"><input value={np.nombre} onChange={(e) => setNp({ ...np, nombre: e.target.value })} placeholder="Café, comida…" maxLength={60} /></Campo>
          <label style={{ fontSize: 13, display: "flex", gap: 6, paddingBottom: 10 }}><input type="checkbox" checked={np.retribuida} onChange={(e) => setNp({ ...np, retribuida: e.target.checked })} />Retribuida</label>
          <Boton tipo="primario" deshabilitado={!np.nombre.trim()} onClick={() => hacer(() => api("/api/asistencia/admin/pausas", { method: "POST", json: np }), "Pausa creada", () => { setNp({ nombre: "", retribuida: false }); pa.recargar(); })}>Añadir</Boton>
        </div>
        {!pa.datos?.pausas.length ? <Vacio>Aún no hay tipos de pausa. Sin ellos no se puede fichar una pausa.</Vacio> : (
          <Tabla cabecera={["Pausa", "Tipo", ""]} filas={pa.datos.pausas.map((x) => [
            <span key="n" style={{ opacity: x.activo ? 1 : 0.5 }}><strong>{x.nombre}</strong></span>,
            x.retribuida ? <Etiqueta key="t" color="#166534" fondo="#dcfce7">Retribuida</Etiqueta> : <Etiqueta key="t">No retribuida</Etiqueta>,
            <Boton key="a" tipo="fantasma" onClick={() => hacer(() => api("/api/asistencia/admin/pausas", { method: "PUT", json: { id: x.id, nombre: x.nombre, activo: !x.activo } }), x.activo ? "Pausa desactivada" : "Pausa activada", pa.recargar)}>{x.activo ? "Desactivar" : "Activar"}</Boton>,
          ])} />
        )}
      </Tarjeta>

      <Tarjeta titulo="Festivos" acciones={<AnioSel anio={anio} setAnio={setAnio} />}>
        <Aviso tipo="aviso">Los festivos autonómicos y locales de Madrid cambian cada año: añádelos desde el calendario laboral oficial publicado en el BOCM. Se pueden precargar los nacionales de fecha fija y revisarlos.</Aviso>
        <div style={{ margin: "12px 0" }}><Boton onClick={() => hacer(() => api(`/api/asistencia/admin/festivos?accion=precargar&anio=${anio}`, { method: "POST", json: {} }), "Festivos nacionales precargados", fe.recargar)}>Precargar nacionales de {anio}</Boton></div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr 1fr auto", gap: 8, alignItems: "end", marginBottom: 14 }}>
          <Campo etiqueta="Fecha"><input type="date" value={nf.fecha} min={`${anio}-01-01`} max={`${anio}-12-31`} onChange={(e) => setNf({ ...nf, fecha: e.target.value })} /></Campo>
          <Campo etiqueta="Nombre"><input value={nf.nombre} onChange={(e) => setNf({ ...nf, nombre: e.target.value })} maxLength={80} /></Campo>
          <Campo etiqueta="Ámbito"><select value={nf.ambito} onChange={(e) => setNf({ ...nf, ambito: e.target.value })}>{Object.entries(AMB).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
          <Boton tipo="primario" deshabilitado={!nf.fecha || !nf.nombre.trim()} onClick={() => hacer(() => api("/api/asistencia/admin/festivos", { method: "POST", json: nf }), "Festivo añadido", () => { setNf({ ...nf, fecha: "", nombre: "" }); fe.recargar(); })}>Añadir</Boton>
        </div>
        {!fe.datos?.festivos.length ? <Vacio>No hay festivos cargados en {anio}.</Vacio> : (
          <Tabla cabecera={["Fecha", "Festivo", "Ámbito", ""]} filas={fe.datos.festivos.map((x) => [
            <span key="f" style={{ opacity: x.activo ? 1 : 0.5 }}>{DIAS_SEM[diaSemana(x.fecha)]} {fechaCorta(x.fecha).slice(0, 5)}</span>, x.nombre, AMB[x.ambito],
            <span key="a" style={{ display: "flex", gap: 4 }}>
              <Boton tipo="fantasma" onClick={() => hacer(() => api("/api/asistencia/admin/festivos", { method: "PUT", json: { id: x.id, nombre: x.nombre, activo: !x.activo } }), "Festivo actualizado", fe.recargar)}>{x.activo ? "Desactivar" : "Activar"}</Boton>
              <Boton tipo="fantasma" onClick={() => hacer(() => api(`/api/asistencia/admin/festivos?id=${x.id}`, { method: "DELETE" }), "Festivo eliminado", fe.recargar)}>Quitar</Boton>
            </span>,
          ])} />
        )}
      </Tarjeta>
    </div>
  );
}

// ─── Tablets ──────────────────────────────────────────────────────────────────
export function Tablets({ msg }: { msg: Msg }) {
  const k = useCarga<{ kioskos: { id: string; nombre: string; emparejadoEn: string | null; revocadoEn: string | null; ultimoLatidoEn: string | null; codigoExpiraEn: string | null }[] }>("/api/asistencia/admin/kioskos");
  const [nombre, setNombre] = useState("Tablet de la oficina");
  const [codigo, setCodigo] = useState<{ codigo: string; expiraEn: string } | null>(null);

  async function crear() {
    try { const r = await api<{ codigo: string; expiraEn: string }>("/api/asistencia/admin/kioskos", { method: "POST", json: { nombre } }); setCodigo(r); k.recargar(); } catch (e: any) { msg.error(e.message); }
  }
  const estado = (x: NonNullable<typeof k.datos>["kioskos"][number]) => {
    if (x.revocadoEn) return <Etiqueta color="#991b1b" fondo="#fee2e2">Revocada</Etiqueta>;
    if (!x.emparejadoEn) return <Etiqueta color="#92400e" fondo="#fef3c7">Esperando emparejar</Etiqueta>;
    const vivo = x.ultimoLatidoEn && Date.now() - new Date(x.ultimoLatidoEn).getTime() < 90_000;
    return vivo ? <Etiqueta color="#166534" fondo="#dcfce7">Conectada</Etiqueta> : <Etiqueta>Sin conexión</Etiqueta>;
  };
  return (
    <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))" }}>
      <Tarjeta titulo="Emparejar una tablet">
        <ol style={{ paddingLeft: 18, fontSize: 14, lineHeight: 1.7, color: "var(--as-ink2)", marginBottom: 14 }}>
          <li>Pulsa «Generar código».</li>
          <li>En la tablet, abre <strong>/kiosko</strong> en el navegador y escribe el código.</li>
          <li>Deja la tablet fija en la oficina con la pantalla encendida.</li>
        </ol>
        <div style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 180 }}><Campo etiqueta="Nombre"><input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} /></Campo></div>
          <Boton tipo="primario" onClick={crear} deshabilitado={!nombre.trim()}>Generar código</Boton>
        </div>
        {codigo && (
          <div role="status" style={{ marginTop: 16, textAlign: "center", border: "2px dashed #e0e0e8", borderRadius: 16, padding: 18 }}>
            <p style={{ fontSize: 40, fontWeight: 800, letterSpacing: 6, fontFamily: "ui-monospace, monospace" }}>{codigo.codigo}</p>
            <p style={{ fontSize: 12, color: "var(--as-ink3)", marginTop: 4 }}>Válido hasta las {new Date(codigo.expiraEn).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}. Se puede usar una sola vez.</p>
          </div>
        )}
      </Tarjeta>
      <Tarjeta titulo="Tablets">
        {!k.datos?.kioskos.length ? <Vacio>Todavía no hay ninguna tablet.</Vacio> : (
          <Tabla cabecera={["Tablet", "Estado", ""]} filas={k.datos.kioskos.map((x) => [
            <strong key="n">{x.nombre}</strong>, estado(x),
            !x.revocadoEn ? <Boton key="r" tipo="peligro" onClick={async () => { try { await api(`/api/asistencia/admin/kioskos?id=${x.id}`, { method: "DELETE" }); msg.ok("Tablet revocada: ya no genera QR"); k.recargar(); } catch (e: any) { msg.error(e.message); } }}>Revocar</Boton> : "",
          ])} />
        )}
      </Tarjeta>
    </div>
  );
}
