"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, X as Equis } from "lucide-react";
import {
  api, Aviso, Avatar, Boton, Contenedor, Kpi, tintaSobre, Campo, campo, DIAS_SEM, ETIQUETA_AUSENCIA, ETIQUETA_EVENTO, Etiqueta, fechaCorta, Pestanas,
  rojo, Tabla, Tarjeta, Titulo, useCarga, useMensaje, Vacio,
} from "../../asistencia/_ui";
import { Modal } from "../../asistencia/cliente";
import { Turnos, PausasFestivos, Tablets } from "./panel2";
import { enHorario } from "@/lib/horario";

type Tab = "ahora" | "pendientes" | "equipo" | "turnos" | "calendario" | "tablets" | "auditoria";

export function Panel() {
  const [tab, setTab] = useState<Tab>("ahora");
  const msg = useMensaje();
  const rep = useCarga<{ pendientes: { ausencias: number; correcciones: number; dispositivos: number } }>("/api/asistencia/reportes");
  const p = rep.datos?.pendientes;
  const total = p ? p.ausencias + p.correcciones + p.dispositivos : 0;
  return (
    <Contenedor>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <Titulo sub="Solicitudes por resolver, jornadas de cada persona, turnos, festivos, tablets y registro de auditoría.">Control de asistencia</Titulo>
        <Link href="/admin/asistencia/reportes" className="as-btn as-btn-primario">Ver reportes mensuales</Link>
      </div>
      {msg.aviso}
      <Pestanas valor={tab} onCambio={setTab} opciones={[
        { id: "ahora", texto: "Ahora mismo" }, { id: "pendientes", texto: "Por resolver", badge: total || undefined }, { id: "equipo", texto: "Equipo y jornadas" },
        { id: "turnos", texto: "Turnos y cuadrante" }, { id: "calendario", texto: "Pausas y festivos" },
        { id: "tablets", texto: "Tablets" }, { id: "auditoria", texto: "Auditoría" },
      ]} />
      {tab === "ahora" && <Ahora />}
      {tab === "pendientes" && <Pendientes msg={msg} alCambiar={rep.recargar} />}
      {tab === "equipo" && <Equipo msg={msg} />}
      {tab === "turnos" && <Turnos msg={msg} />}
      {tab === "calendario" && <PausasFestivos msg={msg} />}
      {tab === "tablets" && <Tablets msg={msg} />}
      {tab === "auditoria" && <Auditoria />}
    </Contenedor>
  );
}

// ─── Ahora mismo ──────────────────────────────────────────────────────────────
type Ahora = { hoy: string; ahora: string; personas: { id: string; nombre: string; estado: "fuera" | "trabajando" | "en_pausa"; desde: string | null; ultimaSalida: string | null; turno: { nombre: string; color: string; inicio: string; fin: string } | null; ausencia: string | null; tarde: boolean }[] };

