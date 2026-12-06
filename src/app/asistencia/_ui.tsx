"use client";

import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";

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
export const fechaCorta = (f: string) => { const [y, m, d] = f.split("-"); return `${d}/${m}/${y}`; };
export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const DIAS_SEM = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
export const diaSemana = (f: string) => (new Date(`${f}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = lunes

export const ETIQUETA_EVENTO: Record<string, string> = { entrada: "Entrada", salida: "Salida", pausa_inicio: "Inicio de pausa", pausa_fin: "Fin de pausa" };
export const ETIQUETA_AUSENCIA: Record<string, string> = {
  vacaciones: "Vacaciones", baja_medica: "Baja médica", permiso_retribuido: "Permiso retribuido",
  falta_justificada: "Falta justificada", falta_injustificada: "Falta injustificada",
};

// Colores por estado de día. Siempre van acompañados de texto (leyenda y etiqueta), nunca solo color.
export const ESTADO_DIA: Record<string, { texto: string; fondo: string; tinta: string }> = {
  trabajado: { texto: "Trabajado", fondo: "#16a34a", tinta: "#fff" },
  incompleto: { texto: "Sin salida", fondo: "#d97706", tinta: "#fff" },
  festivo: { texto: "Festivo", fondo: "#64748b", tinta: "#fff" },
  vacaciones: { texto: "Vacaciones", fondo: "#2563eb", tinta: "#fff" },
  baja_medica: { texto: "Baja médica", fondo: "#7c3aed", tinta: "#fff" },
  permiso_retribuido: { texto: "Permiso", fondo: "#0d9488", tinta: "#fff" },
  falta_justificada: { texto: "Falta justificada", fondo: "#0f766e", tinta: "#fff" },
  falta_injustificada: { texto: "Falta injustificada", fondo: "#cc1111", tinta: "#fff" },
  sin_registro: { texto: "Sin registro", fondo: "#fecaca", tinta: "#991b1b" },
  no_laborable: { texto: "No laborable", fondo: "#eceef2", tinta: "#6b7280" },
  futuro: { texto: "Por venir", fondo: "#fff", tinta: "#9ca3af" },
  previo_alta: { texto: "Antes del alta", fondo: "#f3f4f6", tinta: "#9ca3af" },
};

// ─── Piezas visuales (mismo lenguaje que el resto de la app) ──────────────────
export const rojo = "#cc1111";

export function Tarjeta({ children, estilo, titulo, acciones }: { children: ReactNode; estilo?: CSSProperties; titulo?: string; acciones?: ReactNode }) {
  return (
    <section style={{ background: "#fff", border: "1px solid #ebebeb", borderRadius: 16, padding: 20, ...estilo }}>
      {(titulo || acciones) && (
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
          {titulo && <h2 style={{ fontSize: 15, fontWeight: 700, color: "#111" }}>{titulo}</h2>}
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
      <h1 style={{ fontFamily: "var(--font-playfair)", fontSize: 30, fontWeight: 700, color: "#0f0f0f", lineHeight: 1.15 }}>{children}</h1>
      {sub && <p style={{ color: "#6b7280", fontSize: 14, marginTop: 6, maxWidth: 640 }}>{sub}</p>}
    </div>
  );
}

type PropsBoton = { children: ReactNode; onClick?: () => void; tipo?: "primario" | "suave" | "peligro" | "fantasma"; deshabilitado?: boolean; grande?: boolean; submit?: boolean; estilo?: CSSProperties; titulo?: string };
export function Boton({ children, onClick, tipo = "suave", deshabilitado, grande, submit, estilo, titulo }: PropsBoton) {
  const base: Record<string, CSSProperties> = {
    primario: { background: rojo, color: "#fff", border: `1.5px solid ${rojo}` },
    suave: { background: "#fff", color: "#111", border: "1.5px solid #e0e0e8" },
    peligro: { background: "#fff", color: rojo, border: "1.5px solid #f3c4c4" },
    fantasma: { background: "transparent", color: "#4b5563", border: "1.5px solid transparent" },
  };
  return (
    <button type={submit ? "submit" : "button"} onClick={onClick} disabled={deshabilitado} title={titulo}
      style={{ ...base[tipo], borderRadius: 10, padding: grande ? "14px 22px" : "8px 14px", fontSize: grande ? 16 : 13, fontWeight: 600,
        cursor: deshabilitado ? "not-allowed" : "pointer", opacity: deshabilitado ? 0.55 : 1, fontFamily: "inherit", whiteSpace: "nowrap", ...estilo }}>
      {children}
    </button>
  );
}

export function Etiqueta({ children, color = "#4b5563", fondo = "#f3f4f6" }: { children: ReactNode; color?: string; fondo?: string }) {
  return <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, color, background: fondo, borderRadius: 99, padding: "3px 10px" }}>{children}</span>;
}

export const ESTADO_SOLICITUD: Record<string, { t: string; c: string; f: string }> = {
  pendiente: { t: "Pendiente", c: "#92400e", f: "#fef3c7" },
  aprobada: { t: "Aprobada", c: "#166534", f: "#dcfce7" },
  aprobado: { t: "Aprobado", c: "#166534", f: "#dcfce7" },
  rechazada: { t: "Rechazada", c: "#991b1b", f: "#fee2e2" },
  cancelada: { t: "Cancelada", c: "#4b5563", f: "#f3f4f6" },
  revocado: { t: "Revocado", c: "#991b1b", f: "#fee2e2" },
};
export const EtiquetaEstado = ({ estado }: { estado: string }) => { const e = ESTADO_SOLICITUD[estado] ?? { t: estado, c: "#4b5563", f: "#f3f4f6" }; return <Etiqueta color={e.c} fondo={e.f}>{e.t}</Etiqueta>; };

export const campo: CSSProperties = { border: "1.5px solid #e0e0e8", borderRadius: 10, padding: "9px 12px", fontSize: 14, fontFamily: "inherit", background: "#fff", color: "#111", width: "100%", outlineOffset: 2 };
export function Campo({ etiqueta, children, ayuda }: { etiqueta: string; children: ReactNode; ayuda?: string }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12, fontWeight: 600, color: "#4b5563" }}>
      {etiqueta}
      {children}
      {ayuda && <span style={{ fontWeight: 400, color: "#9ca3af" }}>{ayuda}</span>}
    </label>
  );
}

export function Pestanas<T extends string>({ valor, onCambio, opciones }: { valor: T; onCambio: (v: T) => void; opciones: { id: T; texto: string; badge?: number }[] }) {
  return (
    <div role="tablist" style={{ display: "flex", gap: 4, background: "#fff", border: "1px solid #ebebeb", borderRadius: 14, padding: 4, marginBottom: 18, overflowX: "auto" }}>
      {opciones.map((o) => (
        <button key={o.id} role="tab" aria-selected={valor === o.id} onClick={() => onCambio(o.id)}
          style={{ border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 600, padding: "9px 16px", borderRadius: 10, whiteSpace: "nowrap",
            background: valor === o.id ? rojo : "transparent", color: valor === o.id ? "#fff" : "#4b5563", display: "flex", gap: 6, alignItems: "center" }}>
          {o.texto}
          {!!o.badge && <span style={{ background: valor === o.id ? "#fff" : rojo, color: valor === o.id ? rojo : "#fff", borderRadius: 99, fontSize: 11, padding: "1px 7px" }}>{o.badge}</span>}
        </button>
      ))}
    </div>
  );
}

export function Aviso({ children, tipo = "info" }: { children: ReactNode; tipo?: "info" | "error" | "ok" | "aviso" }) {
  const c = { info: ["#1e40af", "#eff6ff"], error: ["#991b1b", "#fef2f2"], ok: ["#166534", "#f0fdf4"], aviso: ["#92400e", "#fffbeb"] }[tipo];
  return <div role={tipo === "error" ? "alert" : "status"} style={{ color: c[0], background: c[1], border: `1px solid ${c[0]}22`, borderRadius: 12, padding: "10px 14px", fontSize: 13 }}>{children}</div>;
}

export const Vacio = ({ children }: { children: ReactNode }) => <p style={{ color: "#9ca3af", fontSize: 14, padding: "18px 4px", textAlign: "center" }}>{children}</p>;

export function Tabla({ cabecera, filas }: { cabecera: string[]; filas: ReactNode[][] }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr>{cabecera.map((c, i) => <th key={i} scope="col" style={{ textAlign: "left", padding: "8px 10px", color: "#6b7280", fontWeight: 600, fontSize: 12, borderBottom: "1px solid #ebebeb", whiteSpace: "nowrap" }}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {filas.map((f, i) => <tr key={i} style={{ borderBottom: "1px solid #f3f4f6" }}>{f.map((c, j) => <td key={j} style={{ padding: "10px", verticalAlign: "middle" }}>{c}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

export function useMensaje() {
  const [m, setM] = useState<{ t: string; tipo: "ok" | "error" } | null>(null);
  useEffect(() => { if (!m) return; const id = setTimeout(() => setM(null), 6000); return () => clearTimeout(id); }, [m]);
  return { mensaje: m, ok: (t: string) => setM({ t, tipo: "ok" }), error: (t: string) => setM({ t, tipo: "error" }), aviso: m ? <Aviso tipo={m.tipo}>{m.t}</Aviso> : null };
}
