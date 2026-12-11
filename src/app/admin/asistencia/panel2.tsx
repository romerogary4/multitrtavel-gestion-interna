"use client";

import { useState } from "react";
import { Check, ChevronLeft, ChevronRight, TriangleAlert } from "lucide-react";
import {
  api, Aviso, Avatar, Boton, Campo, diaSemana, DIAS_SEM, Etiqueta, fechaCorta, horasDec, MESES, rojo, Tabla, Tarjeta, tintaSobre, useCarga, useMensaje, Vacio,
} from "../../asistencia/_ui";
import { AnioSel } from "../../asistencia/cliente";

type Msg = ReturnType<typeof useMensaje>;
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
    let min = 0; const usados = new Set<string>(); let alguno = false;
    for (let i = 0; i < 7; i++) {
      const tid = mapa.get(`${uid}|${sumarDias(lunes, i)}`);
      const tu = tid ? porId.get(tid) : undefined;
      if (!tu) continue;
      alguno = true; min += minTurno(tu);
      if (i < 5) usados.add(tu.id);
    }
    return { min, mezcla: usados.size > 1, alguno };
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
            `${x.inicio} – ${x.fin}`, `${x.descansoMin} min`, horasDec(minTurno(x)),
            <Boton key="a" tipo="fantasma" onClick={async () => { try { await api("/api/asistencia/admin/turnos", { method: "PUT", json: { ...x, activo: !x.activo } }); t.recargar(); } catch (e: any) { msg.error(e.message); } }}>{x.activo ? "Desactivar" : "Activar"}</Boton>,
          ])} />
        )}
      </Tarjeta>

      <Tarjeta titulo="Cuadrante" acciones={<span style={{ display: "flex", gap: 6, alignItems: "center" }}><Boton tipo="suave" onClick={() => mover(-1)} titulo="Mes anterior"><ChevronLeft size={16} /></Boton><strong style={{ minWidth: 140, textAlign: "center", textTransform: "capitalize" }}>{MESES[p.mes - 1]} {p.anio}</strong><Boton tipo="suave" onClick={() => mover(1)} titulo="Mes siguiente"><ChevronRight size={16} /></Boton></span>}>
        {!rotativos.length ? <Vacio>Ninguna persona tiene jornada «Turnos rotativos». Cámbiala en Equipo y jornadas.</Vacio> : (
          <>
            <p style={{ fontSize: 13, color: "var(--as-ink2)", marginBottom: 10 }}>1. Elige un turno. 2. Pulsa los días de cada persona para asignarlo.</p>
            <div role="group" aria-label="Pincel" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
              {activos.map((x) => (
                <button key={x.id} onClick={() => setPincel(x.id)} aria-pressed={pincel === x.id} className="as-btn"
                  style={{ background: x.color, color: tintaSobre(x.color), border: `2.5px solid ${pincel === x.id ? "#12141a" : "transparent"}`, boxShadow: pincel === x.id ? "0 0 0 3px #12141a22" : "none" }}>{x.nombre} · {x.inicio}–{x.fin}</button>
              ))}
              <button onClick={() => setPincel("quitar")} aria-pressed={pincel === "quitar"} className="as-btn as-btn-suave" style={{ borderColor: pincel === "quitar" ? "#12141a" : undefined }}>Quitar turno</button>
            </div>
            <div className="as-scroll">
              <table style={{ borderCollapse: "separate", borderSpacing: 4, fontSize: 11 }}>
                <thead><tr><th style={{ textAlign: "left", paddingRight: 12 }} scope="col">Persona</th>{fechas.map((d) => <th key={d} scope="col" style={{ fontWeight: 600, color: diaSemana(d) >= 5 ? rojo : "var(--as-ink3)", minWidth: 34 }}>{DIAS_SEM[diaSemana(d)][0].toUpperCase()}<br />{d.slice(8)}</th>)}</tr></thead>
                <tbody>
                  {rotativos.map((u) => (
                    <tr key={u.id}>
                      <th scope="row" style={{ textAlign: "left", whiteSpace: "nowrap", paddingRight: 12, fontSize: 13 }}><span style={{ display: "flex", gap: 8, alignItems: "center" }}><Avatar nombre={u.nombre} tam={26} />{u.nombre}</span></th>
                      {fechas.map((d) => {
                        const tu = porId.get(mapa.get(`${u.id}|${d}`) ?? "");
                        return (
                          <td key={d}>
                            <button onClick={() => pintar(u.id, d)} aria-label={`${u.nombre} ${fechaCorta(d)}: ${tu ? tu.nombre : "sin turno"}`} title={tu ? `${tu.nombre} ${tu.inicio}–${tu.fin}` : "Sin turno"}
                              className="as-cell" style={{ width: 34, height: 34, borderRadius: 9, border: tu ? "none" : "1.5px dashed #d3d6df", background: tu?.color ?? "#fff", color: tu ? tintaSobre(tu.color) : "#9aa0ae", fontWeight: 800, fontSize: 11 }}>{tu ? tu.nombre.replace(/^turno\s+/i, "")[0].toUpperCase() : ""}</button>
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
                        const ok = Math.abs(r.min - contrato) <= 30;
                        return (
                          <td key={l} style={{ textAlign: "center" }}>
                            <span className="as-num" style={{ fontWeight: 700, color: ok ? "#138a5b" : "#c47a0a" }}>{horasDec(r.min)}</span>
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
    </div>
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