function Ahora() {
  const a = useCarga<Ahora>("/api/asistencia/admin/ahora");
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden && enHorario()) a.recargar(); }, 30_000);
    return () => clearInterval(id);
  }, [a.recargar]);
  if (a.error) return <Aviso tipo="error">{a.error}</Aviso>;
  if (!a.datos) return <Vacio>Cargando…</Vacio>;
  const ps = a.datos.personas;
  const cuenta = (f: (p: Ahora["personas"][number]) => boolean) => ps.filter(f).length;
  const grupos = [
    { t: "Trabajando", n: cuenta((p) => p.estado === "trabajando"), c: "#138a5b" },
    { t: "En pausa", n: cuenta((p) => p.estado === "en_pausa"), c: "#c47a0a" },
    { t: "Sin fichar a su hora", n: cuenta((p) => p.tarde), c: rojo },
    { t: "Ausentes hoy", n: cuenta((p) => !!p.ausencia), c: "#2456d6" },
  ];
  const estadoTxt = (p: Ahora["personas"][number]) =>
    p.ausencia ? { t: ETIQUETA_AUSENCIA[p.ausencia] ?? "Ausente", c: "#2456d6" }
    : p.estado === "trabajando" ? { t: `Trabajando desde las ${p.desde}`, c: "#138a5b" }
    : p.estado === "en_pausa" ? { t: `En pausa desde las ${p.desde}`, c: "#c47a0a" }
    : p.tarde ? { t: "Aún no ha fichado la entrada", c: rojo }
    : p.ultimaSalida ? { t: `Salió a las ${p.ultimaSalida}`, c: "var(--as-ink3)" }
    : { t: p.turno ? "Todavía no es su hora" : "Sin turno hoy", c: "var(--as-ink3)" };
  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
        {grupos.map((g) => <Kpi key={g.t} titulo={g.t} valor={String(g.n)} color={g.n ? g.c : undefined} />)}
      </div>
      {!ps.length ? <Tarjeta><Vacio>No hay personas con control de jornada activado.</Vacio></Tarjeta> : (
        <Tarjeta titulo="Equipo ahora" sub={`Hoy ${fechaCorta(a.datos.hoy)} · actualizado a las ${a.datos.ahora}. Se refresca solo.`}>
          <ul className="as-lista" style={{ listStyle: "none" }}>
            {ps.map((p) => {
              const e = estadoTxt(p);
              return (
                <li key={p.id} style={{ flexWrap: "wrap" }}>
                  <Avatar nombre={p.nombre} tam={40} />
                  <span style={{ flex: 1, minWidth: 180 }}>
                    <strong>{p.nombre}</strong>
                    <span style={{ display: "flex", gap: 7, alignItems: "center", fontSize: 13, color: e.c, fontWeight: 600, marginTop: 2 }}>
                      <span aria-hidden className={p.estado === "trabajando" && !p.ausencia ? "as-pulso" : ""} style={{ width: 9, height: 9, borderRadius: 99, background: e.c }} />{e.t}
                    </span>
                  </span>
                  {p.turno && <Etiqueta color={tintaSobre(p.turno.color)} fondo={p.turno.color}>{p.turno.nombre} · {p.turno.inicio}–{p.turno.fin}</Etiqueta>}
                </li>
              );
            })}
          </ul>
        </Tarjeta>
      )}
    </div>
  );
}

// ─── Por resolver ─────────────────────────────────────────────────────────────
type Aus = { id: string; nombre: string; tipo: string; desde: string; hasta: string; dias: number; estado: string; motivo: string | null; tieneJustificante: boolean; coincidencias: { nombre: string; desde: string; hasta: string; diasEnComun: number; tienePrioridad: boolean; estado: string }[]; solicitadaEn: string };

