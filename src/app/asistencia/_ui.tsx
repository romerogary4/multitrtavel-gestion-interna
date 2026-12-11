"use client";

import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";

// ─── Acceso a la API ──────────────────────────────────────────────────────────
export async function api<T = any>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...resto } = init ?? {};
  const r = await fetch(url, {
    ...resto,
    headers: json !== undefined ? { "Content-Type": "application/json", ...(resto.headers ?? {}) } : resto.headers,
    body: json !== undefined ? JSON.stringify(json) : resto.body,
    cache: "no-store",
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d?.error || "No se pudo completar la acción"), { codigo: d?.codigo, status: r.status });
  return d as T;
}

export function useCarga<T>(url: string | null) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const recargar = useCallback(async () => {
    if (!url) return;
    try { setDatos(await api<T>(url)); setError(null); }
    catch (e: any) { setError(e.message); }
    finally { setCargando(false); }
  }, [url]);
  useEffect(() => { setCargando(true); recargar(); }, [recargar]);
  return { datos, error, cargando, recargar, setDatos };
}

// ─── Formato ──────────────────────────────────────────────────────────────────
export const hm = (min: number) => {
  const s = min < 0 ? "−" : "";
  const a = Math.abs(Math.round(min));
  return `${s}${Math.floor(a / 60)} h ${String(a % 60).padStart(2, "0")} min`;
};
export const hmCorto = (min: number) => {
  const s = min < 0 ? "−" : min > 0 ? "+" : "";
  const a = Math.abs(Math.round(min));
  return `${s}${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
};
/** Horas con un decimal, para gráficos: 7,5 h */
export const horasDec = (min: number) => `${(Math.round(min / 6) / 10).toLocaleString("es-ES")} h`;
export const fechaCorta = (f: string) => { const [y, m, d] = f.split("-"); return `${d}/${m}/${y}`; };
export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const DIAS_SEM = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
export const diaSemana = (f: string) => (new Date(`${f}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = lunes
export const iniciales = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");

export const ETIQUETA_EVENTO: Record<string, string> = { entrada: "Entrada", salida: "Salida", pausa_inicio: "Inicio de pausa", pausa_fin: "Fin de pausa" };
export const ETIQUETA_AUSENCIA: Record<string, string> = {
  vacaciones: "Vacaciones", baja_medica: "Baja médica", permiso_retribuido: "Día libre / permiso retribuido",
  falta_justificada: "Falta justificada", falta_injustificada: "Falta injustificada",
};

/** Color de texto legible (negro o blanco) sobre cualquier color de fondo #rrggbb. */
export function tintaSobre(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#fff";
  const n = parseInt(m[1], 16);
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.42 ? "#12141a" : "#fff";
}

// Colores por estado de día. Siempre van acompañados de texto (leyenda y etiqueta), nunca solo color.
export const ESTADO_DIA: Record<string, { texto: string; fondo: string; tinta: string }> = {
  trabajado: { texto: "Trabajado", fondo: "#138a5b", tinta: "#fff" },
  incompleto: { texto: "Sin salida", fondo: "#c47a0a", tinta: "#fff" },
  festivo: { texto: "Festivo", fondo: "#5b6170", tinta: "#fff" },
  vacaciones: { texto: "Vacaciones", fondo: "#2456d6", tinta: "#fff" },
  baja_medica: { texto: "Baja médica", fondo: "#7a3fd1", tinta: "#fff" },
  permiso_retribuido: { texto: "Día libre", fondo: "#0b8a8a", tinta: "#fff" },
  falta_justificada: { texto: "Falta justificada", fondo: "#0b6f6f", tinta: "#fff" },
  falta_injustificada: { texto: "Falta injustificada", fondo: "#c8102e", tinta: "#fff" },
  sin_registro: { texto: "Sin registro", fondo: "#fbd5d9", tinta: "#8f0b21" },
  no_laborable: { texto: "No laborable", fondo: "#eceef2", tinta: "#565c6b" },
  futuro: { texto: "Por venir", fondo: "#fff", tinta: "#9aa0ae" },
  previo_alta: { texto: "Antes del alta", fondo: "#f3f4f7", tinta: "#9aa0ae" },
};

export const rojo = "#c8102e";
export const tinta = "#12141a";

// ─── Estilos del módulo (una sola vez por página) ─────────────────────────────
const CSS = `
.as{--as-ink:#12141a;--as-ink2:#5b6170;--as-ink3:#656b7a;--as-line:#e6e8ee;--as-line2:#f0f1f5;--as-red:#c8102e;--as-red-soft:#fdecee;--as-navy:#16213a;--as-green:#138a5b;--as-amber:#c47a0a;--as-blue:#2456d6;
  font-family:var(--font-inter),system-ui,sans-serif;color:var(--as-ink);-webkit-font-smoothing:antialiased}
.as *{box-sizing:border-box}
.as h1,.as h2,.as h3,.as p,.as ul,.as ol{margin:0;padding:0}
.as-num{font-variant-numeric:tabular-nums;letter-spacing:-0.02em}
.as-card{background:#fff;border:1px solid var(--as-line);border-radius:20px;padding:22px}
.as-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:0 16px;border-radius:12px;font:600 13.5px/1 var(--font-inter),system-ui,sans-serif;cursor:pointer;white-space:nowrap;transition:background .15s,border-color .15s,transform .1s,box-shadow .15s;text-decoration:none}
.as-btn:active:not(:disabled){transform:scale(.98)}
.as-btn:disabled{opacity:.5;cursor:not-allowed}
.as-btn:focus-visible,.as-tab:focus-visible,.as-in:focus-visible,.as-cell:focus-visible,.as-link:focus-visible{outline:3px solid #c8102e55;outline-offset:2px}
.as-btn-primario{background:var(--as-red);color:#fff;border:1.5px solid var(--as-red)}
.as-btn-primario:hover:not(:disabled){background:#a80d26;border-color:#a80d26;box-shadow:0 6px 18px #c8102e33}
.as-btn-suave{background:#fff;color:var(--as-ink);border:1.5px solid var(--as-line)}
.as-btn-suave:hover:not(:disabled){border-color:#c9ccd6;background:#fafbfc}
.as-btn-peligro{background:#fff;color:var(--as-red);border:1.5px solid #f1c3c9}
.as-btn-peligro:hover:not(:disabled){background:var(--as-red-soft)}
.as-btn-fantasma{background:transparent;color:var(--as-ink2);border:1.5px solid transparent}
.as-btn-fantasma:hover:not(:disabled){background:#f3f4f7;color:var(--as-ink)}
.as-btn-grande{min-height:52px;padding:0 24px;font-size:16px;border-radius:14px}
.as input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=color]),.as select,.as textarea,.as-in{width:100%;min-height:42px;border:1.5px solid var(--as-line);border-radius:12px;padding:9px 12px;font:500 14px var(--font-inter),system-ui,sans-serif;background:#fff;color:var(--as-ink);transition:border-color .15s,box-shadow .15s}
.as input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=color]):hover,.as select:hover,.as textarea:hover,.as-in:hover{border-color:#c9ccd6}
.as input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=color]):focus,.as select:focus,.as textarea:focus,.as-in:focus{border-color:var(--as-red);box-shadow:0 0 0 3px #c8102e1f;outline:none}
textarea.as-in,.as textarea{min-height:84px;resize:vertical}
.as input[type=checkbox]{width:18px;height:18px;accent-color:var(--as-red);cursor:pointer}
.as input[type=color]{width:100%;height:42px;border:1.5px solid var(--as-line);border-radius:12px;padding:4px;background:#fff;cursor:pointer}
.as-pill{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;border-radius:99px;padding:4px 11px;line-height:1.2;white-space:nowrap}
.as-tabs{display:flex;gap:2px;border-bottom:1px solid var(--as-line);margin-bottom:22px;overflow-x:auto;scrollbar-width:none}
.as-tabs::-webkit-scrollbar{display:none}
.as-tab{position:relative;border:none;background:none;cursor:pointer;font:600 14px var(--font-inter),system-ui,sans-serif;color:var(--as-ink2);padding:12px 16px;white-space:nowrap;display:flex;gap:8px;align-items:center;border-radius:10px 10px 0 0;transition:color .15s,background .15s}
.as-tab:hover{color:var(--as-ink);background:#f3f4f7}
.as-tab[aria-selected=true]{color:var(--as-ink)}
.as-tab[aria-selected=true]::after{content:"";position:absolute;left:12px;right:12px;bottom:-1px;height:3px;border-radius:3px 3px 0 0;background:var(--as-red)}
.as-badge{background:var(--as-red);color:#fff;border-radius:99px;font-size:11px;font-weight:700;padding:1px 7px;min-width:20px;text-align:center}
.as-table{width:100%;border-collapse:collapse;font-size:13.5px}
.as-table th{text-align:left;padding:10px 12px;color:var(--as-ink3);font-weight:600;font-size:12px;border-bottom:1px solid var(--as-line);white-space:nowrap}
.as-table td{padding:12px;border-bottom:1px solid var(--as-line2);vertical-align:middle}
.as-table tbody tr:hover{background:#fafbfc}
.as-table tbody tr:last-child td{border-bottom:none}
.as-aviso{display:flex;gap:10px;align-items:flex-start;border-radius:14px;padding:12px 14px;font-size:13.5px;line-height:1.5}
.as-aviso svg{flex:none;margin-top:2px}
.as-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:300;max-width:min(560px,calc(100vw - 32px));box-shadow:0 16px 40px #12141a2e;animation:as-sube .25s ease-out}
.as-kpi{border:1px solid var(--as-line);border-radius:18px;padding:18px;background:#fff}
.as-kpi-v{font-size:28px;font-weight:800;letter-spacing:-0.03em;margin-top:6px;line-height:1.1}
.as-link{color:var(--as-red);font-weight:600;text-decoration:none;background:none;border:none;cursor:pointer;font-family:inherit;font-size:inherit;padding:0}
.as-link:hover{text-decoration:underline}
.as-lista>li{display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid var(--as-line2)}
.as-lista>li:last-child{border-bottom:none}
.as-item{border:1px solid var(--as-line);border-radius:16px;padding:16px;background:#fff;transition:box-shadow .15s}
.as-item:hover{box-shadow:0 6px 20px #12141a0d}
.as-avatar{flex:none;display:inline-flex;align-items:center;justify-content:center;border-radius:99px;font-weight:700;letter-spacing:.02em}
.as-cell{border:none;cursor:pointer;font-family:inherit;transition:transform .1s,box-shadow .1s}
.as-cell:hover{transform:scale(1.12);box-shadow:0 4px 12px #12141a29;position:relative;z-index:1}
.as-scroll{overflow-x:auto;scrollbar-width:thin}
.as-hero{position:relative;background:#fff;border:1px solid var(--as-line);border-radius:26px;display:grid;grid-template-columns:1fr auto;overflow:hidden;box-shadow:0 18px 50px #12141a0f}
.as-hero-talon{background:var(--as-navy);color:#fff;padding:26px 28px;min-width:230px;display:flex;flex-direction:column;justify-content:center;gap:6px;position:relative}
.as-hero-talon::before{content:"";position:absolute;left:-1px;top:14px;bottom:14px;border-left:2px dashed #ffffff40}
.as-hero-talon::after,.as-hero::before{content:"";position:absolute;width:26px;height:26px;border-radius:99px;background:#f4f4f6;left:-14px;z-index:2}
.as-hero-talon::after{top:-13px;left:-14px}
.as-hero::before{bottom:-13px;left:calc(100% - 230px - 14px)}
@keyframes as-sube{from{opacity:0;transform:translate(-50%,12px)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes as-pulso{0%{box-shadow:0 0 0 0 #138a5b66}70%{box-shadow:0 0 0 12px #138a5b00}100%{box-shadow:0 0 0 0 #138a5b00}}
@keyframes as-entra{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.as-entra{animation:as-entra .35s ease-out both}
.as-pulso{animation:as-pulso 2s infinite}
@media (max-width:760px){
  .as-hero{grid-template-columns:1fr}
  .as-hero-talon{min-width:0}
  .as-hero-talon::before{left:14px;right:14px;top:-1px;bottom:auto;border-left:none;border-top:2px dashed #ffffff40}
  .as-hero-talon::after{top:-13px;left:-13px}
  .as-hero::before{left:auto;right:-13px;top:auto;bottom:auto;display:none}
  .as-card{padding:18px;border-radius:18px}
  .as-tab{padding:12px 12px}
  .as-toast{bottom:16px}
}
@media (prefers-reduced-motion:reduce){.as *,.as-toast{animation:none!important;transition:none!important}}
@media print{.as-nop{display:none!important}.as-card,.as-kpi{break-inside:avoid;border-color:#cfd2da}}
`;

export function EstilosAsistencia() {
  return <style>{CSS}</style>;
}

export function Contenedor({ children }: { children: ReactNode }) {
  return <div className="as"><EstilosAsistencia />{children}</div>;
}

// ─── Piezas visuales ──────────────────────────────────────────────────────────
export function Tarjeta({ children, estilo, titulo, acciones, sub }: { children: ReactNode; estilo?: CSSProperties; titulo?: string; acciones?: ReactNode; sub?: string }) {
  return (
    <section className="as-card" style={estilo}>
      {(titulo || acciones) && (
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
          <div>
            {titulo && <h2 style={{ fontSize: 16, fontWeight: 700, letterSpacing: "-0.01em" }}>{titulo}</h2>}
            {sub && <p style={{ fontSize: 13, color: "var(--as-ink2)", marginTop: 3 }}>{sub}</p>}
          </div>
          {acciones}
        </header>
      )}
      {children}
    </section>
  );
}

export function Titulo({ children, sub }: { children: ReactNode; sub?: string }) {
  return (
    <div style={{ marginBottom: 22 }}>
      <h1 style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-0.035em", lineHeight: 1.1 }}>{children}</h1>
      {sub && <p style={{ color: "var(--as-ink2)", fontSize: 14.5, marginTop: 8, maxWidth: 620, lineHeight: 1.5 }}>{sub}</p>}
    </div>
  );
}

type PropsBoton = { children: ReactNode; onClick?: () => void; tipo?: "primario" | "suave" | "peligro" | "fantasma"; deshabilitado?: boolean; grande?: boolean; submit?: boolean; estilo?: CSSProperties; titulo?: string };
export function Boton({ children, onClick, tipo = "suave", deshabilitado, grande, submit, estilo, titulo }: PropsBoton) {
  return (
    <button type={submit ? "submit" : "button"} onClick={onClick} disabled={deshabilitado} title={titulo} aria-label={titulo}
      className={`as-btn as-btn-${tipo}${grande ? " as-btn-grande" : ""}`} style={estilo}>
      {children}
    </button>
  );
}

export function Etiqueta({ children, color = "#4b5160", fondo = "#f1f2f6", punto }: { children: ReactNode; color?: string; fondo?: string; punto?: boolean }) {
  return (
    <span className="as-pill" style={{ color, background: fondo }}>
      {punto && <span aria-hidden style={{ width: 7, height: 7, borderRadius: 99, background: color }} />}
      {children}
    </span>
  );
}

export const ESTADO_SOLICITUD: Record<string, { t: string; c: string; f: string }> = {
  pendiente: { t: "Pendiente", c: "#8a5200", f: "#fdf0d5" },
  aprobada: { t: "Aprobada", c: "#0b6b45", f: "#dcf5e8" },
  aprobado: { t: "Aprobado", c: "#0b6b45", f: "#dcf5e8" },
  rechazada: { t: "Rechazada", c: "#9d0c24", f: "#fde3e7" },
  cancelada: { t: "Cancelada", c: "#4b5160", f: "#f1f2f6" },
  revocado: { t: "Revocado", c: "#9d0c24", f: "#fde3e7" },
};
export const EtiquetaEstado = ({ estado }: { estado: string }) => {
  const e = ESTADO_SOLICITUD[estado] ?? { t: estado, c: "#4b5160", f: "#f1f2f6" };
  return <Etiqueta color={e.c} fondo={e.f} punto>{e.t}</Etiqueta>;
};

/** Estilo de campo (compatibilidad): los <input>, <select> y <textarea> usan la clase as-in. */
export const campo: CSSProperties = {};
export function Campo({ etiqueta, children, ayuda }: { etiqueta: string; children: ReactNode; ayuda?: string }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5, fontWeight: 600, color: "var(--as-ink2)" }}>
      {etiqueta}
      {children}
      {ayuda && <span style={{ fontWeight: 400, color: "var(--as-ink3)" }}>{ayuda}</span>}
    </label>
  );
}
export function Pestanas<T extends string>({ valor, onCambio, opciones }: { valor: T; onCambio: (v: T) => void; opciones: { id: T; texto: string; badge?: number }[] }) {
  return (
    <div role="tablist" className="as-tabs as-nop">
      {opciones.map((o) => (
        <button key={o.id} role="tab" aria-selected={valor === o.id} onClick={() => onCambio(o.id)} className="as-tab">
          {o.texto}
          {!!o.badge && <span className="as-badge">{o.badge}</span>}
        </button>
      ))}
    </div>
  );
}

