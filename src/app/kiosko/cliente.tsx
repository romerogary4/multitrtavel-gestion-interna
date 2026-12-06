"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { renderSVG } from "uqr";
import { api, ETIQUETA_EVENTO, rojo } from "../asistencia/_ui";

type Estado = { ahora: string; ultimos: { id: string; tipo: string; hora: string; nombre: string }[] };
const REFRESCO_QR_MS = 18_000;

export function Kiosko() {
  const [fase, setFase] = useState<"cargando" | "emparejar" | "activo">("cargando");
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [svg, setSvg] = useState("");
  const [nombre, setNombre] = useState("");
  const [hora, setHora] = useState("");
  const [ultimos, setUltimos] = useState<Estado["ultimos"]>([]);
  const [aviso, setAviso] = useState<{ nombre: string; tipo: string; hora: string } | null>(null);
  const ultimoId = useRef<string | null>(null);

  const nuevoQr = useCallback(async () => {
    try {
      const r = await api<{ url: string; nombre: string }>("/api/asistencia/kiosko/qr");
      setNombre(r.nombre);
      setSvg(renderSVG(r.url, { ecc: "M", border: 1 }));
      setFase("activo"); setError(null);
    } catch (e: any) {
      if (e.status === 401) setFase("emparejar"); else setError("Sin conexión con el servidor. Reintentando…");
    }
  }, []);

  // El QR cambia cada pocos segundos; cada token vale 30 s y un solo fichaje.
  useEffect(() => {
    nuevoQr();
    const id = setInterval(nuevoQr, REFRESCO_QR_MS);
    return () => clearInterval(id);
  }, [nuevoQr]);

  // Reloj y últimos fichajes. Si hay uno nuevo, se confirma en pantalla y se cambia el QR al momento.
  useEffect(() => {
    if (fase !== "activo") return;
    const reloj = setInterval(() => setHora(new Date().toLocaleTimeString("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" })), 1000);
    const sondeo = setInterval(async () => {
      try {
        const e = await api<Estado>("/api/asistencia/kiosko/estado");
        setUltimos(e.ultimos);
        const primero = e.ultimos[0];
        if (primero && ultimoId.current && primero.id !== ultimoId.current) {
          setAviso({ nombre: primero.nombre, tipo: primero.tipo, hora: primero.hora });
          setTimeout(() => setAviso(null), 5000);
          nuevoQr();
        }
        ultimoId.current = primero?.id ?? ultimoId.current ?? "";
      } catch { /* se reintenta en el siguiente ciclo */ }
    }, 2500);
    return () => { clearInterval(reloj); clearInterval(sondeo); };
  }, [fase, nuevoQr]);

  async function emparejar(ev: React.FormEvent) {
    ev.preventDefault(); setError(null);
    try { await api("/api/asistencia/kiosko/emparejar", { method: "POST", json: { codigo } }); setCodigo(""); setFase("cargando"); nuevoQr(); }
    catch (e: any) { setError(e.message); }
  }

  const caja = { minHeight: "100vh", background: "#f4f4f6", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 } as const;

  if (fase === "cargando") return <main style={caja}><p role="status" style={{ color: "#6b7280", fontSize: 18 }}>Conectando…</p></main>;

  if (fase === "emparejar") {
    return (
      <main style={caja}>
        <form onSubmit={emparejar} style={{ background: "#fff", borderRadius: 22, border: "1px solid #ebebeb", padding: 36, width: "100%", maxWidth: 440 }}>
          <h1 style={{ fontFamily: "var(--font-playfair)", fontSize: 28 }}>Emparejar esta tablet</h1>
          <p style={{ color: "#4b5563", marginTop: 8, lineHeight: 1.5 }}>El administrador genera un código en Administración › Asistencia › Tablets. Escríbelo aquí; vale 15 minutos y solo se puede usar una vez.</p>
          <input value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} autoFocus autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={9} aria-label="Código de emparejamiento"
            style={{ width: "100%", marginTop: 20, padding: "16px", fontSize: 30, letterSpacing: 6, textAlign: "center", fontWeight: 700, border: "2px solid #e0e0e8", borderRadius: 14, fontFamily: "ui-monospace, monospace" }} placeholder="XXXX-XXXX" />
          {error && <p role="alert" style={{ color: "#991b1b", marginTop: 12 }}>{error}</p>}
          <button type="submit" disabled={codigo.replace(/[^A-Z0-9]/g, "").length < 8}
            style={{ width: "100%", marginTop: 18, background: rojo, color: "#fff", border: "none", borderRadius: 14, padding: 16, fontSize: 18, fontWeight: 700, cursor: "pointer", opacity: codigo.replace(/[^A-Z0-9]/g, "").length < 8 ? 0.5 : 1 }}>Emparejar</button>
        </form>
      </main>
    );
  }

  return (
    <main style={{ ...caja, flexDirection: "column", gap: 26, position: "relative" }}>
      <div style={{ textAlign: "center" }}>
        <p style={{ fontFamily: "var(--font-playfair)", fontWeight: 700, fontSize: 26 }}>MultiTravel <span style={{ color: rojo }}>Cherry Matute</span></p>
        <p style={{ fontSize: 64, fontWeight: 800, fontVariantNumeric: "tabular-nums", lineHeight: 1.1, marginTop: 6 }} aria-label="Hora actual">{hora}</p>
      </div>

      <div style={{ background: "#fff", padding: 22, borderRadius: 28, border: "1px solid #ebebeb", boxShadow: "0 10px 40px rgba(0,0,0,0.06)" }}>
        <div role="img" aria-label="Código QR para fichar" style={{ width: "min(62vmin, 440px)", height: "min(62vmin, 440px)" }} dangerouslySetInnerHTML={{ __html: svg.replace("<svg", '<svg style="width:100%;height:100%"') }} />
      </div>

      <p style={{ fontSize: 22, fontWeight: 600, color: "#374151", textAlign: "center" }}>Abre la cámara del móvil y apunta aquí para fichar</p>

      {ultimos.length > 0 && (
        <ul style={{ listStyle: "none", display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center", maxWidth: 760 }}>
          {ultimos.slice(0, 4).map((u) => (
            <li key={u.id} style={{ background: "#fff", border: "1px solid #ebebeb", borderRadius: 99, padding: "6px 14px", fontSize: 14, color: "#4b5563" }}>
              <strong>{u.nombre}</strong> · {ETIQUETA_EVENTO[u.tipo].toLowerCase()} {u.hora}
            </li>
          ))}
        </ul>
      )}

      {error && <p role="alert" style={{ position: "absolute", bottom: 16, color: "#991b1b", fontSize: 14 }}>{error}</p>}
      <p style={{ position: "absolute", bottom: 12, right: 18, fontSize: 11, color: "#c4c4cc" }}>{nombre}</p>

      {aviso && (
        <div role="status" style={{ position: "fixed", inset: 0, background: "rgba(22,163,74,0.96)", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, animation: "aparece .25s ease-out" }}>
          <div aria-hidden style={{ fontSize: 110, lineHeight: 1 }}>✓</div>
          <p style={{ fontFamily: "var(--font-playfair)", fontSize: 54, fontWeight: 700 }}>{aviso.nombre}</p>
          <p style={{ fontSize: 30 }}>{ETIQUETA_EVENTO[aviso.tipo]} · {aviso.hora}</p>
          <style>{`@keyframes aparece{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:none}} @media (prefers-reduced-motion: reduce){div[role=status]{animation:none!important}}`}</style>
        </div>
      )}
    </main>
  );
}
