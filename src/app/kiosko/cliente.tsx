"use client";

import { enHorario, HORARIO_TEXTO } from "@/lib/horario";
import { useCallback, useEffect, useRef, useState } from "react";
import { renderSVG } from "uqr";
import { Coffee, LogIn, LogOut, Play, QrCode, Smartphone, WifiOff } from "lucide-react";
import { api, Contenedor, ETIQUETA_EVENTO, rojo } from "../asistencia/_ui";

type Estado = { ahora: string; ultimos: { id: string; tipo: string; hora: string; nombre: string }[] };
const QR_VIDA_MS = 85_000; // un poco menos que los 90 s del servidor
const ICONO: Record<string, typeof LogIn> = { entrada: LogIn, salida: LogOut, pausa_inicio: Coffee, pausa_fin: Play };
const COLOR: Record<string, string> = { entrada: "#138a5b", salida: "#c8102e", pausa_inicio: "#c47a0a", pausa_fin: "#138a5b" };

// Reloj de "panel de aeropuerto": cada cifra en su ficha.
function Ficha({ c }: { c: string }) {
  return <span className="ki-ficha" aria-hidden>{c}</span>;
}
function Reloj({ hora }: { hora: string }) {
  return (
    <div role="timer" aria-label={`Hora actual ${hora}`} style={{ display: "flex", gap: 6, alignItems: "center", justifyContent: "center" }}>
      {hora.split("").map((c, i) => c === ":" ? <span key={i} className="ki-dos" aria-hidden>:</span> : <Ficha key={i} c={c} />)}
    </div>
  );
}