function Pendientes({ msg, alCambiar }: { msg: ReturnType<typeof useMensaje>; alCambiar: () => void }) {
  const anio = new Date().getFullYear();
  const a1 = useCarga<{ ausencias: Aus[] }>(`/api/asistencia/ausencias?anio=${anio}`);
  const a2 = useCarga<{ ausencias: Aus[] }>(`/api/asistencia/ausencias?anio=${anio + 1}`);
  const cor = useCarga<{ correcciones: { id: string; nombre: string; fecha: string; estado: string; motivo: string; eventos: { tipo: string; hora: string }[] }[] }>("/api/asistencia/correcciones");
  const dis = useCarga<{ dispositivos: { id: string; persona: string; nombre: string; tipo: string; estado: string; creadoEn: string }[] }>("/api/asistencia/admin/dispositivos");
  const [coment, setComent] = useState<Record<string, string>>({});

  const pendAus = [...(a1.datos?.ausencias ?? []), ...(a2.datos?.ausencias ?? [])].filter((a, i, arr) => a.estado === "pendiente" && arr.findIndex((x) => x.id === a.id) === i);
  const pendCor = (cor.datos?.correcciones ?? []).filter((c) => c.estado === "pendiente");
  const pendDis = (dis.datos?.dispositivos ?? []).filter((d) => d.estado === "pendiente");
  const refrescar = () => { a1.recargar(); a2.recargar(); cor.recargar(); dis.recargar(); alCambiar(); };

  async function llamar(url: string, metodo: string, json: unknown, ok: string) {
    try { await api(url, { method: metodo, json }); msg.ok(ok); refrescar(); } catch (e: any) { msg.error(e.message); }
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {!pendAus.length && !pendCor.length && !pendDis.length && <Tarjeta><Vacio ilustracion="ok">No hay nada pendiente. Todo al día.</Vacio></Tarjeta>}

      {pendAus.length > 0 && (
        <Tarjeta titulo={`Ausencias y vacaciones (${pendAus.length})`}>
          <ul style={{ listStyle: "none", display: "grid", gap: 12 }}>
            {pendAus.map((a) => (
              <li key={a.id} className="as-item">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ display: "flex", gap: 10, alignItems: "center" }}><Avatar nombre={a.nombre} tam={34} /><strong>{a.nombre} · {ETIQUETA_AUSENCIA[a.tipo]}</strong></span>
                  <span style={{ fontSize: 13, color: "var(--as-ink2)" }}>{fechaCorta(a.desde)} – {fechaCorta(a.hasta)} · {a.dias} días</span>
                </div>
                {a.motivo && <p style={{ fontSize: 13, color: "var(--as-ink2)", marginTop: 4 }}>{a.motivo}</p>}
                {a.coincidencias.length > 0 && (
                  <div style={{ marginTop: 10 }}>
                    <Aviso tipo="aviso">
                      <strong>Coincide con otras vacaciones</strong> (solo aviso; decides tú):
                      <ul style={{ paddingLeft: 18, marginTop: 4 }}>{a.coincidencias.map((c, i) => <li key={i}>{c.nombre}: {fechaCorta(c.desde)} – {fechaCorta(c.hasta)}, {c.diasEnComun} días en común · {c.tienePrioridad ? "lo pidió antes" : "lo pidió después"} · {c.estado === "aprobada" ? "ya aprobadas" : "pendientes"}</li>)}</ul>
                    </Aviso>
                  </div>
                )}
                <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap", alignItems: "center" }}>
                  <input placeholder="Comentario (opcional)" value={coment[a.id] ?? ""} onChange={(e) => setComent({ ...coment, [a.id]: e.target.value })} style={{ ...campo, flex: 1, minWidth: 180, width: "auto" }} />
                  {a.tieneJustificante && <a href={`/api/asistencia/ausencias/${a.id}/justificante`} style={{ fontSize: 13, fontWeight: 600 }}>Ver justificante</a>}
                  <Boton tipo="peligro" onClick={() => llamar(`/api/asistencia/ausencias/${a.id}`, "PATCH", { accion: "rechazar", comentario: coment[a.id] }, "Solicitud rechazada")}><Equis size={15} />Rechazar</Boton>
                  <Boton tipo="primario" onClick={() => llamar(`/api/asistencia/ausencias/${a.id}`, "PATCH", { accion: "aprobar", comentario: coment[a.id] }, "Solicitud aprobada")}><Check size={15} />Aprobar</Boton>
                </div>
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}

      {pendCor.length > 0 && (
        <Tarjeta titulo={`Correcciones de fichajes (${pendCor.length})`}>
          <ul style={{ listStyle: "none", display: "grid", gap: 12 }}>
            {pendCor.map((c) => (
              <li key={c.id} className="as-item">
                <span style={{ display: "flex", gap: 10, alignItems: "center" }}><Avatar nombre={c.nombre} tam={34} /><strong>{c.nombre} · {fechaCorta(c.fecha)}</strong></span>
                <p style={{ fontSize: 13, marginTop: 4 }}>Añadir: {c.eventos.map((e) => `${ETIQUETA_EVENTO[e.tipo].toLowerCase()} ${e.hora}`).join(", ")}</p>
                <p style={{ fontSize: 13, color: "var(--as-ink2)" }}>Motivo: {c.motivo}</p>
                <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                  <input placeholder="Comentario (opcional)" value={coment[c.id] ?? ""} onChange={(e) => setComent({ ...coment, [c.id]: e.target.value })} style={{ ...campo, flex: 1, minWidth: 180, width: "auto" }} />
                  <Boton tipo="peligro" onClick={() => llamar(`/api/asistencia/correcciones/${c.id}`, "PATCH", { accion: "rechazar", comentario: coment[c.id] }, "Corrección rechazada")}><Equis size={15} />Rechazar</Boton>
                  <Boton tipo="primario" onClick={() => llamar(`/api/asistencia/correcciones/${c.id}`, "PATCH", { accion: "aprobar", comentario: coment[c.id] }, "Corrección aprobada y añadida al registro")}><Check size={15} />Aprobar</Boton>
                </div>
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}

      {pendDis.length > 0 && (
        <Tarjeta titulo={`Dispositivos por aprobar (${pendDis.length})`}>
          <Tabla cabecera={["Persona", "Dispositivo", "Registrado", ""]} filas={pendDis.map((d) => [
            <strong key="p">{d.persona}</strong>, d.nombre, new Date(d.creadoEn).toLocaleString("es-ES", { timeZone: "Europe/Madrid" }),
            <span key="a" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <Boton tipo="primario" onClick={() => llamar("/api/asistencia/admin/dispositivos", "PATCH", { id: d.id, accion: "aprobar", tipo: "personal" }, "Dispositivo aprobado")}><Check size={15} />Aprobar</Boton>
              <Boton onClick={() => llamar("/api/asistencia/admin/dispositivos", "PATCH", { id: d.id, accion: "aprobar", tipo: "asignado" }, "Aprobado como móvil de empresa")}>Aprobar como móvil de empresa</Boton>
              <Boton tipo="peligro" onClick={() => llamar("/api/asistencia/admin/dispositivos", "PATCH", { id: d.id, accion: "revocar" }, "Dispositivo rechazado")}><Equis size={15} />Rechazar</Boton>
            </span>,
          ])} />
        </Tarjeta>
      )}

      <TodosDispositivos lista={dis.datos?.dispositivos ?? []} accion={llamar} />
    </div>
  );
}

function TodosDispositivos({ lista, accion }: { lista: { id: string; persona: string; nombre: string; tipo: string; estado: string }[]; accion: (u: string, m: string, j: unknown, ok: string) => void }) {
  const activos = lista.filter((d) => d.estado === "aprobado");
  if (!activos.length) return null;
  return (
    <Tarjeta titulo="Dispositivos autorizados">
      <Tabla cabecera={["Persona", "Dispositivo", "Tipo", ""]} filas={activos.map((d) => [
        <strong key="p">{d.persona}</strong>, d.nombre, d.tipo === "asignado" ? <Etiqueta key="t">Móvil de empresa</Etiqueta> : <Etiqueta key="t">Personal</Etiqueta>,
        <Boton key="r" tipo="peligro" onClick={() => accion("/api/asistencia/admin/dispositivos", "PATCH", { id: d.id, accion: "revocar" }, "Dispositivo revocado")}>Revocar</Boton>,
      ])} />
    </Tarjeta>
  );
}

// ─── Equipo y jornadas ────────────────────────────────────────────────────────
type Persona = { id: string; nombre: string; email: string; rol: string; configurado: boolean; perfil: { tipoJornada: string; horasSemanales: string | number; diasVacacionesAnuales: number; fechaAlta: string | null; ficha: boolean; horarioSemanal: Record<string, { inicio: string; fin: string; descansoMin: number }> | null } };

function Equipo({ msg }: { msg: ReturnType<typeof useMensaje> }) {
  const eq = useCarga<{ personas: Persona[] }>("/api/asistencia/admin/perfiles");
  const [edit, setEdit] = useState<Persona | null>(null);
  const TJ: Record<string, string> = { fija: "Horario fijo", turnos: "Turnos rotativos", flexible: "Flexible" };
  return (
    <Tarjeta titulo="Personas y tipo de jornada">
      {!eq.datos ? <Vacio>Cargando…</Vacio> : (
        <Tabla cabecera={["Persona", "Jornada", "Horas/semana", "Vacaciones/año", "Alta", "Ficha", ""]} filas={eq.datos.personas.map((p) => [
          <span key="n"><strong>{p.nombre}</strong><br /><span style={{ fontSize: 12, color: "var(--as-ink3)" }}>{p.email}</span></span>,
          <span key="j">{TJ[p.perfil.tipoJornada]}{!p.configurado && <Etiqueta color="#92400e" fondo="#fef3c7"> Sin configurar</Etiqueta>}</span>,
          Number(p.perfil.horasSemanales), p.perfil.diasVacacionesAnuales, p.perfil.fechaAlta ? fechaCorta(p.perfil.fechaAlta) : "—",
          p.perfil.ficha ? "Sí" : "No", <Boton key="e" onClick={() => setEdit(p)}>Editar</Boton>,
        ])} />
      )}
      {edit && <FormPerfil p={edit} cerrar={() => setEdit(null)} listo={() => { setEdit(null); eq.recargar(); msg.ok("Perfil guardado"); }} />}
    </Tarjeta>
  );
}

function FormPerfil({ p, cerrar, listo }: { p: Persona; cerrar: () => void; listo: () => void }) {
  const [tj, setTj] = useState(p.perfil.tipoJornada);
  const [horas, setHoras] = useState(String(Number(p.perfil.horasSemanales)));
  const [vac, setVac] = useState(String(p.perfil.diasVacacionesAnuales));
  const [alta, setAlta] = useState(p.perfil.fechaAlta ?? "");
  const [ficha, setFicha] = useState(p.perfil.ficha);
  const [h, setH] = useState<Record<string, { inicio: string; fin: string; descansoMin: number } | null>>(() => {
    const base: Record<string, { inicio: string; fin: string; descansoMin: number } | null> = {};
    for (let i = 1; i <= 7; i++) base[String(i)] = p.perfil.horarioSemanal?.[String(i)] ?? (i <= 5 && !p.perfil.horarioSemanal ? { inicio: "09:00", fin: "18:00", descansoMin: 60 } : null);
    return base;
  });
  const [error, setError] = useState<string | null>(null);
  async function guardar() {
    setError(null);
    try {
      const horario = tj === "fija" ? Object.fromEntries(Object.entries(h).filter(([, v]) => v)) : null;
      await api("/api/asistencia/admin/perfiles", { method: "PUT", json: { userId: p.id, tipoJornada: tj, horasSemanales: Number(horas), diasVacacionesAnuales: Number(vac), fechaAlta: alta || null, ficha, horarioSemanal: horario } });
      listo();
    } catch (e: any) { setError(e.message); }
  }
  return (
    <Modal titulo={p.nombre} cerrar={cerrar}>
      <div style={{ display: "grid", gap: 12, marginTop: 10 }}>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}><input type="checkbox" checked={ficha} onChange={(e) => setFicha(e.target.checked)} /> Esta persona ficha su jornada</label>
        <Campo etiqueta="Tipo de jornada">
          <select value={tj} onChange={(e) => setTj(e.target.value)} style={campo}>
            <option value="fija">Horario fijo (distinto cada día si hace falta)</option><option value="turnos">Turnos rotativos (se asignan en el cuadrante)</option><option value="flexible">Flexible (solo cuentan las horas semanales)</option>
          </select>
        </Campo>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          <Campo etiqueta="Horas por semana"><input type="number" min={0} max={60} step={0.5} value={horas} onChange={(e) => setHoras(e.target.value)} style={campo} /></Campo>
          <Campo etiqueta="Vacaciones al año (días)"><input type="number" min={0} max={60} value={vac} onChange={(e) => setVac(e.target.value)} style={campo} /></Campo>
          <Campo etiqueta="Fecha de alta"><input type="date" value={alta} onChange={(e) => setAlta(e.target.value)} style={campo} /></Campo>
        </div>
        {tj === "fija" && (
          <div>
            <p style={{ fontSize: 12, fontWeight: 600, color: "var(--as-ink2)", marginBottom: 6 }}>Horario semanal (deja un día sin marcar si no trabaja)</p>
            {[1, 2, 3, 4, 5, 6, 7].map((i) => {
              const v = h[String(i)];
              return (
                <div key={i} style={{ display: "grid", gridTemplateColumns: "56px 1fr 1fr 90px", gap: 8, alignItems: "center", marginBottom: 6 }}>
                  <label style={{ fontSize: 13, display: "flex", gap: 6 }}><input type="checkbox" checked={!!v} onChange={(e) => setH({ ...h, [i]: e.target.checked ? { inicio: "09:00", fin: "18:00", descansoMin: 60 } : null })} />{DIAS_SEM[i - 1]}</label>
                  {v ? <>
                    <input type="time" value={v.inicio} onChange={(e) => setH({ ...h, [i]: { ...v, inicio: e.target.value } })} style={campo} aria-label="Entrada" />
                    <input type="time" value={v.fin} onChange={(e) => setH({ ...h, [i]: { ...v, fin: e.target.value } })} style={campo} aria-label="Salida" />
                    <input type="number" min={0} max={240} value={v.descansoMin} onChange={(e) => setH({ ...h, [i]: { ...v, descansoMin: Number(e.target.value) } })} style={campo} aria-label="Minutos de descanso" title="Minutos de descanso no retribuido" />
                  </> : <span style={{ gridColumn: "2 / -1", fontSize: 12, color: "var(--as-ink3)" }}>No trabaja</span>}
                </div>
              );
            })}
            <p style={{ fontSize: 12, color: "var(--as-ink3)" }}>La última columna son los minutos de descanso que se descuentan de la jornada prevista.</p>
          </div>
        )}
        {error && <Aviso tipo="error">{error}</Aviso>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}><Boton onClick={cerrar}>Cancelar</Boton><Boton tipo="primario" onClick={guardar}>Guardar</Boton></div>
      </div>
    </Modal>
  );
}

// ─── Auditoría y verificación ─────────────────────────────────────────────────
function Auditoria() {
  const au = useCarga<{ registros: { id: string; actor: string | null; accion: string; recursoTipo: string; recursoId: string | null; detalle: any; ip: string | null; creadoEn: string }[] }>("/api/asistencia/admin/auditoria?limite=200");
  const [ver, setVer] = useState<{ ok: boolean; total: number; errores: { userId: string; seq: number; problema: string }[] } | null>(null);
  const [cargando, setCargando] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setVer(null); }, []);
  async function verificar() {
    setCargando(true); setErr(null);
    try { setVer(await api("/api/asistencia/admin/cadena")); } catch (e: any) { setErr(e.message); } finally { setCargando(false); }
  }
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <Tarjeta titulo="Integridad del registro de jornada" acciones={<Boton tipo="primario" onClick={verificar} deshabilitado={cargando}>Comprobar ahora</Boton>}>
        <p style={{ fontSize: 14, color: "var(--as-ink2)", lineHeight: 1.5 }}>Cada fichaje queda encadenado con el anterior mediante una huella digital. Si alguien alterase una fila directamente en la base de datos, esta comprobación lo detecta. Útil antes de entregar el registro en una inspección.</p>
        {err && <div style={{ marginTop: 12 }}><Aviso tipo="error">{err}</Aviso></div>}
        {ver && <div style={{ marginTop: 12 }}>{ver.ok ? <Aviso tipo="ok">Registro íntegro: {ver.total} fichajes comprobados, sin alteraciones.</Aviso> : <Aviso tipo="error">Se han encontrado {ver.errores.length} incidencias en {ver.total} fichajes: {ver.errores.slice(0, 5).map((e) => `#${e.seq} ${e.problema}`).join("; ")}</Aviso>}</div>}
      </Tarjeta>
      <Tarjeta titulo="Últimas acciones registradas">
        {!au.datos ? <Vacio>Cargando…</Vacio> : (
          <Tabla cabecera={["Cuándo", "Quién", "Acción", "Detalle", "IP"]} filas={au.datos.registros.map((r) => [
            new Date(r.creadoEn).toLocaleString("es-ES", { timeZone: "Europe/Madrid" }), r.actor ?? "Sistema", r.accion.replace(/_/g, " "),
            <span key="d" style={{ fontSize: 12, color: "var(--as-ink3)" }}>{r.detalle ? JSON.stringify(r.detalle).slice(0, 90) : ""}</span>, r.ip ?? "",
          ])} />
        )}
      </Tarjeta>
    </div>
  );
}

