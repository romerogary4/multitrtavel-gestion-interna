"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { startAuthentication, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { Coffee, LogIn, LogOut, Play, QrCode, ShieldAlert, Smartphone } from "lucide-react";
import { api, Contenedor, ETIQUETA_EVENTO, rojo } from "../asistencia/_ui";

type Opciones = { opciones: any; estado: string; acciones: string[]; pausas: { id: string; nombre: string; retribuida: boolean }[]; expiraEn: string };
type Fase = "cargando" | "sin_qr" | "listo" | "verificando" | "hecho" | "error";

const TEXTO_ESTADO: Record<string, string> = { fuera: "Fuera de jornada", trabajando: "Trabajando", en_pausa: "En pausa" };
const ICONO: Record<string, typeof LogIn> = { entrada: LogIn, salida: LogOut, pausa_inicio: Coffee, pausa_fin: Play };
const COLOR: Record<string, string> = { entrada: "#138a5b", salida: "#c8102e", pausa_inicio: "#c47a0a", pausa_fin: "#138a5b" };
const MENSAJE_FINAL: Record<string, { titulo: string; detalle: string; siguiente: string }> = {
  entrada: { titulo: "Entrada registrada", detalle: "Que tengas una buena jornada.", siguiente: "Para una pausa o para terminar, vuelve a escanear el QR de la tablet." },
  salida: { titulo: "Salida registrada", detalle: "Gracias por tu trabajo de hoy. ¡Hasta pronto!", siguiente: "Tu jornada de hoy ya está cerrada." },
  pausa_inicio: { titulo: "Pausa registrada", detalle: "Disfruta del descanso.", siguiente: "Al volver, escanea el QR y elige «Fin de pausa»." },
  pausa_fin: { titulo: "Vuelta de la pausa registrada", detalle: "Bienvenida de nuevo.", siguiente: "Para terminar la jornada, escanea el QR y elige «Salida»." },
};