export function Kiosko() {
  const [fase, setFase] = useState<"cargando" | "emparejar" | "activo">("cargando");
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sinRed, setSinRed] = useState(false);
  const [fuera, setFuera] = useState(false);
  const [svg, setSvg] = useState("");
  const [nombre, setNombre] = useState("");
  const [hora, setHora] = useState("");
  const [ultimos, setUltimos] = useState<Estado["ultimos"]>([]);
  const [aviso, setAviso] = useState<{ nombre: string; tipo: string; hora: string } | null>(null);
  const [vence, setVence] = useState(0);
  const ultimoId = useRef<string | null>(null);
  const ultimoQr = useRef(0);

  // Modo de bajo consumo: el QR solo se genera cuando alguien toca la pantalla, y dura 90 s.
  const [qrActivo, setQrActivo] = useState(false);

  const apagarQr = useCallback(() => { setQrActivo(false); setSvg(""); }, []);

  const nuevoQr = useCallback(async () => {
    if (!enHorario()) { setFuera(true); return; }
    setFuera(false);
    try {
      const r = await api<{ url: string; nombre: string }>("/api/asistencia/kiosko/qr");
      setNombre(r.nombre);
      setSvg(renderSVG(r.url, { ecc: "M", border: 1 }));
      ultimoQr.current = Date.now();
      setQrActivo(true);
      setFase("activo"); setError(null); setSinRed(false);
    } catch (e: any) {
      if (e.status === 401) setFase("emparejar"); else setSinRed(true);
    }
  }, []);

  // Al abrir solo se comprueba que la tablet está emparejada (no se crea ningún QR).
  const comprobar = useCallback(async () => {
    try {
      const e = await api<Estado>("/api/asistencia/kiosko/estado");
      setUltimos(e.ultimos);
      ultimoId.current = e.ultimos[0]?.id ?? "";
      setFase("activo"); setSinRed(false);
    } catch (e: any) {
      if (e.status === 401) setFase("emparejar"); else { setSinRed(true); setFase((f) => (f === "cargando" ? "activo" : f)); }
    }
  }, []);
  useEffect(() => { comprobar(); }, [comprobar]);

  // Reloj y cuenta atrás. Al caducar, la pantalla vuelve sola a "Toca para fichar".
  useEffect(() => {
    if (fase !== "activo") return;
    const pinta = () => {
      setHora(new Date().toLocaleTimeString("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" }));
      const resto = 1 - (Date.now() - ultimoQr.current) / QR_VIDA_MS;
      setVence(Math.max(0, Math.min(1, resto)));
      if (qrActivoRef.current && resto <= 0) apagarQr();
    };
    pinta();
    const reloj = setInterval(pinta, 500);
    return () => clearInterval(reloj);
  }, [fase, apagarQr]);
  const qrActivoRef = useRef(false);
  qrActivoRef.current = qrActivo;

  // Mientras hay un QR a la vista, se vigila si alguien ficha (solo entonces se consulta al servidor).
  useEffect(() => {
    if (fase !== "activo" || !qrActivo) return;
    const sondeo = setInterval(async () => {
      if (document.hidden || !enHorario()) return;
      try {
        const e = await api<Estado>("/api/asistencia/kiosko/estado");
        setUltimos(e.ultimos);
        const primero = e.ultimos[0];
        if (primero && ultimoId.current !== null && primero.id !== ultimoId.current) {
          ultimoId.current = primero.id;
          setAviso({ nombre: primero.nombre, tipo: primero.tipo, hora: primero.hora });
          setTimeout(() => setAviso(null), 5000);
          apagarQr();
        }
      } catch { /* se reintenta en el siguiente ciclo */ }
    }, 2500);
    return () => clearInterval(sondeo);
  }, [fase, qrActivo, apagarQr]);

  async function emparejar(ev: React.FormEvent) {
    ev.preventDefault(); setError(null);
    try { await api("/api/asistencia/kiosko/emparejar", { method: "POST", json: { codigo } }); setCodigo(""); setFase("cargando"); comprobar(); }
    catch (e: any) { setError(e.message); }
  }

  const completo = codigo.replace(/[^A-Z0-9]/g, "").length >= 8;

  return (
    <Contenedor>
      <style>{`
        .ki{min-height:100dvh;background:#f4f4f6;display:flex;align-items:center;justify-content:center;padding:24px;position:relative;overflow:hidden}
        .ki-ficha{display:inline-flex;align-items:center;justify-content:center;width:clamp(48px,9vmin,88px);height:clamp(70px,13vmin,126px);background:var(--as-navy);color:#fff;border-radius:12px;font:800 clamp(44px,9vmin,86px)/1 var(--font-inter),system-ui,sans-serif;font-variant-numeric:tabular-nums;position:relative;box-shadow:0 8px 22px #16213a33}
        .ki-ficha::after{content:"";position:absolute;left:0;right:0;top:50%;height:2px;background:#0c1426;opacity:.7}
        .ki-dos{font:800 clamp(40px,8vmin,76px)/1 var(--font-inter),system-ui;color:var(--as-navy);padding:0 2px;animation:ki-parpadeo 2s steps(1) infinite}
        @keyframes ki-parpadeo{50%{opacity:.25}}
        .ki-marco{background:#fff;border-radius:34px;padding:clamp(16px,3vmin,28px);border:1px solid var(--as-line);box-shadow:0 30px 80px #12141a1a;position:relative}
        .ki-toca{width:min(54vmin,430px);height:min(54vmin,430px);border:3px dashed #c8102e55;border-radius:22px;background:#fff7f8;color:#c8102e;display:flex;flex-direction:column;gap:18px;align-items:center;justify-content:center;font:800 clamp(20px,3.6vmin,32px)/1.1 var(--font-inter),system-ui,sans-serif;cursor:pointer;transition:transform .15s,background .15s}
        .ki-toca:hover{background:#fdecee}
        .ki-toca:active{transform:scale(.98)}
        .ki-esq{position:absolute;width:34px;height:34px;border:5px solid ${rojo};}
        .ki-esq.a{top:-8px;left:-8px;border-right:0;border-bottom:0;border-top-left-radius:20px}
        .ki-esq.b{top:-8px;right:-8px;border-left:0;border-bottom:0;border-top-right-radius:20px}
        .ki-esq.c{bottom:-8px;left:-8px;border-right:0;border-top:0;border-bottom-left-radius:20px}
        .ki-esq.d{bottom:-8px;right:-8px;border-left:0;border-top:0;border-bottom-right-radius:20px}
        .ki-exito{position:fixed;inset:0;z-index:50;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;animation:ki-entra .3s ease-out;text-align:center;padding:24px}
        @keyframes ki-entra{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:none}}
        @media (prefers-reduced-motion:reduce){.ki-exito,.ki-dos{animation:none}}
      `}</style>

      {fase === "cargando" && <main className="ki"><p role="status" style={{ color: "var(--as-ink2)", fontSize: 18 }}>Conectando…</p></main>}

      {fase === "emparejar" && (
        <main className="ki">
          <form onSubmit={emparejar} className="as-card as-entra" style={{ padding: 36, width: "100%", maxWidth: 460, borderRadius: 28 }}>
            <span aria-hidden style={{ width: 52, height: 52, borderRadius: 16, background: "#eaf0fd", color: "#2456d6", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><Smartphone size={26} /></span>
            <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-0.035em", marginTop: 16 }}>Conectar esta pantalla</h1>
            <p style={{ color: "var(--as-ink2)", marginTop: 8, lineHeight: 1.55, fontSize: 15 }}>En Administración › Asistencia › Tablets, pulsa «Nueva tablet» y escribe aquí el código. Vale 15 minutos y solo se usa una vez.</p>
            <label style={{ display: "block", marginTop: 22, fontSize: 13, fontWeight: 600, color: "var(--as-ink2)" }}>
              Código de emparejamiento
              <input value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} autoFocus autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={9}
                style={{ marginTop: 6, minHeight: 64, fontSize: 30, letterSpacing: 6, textAlign: "center", fontWeight: 800, fontFamily: "ui-monospace, monospace" }} placeholder="XXXX-XXXX" />
            </label>
            {error && <p role="alert" style={{ color: "#9d0c24", marginTop: 12, fontSize: 14 }}>{error}</p>}
            <button type="submit" disabled={!completo} className="as-btn as-btn-primario as-btn-grande" style={{ width: "100%", marginTop: 18 }}>Conectar</button>
          </form>
        </main>
      )}

      {fase === "activo" && (
        <main className="ki" style={{ flexDirection: "column", gap: "clamp(18px,3.5vmin,34px)" }}>
          <div style={{ textAlign: "center" }}>
            <p style={{ fontWeight: 800, fontSize: "clamp(18px,3vmin,26px)", letterSpacing: "-0.03em" }}>MultiTravel <span style={{ color: rojo }}>Cherry Matute</span></p>
            <div style={{ marginTop: 14 }}><Reloj hora={hora} /></div>
          </div>

          <div className="ki-marco">
            <i className="ki-esq a" aria-hidden /><i className="ki-esq b" aria-hidden /><i className="ki-esq c" aria-hidden /><i className="ki-esq d" aria-hidden />
            {qrActivo ? (
              <>
                <div role="img" aria-label="Código QR para fichar" style={{ width: "min(54vmin, 430px)", height: "min(54vmin, 430px)" }} dangerouslySetInnerHTML={{ __html: svg.replace("<svg", '<svg style="width:100%;height:100%"') }} />
                <div aria-hidden style={{ height: 4, background: "#eef0f4", borderRadius: 99, marginTop: 14, overflow: "hidden" }}>
                  <div style={{ width: `${vence * 100}%`, height: "100%", background: "#16213a", transition: "width .5s linear" }} />
                </div>
              </>
            ) : (
              <button onClick={nuevoQr} className="ki-toca" aria-label="Tocar para generar el código QR y fichar">
                <QrCode size={64} aria-hidden />
                <span>Toca aquí para fichar</span>
              </button>
            )}
          </div>

          <div style={{ textAlign: "center" }}>
            <p style={{ fontSize: "clamp(18px,3vmin,26px)", fontWeight: 700, letterSpacing: "-0.02em" }}>{qrActivo ? "Escanea con la cámara de tu móvil para fichar" : "Toca la pantalla y escanea el código con tu móvil"}</p>
            <p style={{ fontSize: "clamp(13px,2vmin,16px)", color: "var(--as-ink2)", marginTop: 4 }}>{qrActivo ? "El código caduca en 1 minuto y medio. Si caduca, vuelve a tocar la pantalla." : "Entrada, pausas y salida: siempre aquí."}</p>
          </div>

          {ultimos.length > 0 && (
            <ul style={{ listStyle: "none", display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center", maxWidth: 820 }} aria-label="Últimos fichajes">
              {ultimos.slice(0, 4).map((u) => {
                const I = ICONO[u.tipo] ?? LogIn;
                return (
                  <li key={u.id} style={{ background: "#fff", border: "1px solid var(--as-line)", borderRadius: 99, padding: "7px 16px 7px 8px", fontSize: 14, display: "flex", gap: 8, alignItems: "center" }}>
                    <span aria-hidden style={{ width: 26, height: 26, borderRadius: 99, background: COLOR[u.tipo] + "1a", color: COLOR[u.tipo], display: "inline-flex", alignItems: "center", justifyContent: "center" }}><I size={14} /></span>
                    <span><strong>{u.nombre}</strong> · {ETIQUETA_EVENTO[u.tipo].toLowerCase()} <span className="as-num">{u.hora}</span></span>
                  </li>
                );
              })}
            </ul>
          )}

          {fuera && <p role="status" style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "#f4f4f6e6", color: "#16213a", fontSize: 22, fontWeight: 700, textAlign: "center", padding: 24, zIndex: 20 }}>Fuera de horario. El fichaje vuelve a abrirse a las {HORARIO_TEXTO.slice(0, 5)}.</p>}
          {sinRed && <p role="alert" style={{ position: "absolute", bottom: 16, left: 0, right: 0, textAlign: "center", color: "#9d0c24", fontSize: 14, display: "flex", gap: 8, justifyContent: "center", alignItems: "center" }}><WifiOff size={16} aria-hidden />Sin conexión con el servidor. Reintentando…</p>}
          <p style={{ position: "absolute", bottom: 10, right: 16, fontSize: 11, color: "#b4b8c4" }}>{nombre}</p>

          {aviso && (() => {
            const I = ICONO[aviso.tipo] ?? LogIn;
            return (
              <div role="status" className="ki-exito" style={{ background: COLOR[aviso.tipo] }}>
                <span aria-hidden style={{ width: 120, height: 120, borderRadius: 99, background: "#ffffff26", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><I size={60} /></span>
                <p style={{ fontSize: "clamp(36px,8vmin,72px)", fontWeight: 800, letterSpacing: "-0.04em", lineHeight: 1.05 }}>{aviso.nombre}</p>
                <p style={{ fontSize: "clamp(22px,4vmin,38px)", fontWeight: 600 }}>{ETIQUETA_EVENTO[aviso.tipo]} · <span className="as-num">{aviso.hora}</span></p>
              </div>
            );
          })()}
        </main>
      )}
    </Contenedor>
  );
}