export function Aviso({ children, tipo = "info" }: { children: ReactNode; tipo?: "info" | "error" | "ok" | "aviso" }) {
  const c = {
    info: ["#1c3f9e", "#eaf0fd", Info], error: ["#9d0c24", "#fdecee", XCircle], ok: ["#0b6b45", "#e4f6ed", CheckCircle2], aviso: ["#7a4a00", "#fdf3dc", AlertTriangle],
  }[tipo] as [string, string, typeof Info];
  const Icono = c[2];
  return (
    <div role={tipo === "error" ? "alert" : "status"} className="as-aviso" style={{ color: c[0], background: c[1] }}>
      <Icono size={18} aria-hidden />
      <div style={{ flex: 1 }}>{children}</div>
    </div>
  );
}

const ILUS: Record<string, ReactNode> = {
  ok: (<><circle cx="40" cy="40" r="30" fill="#e7f5ee" /><circle cx="40" cy="40" r="22" fill="#138a5b" /><path d="M30 41l7 7 14-15" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" /></>),
  movil: (<><rect x="24" y="8" width="32" height="64" rx="9" fill="#fff" stroke="#c9ccd6" strokeWidth="2.5" /><rect x="31" y="18" width="18" height="3" rx="1.5" fill="#e3e5ec" /><circle cx="40" cy="48" r="9" fill="#eaf0fd" stroke="#2456d6" strokeWidth="2.5" /><path d="M36 48l3 3 5-6" stroke="#2456d6" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" /></>),
  calendario: (<><rect x="10" y="16" width="60" height="52" rx="10" fill="#fff" stroke="#c9ccd6" strokeWidth="2.5" /><path d="M10 30h60" stroke="#c9ccd6" strokeWidth="2.5" /><rect x="24" y="8" width="5" height="14" rx="2.5" fill="#16213a" /><rect x="51" y="8" width="5" height="14" rx="2.5" fill="#16213a" /><rect x="22" y="40" width="10" height="9" rx="3" fill="#eaf0fd" /><rect x="35" y="40" width="10" height="9" rx="3" fill="#fdecee" /><rect x="48" y="40" width="10" height="9" rx="3" fill="#e7f5ee" /></>),
  avion: (<><circle cx="40" cy="40" r="30" fill="#f1f2f6" /><path d="M18 46l44-20-10 32-10-10-8 8-2-11z" fill="#fff" stroke="#16213a" strokeWidth="2.5" strokeLinejoin="round" /><path d="M42 48l10-10" stroke="#c8102e" strokeWidth="2.5" strokeLinecap="round" /></>),
};
export const Vacio = ({ children, ilustracion = "avion" }: { children: ReactNode; ilustracion?: "ok" | "movil" | "calendario" | "avion" }) => (
  <div style={{ padding: "26px 8px", textAlign: "center", color: "var(--as-ink2)" }}>
    <svg width="84" height="84" viewBox="0 0 80 80" fill="none" aria-hidden style={{ margin: "0 auto 10px", display: "block" }}>{ILUS[ilustracion]}</svg>
    <p style={{ fontSize: 14.5, lineHeight: 1.5 }}>{children}</p>
  </div>
);

export function Tabla({ cabecera, filas }: { cabecera: string[]; filas: ReactNode[][] }) {
  return (
    <div className="as-scroll">
      <table className="as-table">
        <thead><tr>{cabecera.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead>
        <tbody>{filas.map((f, i) => <tr key={i}>{f.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Avatar({ nombre, tam = 36 }: { nombre: string; tam?: number }) {
  const paleta = ["#2456d6", "#7a3fd1", "#0b8a8a", "#c47a0a", "#c8102e", "#138a5b", "#16213a"];
  let h = 0; for (const ch of nombre) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const bg = paleta[h % paleta.length];
  return <span className="as-avatar" aria-hidden style={{ width: tam, height: tam, fontSize: tam * 0.38, background: bg + "1a", color: bg }}>{iniciales(nombre)}</span>;
}

export function Kpi({ titulo, valor, sub, color, icono }: { titulo: string; valor: string; sub?: string; color?: string; icono?: ReactNode }) {
  return (
    <div className="as-kpi as-entra">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <p style={{ fontSize: 12.5, color: "var(--as-ink2)", fontWeight: 600 }}>{titulo}</p>
        {icono && <span style={{ color: color ?? "var(--as-ink3)", display: "inline-flex" }}>{icono}</span>}
      </div>
      <p className="as-kpi-v as-num" style={{ color }}>{valor}</p>
      {sub && <p style={{ fontSize: 12, color: "var(--as-ink3)", marginTop: 4 }}>{sub}</p>}
    </div>
  );
}

export function useMensaje() {
  const [m, setM] = useState<{ t: string; tipo: "ok" | "error" } | null>(null);
  useEffect(() => { if (!m) return; const id = setTimeout(() => setM(null), 6000); return () => clearTimeout(id); }, [m]);
  return {
    mensaje: m,
    ok: (t: string) => setM({ t, tipo: "ok" }),
    error: (t: string) => setM({ t, tipo: "error" }),
    aviso: m ? <div className="as-toast"><Aviso tipo={m.tipo}>{m.t}</Aviso></div> : null,
  };
}
