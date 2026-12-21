"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Una sola conexión de eventos por pestaña, compartida entre el menú y el chat.
 * Si la conexión funciona, el resto de consultas periódicas se espacian mucho (la base de datos puede dormir).
 * Si no llegan ni los latidos del servidor (proxy que retiene datos, red caída), se vuelve al sondeo rápido.
 */
type Ev = { convId: string; tipo: string };
const suscriptores = new Set<(e: Ev) => void>();
const oyentesEstado = new Set<(c: boolean) => void>();
let es: EventSource | null = null;
let vigilante: ReturnType<typeof setInterval> | null = null;
let ultimo = 0;
let conectado = false;

function fijar(c: boolean) { if (c !== conectado) { conectado = c; oyentesEstado.forEach((f) => f(c)); } }

function abrir() {
  es?.close();
  ultimo = Date.now();
  es = new EventSource("/api/chat/eventos");
  const vivo = () => { ultimo = Date.now(); fijar(true); };
  es.addEventListener("hola", vivo);
  es.addEventListener("ping", vivo);
  es.addEventListener("chat", (ev) => { vivo(); try { const d = JSON.parse((ev as MessageEvent).data) as Ev; suscriptores.forEach((f) => f(d)); } catch { /* evento ilegible */ } });
  es.onerror = () => fijar(false);
}

function iniciar() {
  if (es || typeof window === "undefined" || typeof EventSource === "undefined") return;
  abrir();
  vigilante = setInterval(() => { if (Date.now() - ultimo > 70_000) { fijar(false); abrir(); } }, 20_000);
}

function parar() {
  if (suscriptores.size || oyentesEstado.size) return;
  es?.close(); es = null;
  if (vigilante) clearInterval(vigilante);
  vigilante = null; conectado = false;
}

/** Llama a `alEvento` cuando alguien escribe en una conversación que me afecta. Devuelve si hay conexión en vivo. */
export function useChatEventos(alEvento: (e: Ev) => void): boolean {
  const cb = useRef(alEvento);
  cb.current = alEvento;
  const [vivo, setVivo] = useState(conectado);
  useEffect(() => {
    const f = (e: Ev) => cb.current(e);
    suscriptores.add(f); oyentesEstado.add(setVivo);
    iniciar(); setVivo(conectado);
    return () => { suscriptores.delete(f); oyentesEstado.delete(setVivo); parar(); };
  }, []);
  return vivo;
}