export function Fichar({ nombre }: { nombre: string }) {
  const [fase, setFase] = useState<Fase>("cargando");
  const [datos, setDatos] = useState<Opciones | null>(null);
  const [error, setError] = useState<{ texto: string; codigo?: string } | null>(null);
  const [pausaId, setPausaId] = useState("");
  const [hecho, setHecho] = useState<{ tipo: string; hora: string } | null>(null);
  const [segundos, setSegundos] = useState(0);
  const token = useRef<string>("");

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("t") ?? "";
    token.current = t;
    // El token no debe quedarse en el historial ni en la barra de direcciones.
    window.history.replaceState(null, "", "/fichar");
    if (!t) { setFase("sin_qr"); return; }
    if (!browserSupportsWebAuthn()) {
      setError({ texto: "Este navegador no permite usar huella, cara o PIN. Abre la página con Safari o Chrome actualizados." });
      setFase("error"); return;
    }
    api<Opciones>("/api/asistencia/fichar/opciones", { method: "POST", json: { token: t } })
      .then((d) => { setDatos(d); setPausaId(d.pausas[0]?.id ?? ""); setFase("listo"); })
      .catch((e) => { setError({ texto: e.message, codigo: e.codigo }); setFase("error"); });
  }, []);

  useEffect(() => {
    if (fase !== "listo" || !datos) return;
    const f = () => setSegundos(Math.max(0, Math.ceil((new Date(datos.expiraEn).getTime() - Date.now()) / 1000)));
    f();
    const id = setInterval(f, 500);
    return () => clearInterval(id);
  }, [fase, datos]);

  async function fichar(accion: string) {
    if (!datos) return;
    setFase("verificando"); setError(null);
    try {
      const respuesta = await startAuthentication({ optionsJSON: datos.opciones });
      const r = await api<{ tipo: string; hora: string }>("/api/asistencia/fichar", {
        method: "POST", json: { token: token.current, accion, tipoPausaId: accion === "pausa_inicio" ? pausaId : undefined, respuesta },
      });
      setHecho(r); setFase("hecho");
      if (navigator.vibrate) navigator.vibrate(60);
    } catch (e: any) {
      const cancelado = e?.name === "NotAllowedError";
      setError({ texto: cancelado ? "No se completó la verificación. Si el móvil dijo que no tiene ninguna llave de acceso guardada, es que este móvil (o este navegador) aún no está registrado: regístralo y espera a que el administrador lo apruebe. Si solo cancelaste, vuelve a escanear el QR." : e.message, codigo: cancelado ? "dispositivo_invalido" : e.codigo });
      setFase("error");
    }
  }

  const fin = hecho ? MENSAJE_FINAL[hecho.tipo] : null;
  const caducado = fase === "listo" && segundos <= 0;

  return (
    <Contenedor>
      <style>{`
        .fi-pagina{min-height:100dvh;background:#f4f4f6;display:flex;justify-content:center;padding:calc(env(safe-area-inset-top) + 20px) 16px calc(env(safe-area-inset-bottom) + 24px)}
        .fi-marca{font-weight:800;letter-spacing:-0.03em;font-size:17px;display:flex;align-items:center;gap:8px}
        .fi-pase{background:#fff;border:1px solid var(--as-line);border-radius:28px;overflow:hidden;box-shadow:0 20px 60px #12141a14;margin-top:16px}
        .fi-cab{background:var(--as-navy);color:#fff;padding:22px 24px 20px}
        .fi-cuerpo{padding:24px;position:relative}
        .fi-cuerpo::before,.fi-cuerpo::after{content:"";position:absolute;top:-13px;width:26px;height:26px;border-radius:99px;background:#f4f4f6;border:0}
        .fi-cuerpo::before{left:-13px}.fi-cuerpo::after{right:-13px}
        .fi-perf{border-top:2px dashed #e3e5ec;margin:0 14px}
        .fi-accion{width:100%;min-height:72px;border:none;border-radius:20px;color:#fff;font:700 19px var(--font-inter),system-ui,sans-serif;display:flex;align-items:center;justify-content:center;gap:12px;cursor:pointer;transition:transform .12s,filter .15s;box-shadow:0 10px 24px #12141a22}
        .fi-accion:hover:not(:disabled){filter:brightness(1.07)}
        .fi-accion:active:not(:disabled){transform:scale(.985)}
        .fi-accion:disabled{opacity:.5}
        .fi-accion:focus-visible{outline:4px solid #12141a55;outline-offset:3px}
        .fi-check{stroke-dasharray:60;stroke-dashoffset:60;animation:fi-dibuja .6s .15s ease-out forwards}
        @keyframes fi-dibuja{to{stroke-dashoffset:0}}
        @keyframes fi-escala{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}
        .fi-sello{animation:fi-escala .4s cubic-bezier(.2,1.4,.4,1) both}
        @media (prefers-reduced-motion:reduce){.fi-check{animation:none;stroke-dashoffset:0}.fi-sello{animation:none}}
      `}</style>
      <main className="fi-pagina">
        <div style={{ width: "100%", maxWidth: 460 }}>
          <p className="fi-marca"><span aria-hidden style={{ width: 10, height: 10, borderRadius: 99, background: rojo }} />MultiTravel <span style={{ color: rojo }}>Cherry Matute</span></p>

          <div className="fi-pase as-entra">
            <div className="fi-cab">
              <p style={{ fontSize: 12, color: "#ffffffb0", fontWeight: 600 }}>Fichaje · pase de jornada</p>
              <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-0.035em", marginTop: 4 }}>
                {fase === "hecho" && fin ? fin.titulo : `Hola, ${nombre}`}
              </h1>
              {fase === "listo" && datos && <p style={{ fontSize: 14, color: "#ffffffc7", marginTop: 4 }}>Ahora mismo: <strong style={{ color: "#fff" }}>{TEXTO_ESTADO[datos.estado]}</strong></p>}
            </div>

            <div className="fi-cuerpo">
              {fase === "cargando" && <p role="status" style={{ color: "var(--as-ink2)", textAlign: "center", padding: "20px 0" }}>Comprobando el QR…</p>}

              {fase === "sin_qr" && (
                <div style={{ textAlign: "center", padding: "8px 0" }}>
                  <span aria-hidden style={{ width: 64, height: 64, borderRadius: 20, background: "#f1f2f6", display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 14 }}><QrCode size={30} /></span>
                  <p style={{ color: "var(--as-ink2)", lineHeight: 1.55, fontSize: 15 }}>Para fichar, abre la cámara del móvil y apunta al QR de la tablet de la oficina. Esta página se abrirá sola.</p>
                  <Link href="/asistencia" className="as-btn as-btn-suave" style={{ marginTop: 20 }}>Ir a mi asistencia</Link>
                </div>
              )}

              {fase === "listo" && datos && (
                <>
                  {datos.acciones.includes("pausa_inicio") && datos.pausas.length > 0 && (
                    <label style={{ display: "block", marginBottom: 16, fontSize: 12.5, fontWeight: 600, color: "var(--as-ink2)" }}>
                      Tipo de pausa, si vas a hacer una
                      <select value={pausaId} onChange={(e) => setPausaId(e.target.value)} style={{ marginTop: 6, minHeight: 48, fontSize: 16 }}>
                        {datos.pausas.map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.retribuida ? " (retribuida)" : ""}</option>)}
                      </select>
                    </label>
                  )}
                  <div style={{ display: "grid", gap: 12 }}>
                    {datos.acciones.map((a) => {
                      const I = ICONO[a];
                      return (
                        <button key={a} className="fi-accion" onClick={() => fichar(a)} disabled={(a === "pausa_inicio" && !pausaId) || caducado} style={{ background: COLOR[a] }}>
                          <I size={26} aria-hidden />{ETIQUETA_EVENTO[a]}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ marginTop: 18 }} aria-live="polite">
                    <div style={{ height: 5, background: "#eef0f4", borderRadius: 99, overflow: "hidden" }} role="img" aria-label={`El QR vale ${segundos} segundos más`}>
                      <div style={{ width: `${Math.min(100, (segundos / 30) * 100)}%`, height: "100%", background: segundos <= 8 ? rojo : "#16213a", transition: "width .5s linear, background .3s" }} />
                    </div>
                    <p style={{ marginTop: 8, fontSize: 12.5, color: segundos <= 8 ? rojo : "var(--as-ink3)", textAlign: "center" }}>
                      {segundos > 0 ? `Este QR vale ${segundos} s más. Pulsa y confirma con tu huella, cara o PIN.` : "Este QR ha caducado. Escanea el nuevo de la tablet."}
                    </p>
                  </div>
                </>
              )}

              {fase === "verificando" && (
                <div role="status" style={{ textAlign: "center", padding: "16px 0" }}>
                  <span aria-hidden style={{ width: 64, height: 64, borderRadius: 20, background: "#eaf0fd", color: "#2456d6", display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 14 }}><Smartphone size={30} /></span>
                  <p style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em" }}>Confirma en tu móvil</p>
                  <p style={{ color: "var(--as-ink2)", marginTop: 6, fontSize: 14.5 }}>Usa tu huella, tu cara o tu PIN.</p>
                </div>
              )}

              {fase === "hecho" && hecho && fin && (
                <div role="status" style={{ textAlign: "center" }}>
                  <svg className="fi-sello" width="84" height="84" viewBox="0 0 84 84" aria-hidden style={{ margin: "0 auto 8px", display: "block" }}>
                    <circle cx="42" cy="42" r="40" fill={COLOR[hecho.tipo]} />
                    <path className="fi-check" d="M25 43l12 12 23-26" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <p className="as-num" style={{ fontSize: 56, fontWeight: 800, lineHeight: 1.05 }}>{hecho.hora}</p>
                  <p style={{ fontSize: 16, fontWeight: 600, marginTop: 6 }}>{fin.detalle}</p>
                  <div className="fi-perf" style={{ margin: "22px 0 16px" }} />
                  <p style={{ fontSize: 13.5, color: "var(--as-ink2)", lineHeight: 1.5 }}>{fin.siguiente}</p>
                  <Link href="/asistencia" className="as-btn as-btn-suave" style={{ marginTop: 16 }}>Ver mi jornada</Link>
                </div>
              )}

              {fase === "error" && error && (
                <div role="alert" style={{ textAlign: "center" }}>
                  <span aria-hidden style={{ width: 64, height: 64, borderRadius: 20, background: "#fdecee", color: rojo, display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 14 }}><ShieldAlert size={30} /></span>
                  <p style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em" }}>No se ha podido fichar</p>
                  <p style={{ color: "#9d0c24", marginTop: 8, lineHeight: 1.5, fontSize: 14.5 }}>{error.texto}</p>
                  {error.codigo === "dispositivo_invalido" && (
                    <Link href="/asistencia?tab=dispositivos" className="as-btn as-btn-primario" style={{ marginTop: 18 }}>Registrar este móvil</Link>
                  )}
                  {error.codigo !== "dispositivo_invalido" && (
                    <p style={{ fontSize: 13, color: "var(--as-ink3)", marginTop: 14 }}>Vuelve a escanear el QR de la tablet.</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </Contenedor>
  );
}
