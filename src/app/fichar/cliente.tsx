"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { startAuthentication, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { api, ETIQUETA_EVENTO, rojo } from "../asistencia/_ui";

type Opciones = { opciones: any; estado: string; acciones: string[]; pausas: { id: string; nombre: string; retribuida: boolean }[]; expiraEn: string };
type Fase = "cargando" | "sin_qr" | "listo" | "verificando" | "hecho" | "error";

const TEXTO_ESTADO: Record<string, string> = { fuera: "Fuera de jornada", trabajando: "Trabajando", en_pausa: "En pausa" };
const ICONO: Record<string, string> = { entrada: "→", salida: "←", pausa_inicio: "⏸", pausa_fin: "▶" };
const COLOR: Record<string, string> = { entrada: "#16a34a", salida: rojo, pausa_inicio: "#d97706", pausa_fin: "#16a34a" };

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
    } catch (e: any) {
      const cancelado = e?.name === "NotAllowedError";
      setError({ texto: cancelado ? "No se completó la verificación del móvil. Vuelve a escanear el QR e inténtalo de nuevo." : e.message, codigo: e.codigo });
      setFase("error");
    }
  }

  return (
    <main style={{ minHeight: "100vh", background: "#f4f4f6", display: "flex", justifyContent: "center", padding: "28px 18px" }}>
      <div style={{ width: "100%", maxWidth: 460 }}>
        <p style={{ fontFamily: "var(--font-playfair)", fontWeight: 700, fontSize: 18 }}>MultiTravel <span style={{ color: rojo, fontFamily: "inherit" }}>Cherry Matute</span></p>

        <div style={{ background: "#fff", border: "1px solid #ebebeb", borderRadius: 22, padding: 26, marginTop: 18, boxShadow: "0 8px 30px rgba(0,0,0,0.05)" }}>
          {fase === "cargando" && <p role="status" style={{ color: "#6b7280" }}>Comprobando el QR…</p>}

          {fase === "sin_qr" && (
            <>
              <h1 style={{ fontFamily: "var(--font-playfair)", fontSize: 24 }}>Hola, {nombre}</h1>
              <p style={{ color: "#4b5563", marginTop: 10, lineHeight: 1.5 }}>Para fichar, abre la cámara del móvil y apunta al QR que muestra la tablet de la oficina. Esta página se abrirá sola.</p>
              <Link href="/asistencia" style={{ display: "inline-block", marginTop: 18, color: rojo, fontWeight: 600 }}>Ir a mi asistencia</Link>
            </>
          )}

          {fase === "listo" && datos && (
            <>
              <h1 style={{ fontFamily: "var(--font-playfair)", fontSize: 24 }}>Hola, {nombre}</h1>
              <p style={{ color: "#4b5563", marginTop: 6 }}>Ahora mismo: <strong>{TEXTO_ESTADO[datos.estado]}</strong></p>

              {datos.acciones.includes("pausa_inicio") && datos.pausas.length > 0 && (
                <label style={{ display: "block", marginTop: 16, fontSize: 12, fontWeight: 600, color: "#4b5563" }}>
                  Tipo de pausa, si vas a hacer una
                  <select value={pausaId} onChange={(e) => setPausaId(e.target.value)}
                    style={{ display: "block", width: "100%", marginTop: 5, padding: "11px 12px", borderRadius: 10, border: "1.5px solid #e0e0e8", fontSize: 15, fontFamily: "inherit" }}>
                    {datos.pausas.map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.retribuida ? " (retribuida)" : ""}</option>)}
                  </select>
                </label>
              )}

              <div style={{ display: "grid", gap: 10, marginTop: 18 }}>
                {datos.acciones.map((a) => (
                  <button key={a} onClick={() => fichar(a)} disabled={a === "pausa_inicio" && !pausaId}
                    style={{ background: COLOR[a], color: "#fff", border: "none", borderRadius: 16, padding: "20px 18px", fontSize: 19, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", display: "flex", alignItems: "center", gap: 12, justifyContent: "center" }}>
                    <span aria-hidden>{ICONO[a]}</span>{ETIQUETA_EVENTO[a]}
                  </button>
                ))}
              </div>
              <p style={{ marginTop: 16, fontSize: 12, color: segundos <= 8 ? rojo : "#9ca3af", textAlign: "center" }} aria-live="polite">
                {segundos > 0 ? `Este QR vale ${segundos} s más. Pulsa y confirma con tu huella, cara o PIN.` : "Este QR ha caducado. Escanea el nuevo de la tablet."}
              </p>
            </>
          )}

          {fase === "verificando" && <p role="status" style={{ fontSize: 17, fontWeight: 600 }}>Confirma con la huella, la cara o el PIN del móvil…</p>}

          {fase === "hecho" && hecho && (
            <div role="status" style={{ textAlign: "center", padding: "10px 0" }}>
              <div aria-hidden style={{ width: 76, height: 76, borderRadius: 99, background: "#16a34a", color: "#fff", fontSize: 40, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}>✓</div>
              <h1 style={{ fontFamily: "var(--font-playfair)", fontSize: 26 }}>{ETIQUETA_EVENTO[hecho.tipo]} registrada</h1>
              <p style={{ fontSize: 40, fontWeight: 800, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>{hecho.hora}</p>
              <Link href="/asistencia" style={{ display: "inline-block", marginTop: 18, color: rojo, fontWeight: 600 }}>Ver mi jornada</Link>
            </div>
          )}

          {fase === "error" && error && (
            <div role="alert">
              <h1 style={{ fontFamily: "var(--font-playfair)", fontSize: 22 }}>No se ha podido fichar</h1>
              <p style={{ color: "#991b1b", marginTop: 10, lineHeight: 1.5 }}>{error.texto}</p>
              {error.codigo === "dispositivo_invalido" && (
                <Link href="/asistencia?tab=dispositivos" style={{ display: "inline-block", marginTop: 16, background: rojo, color: "#fff", padding: "12px 18px", borderRadius: 12, fontWeight: 700 }}>
                  Registrar este móvil
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
