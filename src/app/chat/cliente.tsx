"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Ban, Check, CheckCheck, Lock, MessageCircle, Pencil, Paperclip, Eye, FileText, Plus, Settings2, Sticker, ChevronUp, ChevronDown,  Reply, Search, Send, Smile, SmilePlus, Undo2, Users, X } from "lucide-react";
import { Avatar, Contenedor, api } from "../asistencia/_ui";
import { enHorario } from "@/lib/horario";
import { useChatEventos } from "./eventos";

type Conv = { id: string; tipo: "general" | "directo"; otroId: string | null; nombre: string; ultimoTexto: string | null; ultimoAutorYo: boolean; ultimoEn: string | null; noLeidos: number };
type Persona = { id: string; nombre: string; rol: string; image: string | null };
type Adj = { id: string; nombre: string; mime: string; bytes: number };
type Resultado = { id: string; convId: string; texto: string; creadoEn: string; autor: string; general: boolean };
type Msg = {
  sticker: string | null;
  gif: string | null; adjuntos: Adj[];
  id: string; autorId: string; autor: string; texto: string | null; creadoEn: string; editadoEn: string | null; retirado: boolean;
  responde: { id: string; autor: string; texto: string | null } | null;
  reacciones: Record<string, { n: number; yo: boolean }>;
};

const REACCIONES = ["👍", "❤️", "😂", "🎉", "🙏", "👀", "✅"];

const CATEGORIAS: { nombre: string; icono: string; emojis: string[] }[] = [
  { nombre: "Caras", icono: "😀", emojis: "😀 😃 😄 😁 😆 😅 😂 🤣 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😜 🤪 😎 🤓 🥳 😏 🤗 🤭 🤔 🫡 😐 🙄 😬 😴 🤤 😮‍💨 😢 😭 😤 😡 🥺 😱 🤯 🥵 🥶 🤒".split(" ") },
  { nombre: "Gestos", icono: "👍", emojis: "👍 👎 👏 🙌 🙏 🤝 💪 👌 🤞 ✌️ 🤟 🤘 👋 🫶 ☝️ 👉 👈 🤙 ✍️ 🫰 🤌 💅".split(" ") },
  { nombre: "Viajes", icono: "✈️", emojis: "✈️ 🛫 🛬 🧳 🌴 🏖️ 🏝️ ☀️ 🌅 🗺️ 🧭 🚢 🛳️ 🚆 🚗 🏨 🛎️ 🎫 🛂 📸 🌍 🗼 🗽 🏰 🍹 🍕 🍷 ⛱️ 🤿 🏔️".split(" ") },
  { nombre: "Fiesta", icono: "🎉", emojis: "🎉 🎊 🥂 🍾 🎈 🎁 🏆 🥇 🌟 ✨ 💥 🔥 🚀 💯 🎂 🎶 💃 🕺 🍀 🌈".split(" ") },
  { nombre: "Corazones", icono: "❤️", emojis: "❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💖 💕 💞 💘 😻 💌".split(" ") },
  { nombre: "Oficina", icono: "💼", emojis: "💼 📞 📱 💻 🖥️ 📄 📎 📅 ⏰ ✅ ❌ ⚠️ 💶 💳 🧾 📌 🔔 ☕ 🥐 🍽️".split(" ") },
];

const RAPIDAS = ["👍 Hecho", "✈️ ¡Venta cerrada!", "☕ ¿Café?", "🙏 Gracias", "🎉 ¡Enhorabuena!", "👀 Lo miro ahora"];

/** Mensaje de solo emojis (hasta 3): se muestra grande y sin burbuja. */
const soloEmojis = (t: string | null) => {
  if (!t) return false;
  const x = t.replace(/\s/g, "");
  if (!x || /[\p{L}\p{N}]/u.test(x)) return false;
  return [...new Intl.Segmenter("es", { granularity: "grapheme" }).segment(x)].length <= 3;
};

const TZ = "Europe/Madrid";
const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-ES", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const diaClave = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: TZ });
function etiquetaDia(iso: string) {
  const k = diaClave(iso);
  const hoy = diaClave(new Date().toISOString());
  const ayer = diaClave(new Date(Date.now() - 864e5).toISOString());
  if (k === hoy) return "Hoy";
  if (k === ayer) return "Ayer";
  return new Date(iso).toLocaleDateString("es-ES", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
}
function breve(iso: string | null) {
  if (!iso) return "";
  const k = diaClave(iso);
  if (k === diaClave(new Date().toISOString())) return hora(iso);
  if (k === diaClave(new Date(Date.now() - 864e5).toISOString())) return "Ayer";
  return new Date(iso).toLocaleDateString("es-ES", { timeZone: TZ, day: "2-digit", month: "2-digit" });
}

export function Chat({ inicial = null }: { inicial?: string | null }) {
  const [datos, setDatos] = useState<{ yo: string; admin: boolean; conversaciones: Conv[]; equipo: Persona[]; supervision: { id: string; nombre: string; ultimoTexto: string | null; ultimoEn: string | null }[] } | null>(null);
  const [resultados, setResultados] = useState<Resultado[]>([]);
  const [errorLista, setErrorLista] = useState<string | null>(null);
  const [activa, setActiva] = useState<string | null>(inicial);
  const [buscar, setBuscar] = useState("");
  const [vista, setVista] = useState<"lista" | "hilo">(inicial ? "hilo" : "lista");

  const cargarLista = useCallback(async () => {
    try { setDatos(await api("/api/chat/conversaciones")); setErrorLista(null); }
    catch (e: any) { setErrorLista(e?.message ?? "No se pudo cargar el chat"); }
  }, []);

  const listaRef = useRef(cargarLista);
  listaRef.current = cargarLista;
  const enVivo = useChatEventos(() => listaRef.current());
  useEffect(() => {
    cargarLista();
    const t = setInterval(() => { if (!document.hidden && enHorario()) cargarLista(); }, enVivo ? 300_000 : 8000);
    const v = () => { if (!document.hidden) cargarLista(); };
    document.addEventListener("visibilitychange", v);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", v); };
  }, [cargarLista, enVivo]);

  // Al abrir por primera vez en pantallas anchas, entra directo al canal general.
  useEffect(() => {
    if (datos && !activa && typeof window !== "undefined" && window.innerWidth > 820) {
      const g = datos.conversaciones.find((c) => c.tipo === "general");
      if (g) setActiva(g.id);
    }
  }, [datos, activa]);

  useEffect(() => {
    const t = buscar.trim();
    if (t.length < 2) { setResultados([]); return; }
    const h = setTimeout(() => { api<{ resultados: Resultado[] }>(`/api/chat/buscar?q=${encodeURIComponent(t)}`).then((r) => setResultados(r.resultados)).catch(() => setResultados([])); }, 300);
    return () => clearTimeout(h);
  }, [buscar]);

  async function abrirDirecto(p: Persona) {
    try {
      const r = await api<{ id: string }>("/api/chat/conversaciones", { method: "POST", json: { conUserId: p.id } });
      await cargarLista();
      setActiva(r.id); setVista("hilo");
    } catch { /* se mantiene la lista */ }
  }

  const convPropia = datos?.conversaciones.find((c) => c.id === activa) ?? null;
  const sup = datos?.supervision.find((c) => c.id === activa) ?? null;
  const conv: (Conv & { lectura?: boolean }) | null = convPropia ?? (sup ? { id: sup.id, tipo: "directo", otroId: null, nombre: sup.nombre, ultimoTexto: null, ultimoAutorYo: false, ultimoEn: null, noLeidos: 0, lectura: true } : null);
  const q = buscar.trim().toLowerCase();
  const conversaciones = useMemo(() => {
    const l = (datos?.conversaciones ?? []).filter((c) => !q || c.nombre.toLowerCase().includes(q));
    return l.sort((a, b) => (a.tipo === "general" ? -1 : b.tipo === "general" ? 1 : (b.ultimoEn ?? "").localeCompare(a.ultimoEn ?? "")));
  }, [datos, q]);
  const sinChat = useMemo(() => {
    const con = new Set((datos?.conversaciones ?? []).map((c) => c.otroId));
    return (datos?.equipo ?? []).filter((p) => !con.has(p.id) && (!q || p.nombre.toLowerCase().includes(q)));
  }, [datos, q]);

  return (
    <Contenedor>
      <style>{CSS}</style>
      <div className="ch" data-vista={vista}>
        <aside className="ch-lista" aria-label="Conversaciones">
          <div className="ch-cab">
            <h1>Chat interno</h1>
            <p><Lock size={13} aria-hidden /> Los mensajes se conservan siempre</p>
            <label className="ch-busca">
              <Search size={16} aria-hidden />
              <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar persona o chat" aria-label="Buscar persona o chat" />
            </label>
          </div>
          <div className="ch-scroll">
            {errorLista && !datos && <p className="ch-vacio">{errorLista}</p>}
            {!datos && !errorLista && <p className="ch-vacio">Cargando…</p>}
            {conversaciones.map((c) => (
              <button key={c.id} className="ch-item" aria-current={c.id === activa} onClick={() => { setActiva(c.id); setVista("hilo"); }}>
                {c.tipo === "general" ? <span className="ch-av-general"><Users size={20} aria-hidden /></span> : <Avatar nombre={c.nombre} tam={44} />}
                <span className="ch-item-txt">
                  <span className="ch-item-fila"><b>{c.nombre}</b><time>{breve(c.ultimoEn)}</time></span>
                  <span className="ch-item-fila">
                    <span className="ch-prev">{c.ultimoTexto ? `${c.ultimoAutorYo ? "Tú: " : ""}${c.ultimoTexto}` : "Aún no hay mensajes"}</span>
                    {c.noLeidos > 0 && <span className="ch-nl" aria-label={`${c.noLeidos} sin leer`}>{c.noLeidos > 99 ? "99+" : c.noLeidos}</span>}
                  </span>
                </span>
              </button>
            ))}
            {resultados.length > 0 && <p className="ch-sec">Mensajes que coinciden</p>}
            {resultados.map((r) => (
              <button key={r.id} className="ch-item" onClick={() => { setActiva(r.convId); setVista("hilo"); }}>
                <span className="ch-av-general ch-av-busca"><Search size={18} aria-hidden /></span>
                <span className="ch-item-txt">
                  <span className="ch-item-fila"><b>{r.autor}</b><time>{breve(r.creadoEn)}</time></span>
                  <span className="ch-prev">{r.texto}</span>
                </span>
              </button>
            ))}
            {sinChat.length > 0 && <p className="ch-sec">Empezar una conversación</p>}
            {sinChat.map((p) => (
              <button key={p.id} className="ch-item" onClick={() => abrirDirecto(p)}>
                <Avatar nombre={p.nombre} tam={44} />
                <span className="ch-item-txt">
                  <span className="ch-item-fila"><b>{p.nombre}</b></span>
                  <span className="ch-prev">{p.rol === "administrador" ? "Administración" : "Agente"}</span>
                </span>
              </button>
            ))}
            {(datos?.supervision.length ?? 0) > 0 && (
              <>
                <p className="ch-sec"><Eye size={13} aria-hidden /> Supervisión · solo lectura</p>
                {datos!.supervision.filter((c) => !q || c.nombre.toLowerCase().includes(q)).map((c) => (
                  <button key={c.id} className="ch-item" aria-current={c.id === activa} onClick={() => { setActiva(c.id); setVista("hilo"); }}>
                    <span className="ch-av-general ch-av-sup"><Eye size={19} aria-hidden /></span>
                    <span className="ch-item-txt">
                      <span className="ch-item-fila"><b>{c.nombre}</b><time>{breve(c.ultimoEn)}</time></span>
                      <span className="ch-prev">{c.ultimoTexto ?? "Aún no hay mensajes"}</span>
                    </span>
                  </button>
                ))}
              </>
            )}
          </div>
        </aside>

        <section className="ch-hilo" aria-label="Conversación">
          {conv && datos ? (
            <Hilo key={conv.id} conv={conv} lectura={!!conv.lectura} admin={datos.admin} yo={datos.yo} onAtras={() => setVista("lista")} onCambio={cargarLista} />
          ) : (
            <div className="ch-nada">
              <span className="ch-nada-ico"><MessageCircle size={34} aria-hidden /></span>
              <h2>Elige una conversación</h2>
              <p>Habla con todo el equipo o con una persona. Nada de lo que escribas se borra.</p>
            </div>
          )}
        </section>
      </div>
    </Contenedor>
  );
}

function Hilo({ conv, lectura, admin, yo, onAtras, onCambio }: { conv: Conv; lectura: boolean; admin: boolean; yo: string; onAtras: () => void; onCambio: () => void }) {
  const [mensajes, setMensajes] = useState<Msg[]>([]);
  const [antiguos, setAntiguos] = useState<Msg[]>([]);
  const [hayMas, setHayMas] = useState(false);
  const [otroLeido, setOtroLeido] = useState<string | null>(null);
  const [cargado, setCargado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [respondiendo, setRespondiendo] = useState<Msg | null>(null);
  const [editando, setEditando] = useState<Msg | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [reaccionando, setReaccionando] = useState<string | null>(null);
  const [retirando, setRetirando] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [picker, setPicker] = useState(false);
  const [rapidas, setRapidas] = useState<string[]>(RAPIDAS);
  const [editorRapidas, setEditorRapidas] = useState(false);
  const [stk, setStk] = useState<{ abierto: boolean; lista: { id: string; nombre: string; autor: string; mio: boolean }[]; cargando: boolean }>({ abierto: false, lista: [], cargando: false });
  const [estudio, setEstudio] = useState(false);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [gifs, setGifs] = useState<{ activo: boolean; abierto: boolean; q: string; lista: { id: string; url: string; titulo: string }[]; cargando: boolean; error: string | null }>({ activo: false, abierto: false, q: "", lista: [], cargando: false, error: null });
  const inputArchivo = useRef<HTMLInputElement>(null);
  const conocidos = useRef<Set<string> | null>(null);
  const [cat, setCat] = useState(0);
  const [fiesta, setFiesta] = useState(0);
  const fin = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const pegado = useRef(true);
  const ultimoVisto = useRef<string>("");

  const primera = useRef(true);
  const cargar = useCallback(async () => {
    try {
      const poll = primera.current ? "" : "&poll=1";
      primera.current = false;
      const r = await api<{ mensajes: Msg[]; hayMas: boolean; otroLeidoHasta: string | null }>(`/api/chat/mensajes?conv=${conv.id}${poll}`);
      setMensajes(r.mensajes); setOtroLeido(r.otroLeidoHasta); setError(null);
      setHayMas((h) => (cargado ? h : r.hayMas));
      setCargado(true);
    } catch (e: any) { setError(e?.message ?? "No se pudieron cargar los mensajes"); setCargado(true); }
  }, [conv.id, cargado]);

  const cargarRef = useRef(cargar);
  cargarRef.current = cargar;
  const enVivo = useChatEventos((e) => { if (e.convId === conv.id) cargarRef.current(); });
  useEffect(() => {
    cargar();
    const t = setInterval(() => { if (!document.hidden && enHorario()) cargar(); }, enVivo ? 300_000 : (lectura ? 8000 : 4000));
    const v = () => { if (!document.hidden) cargar(); };
    document.addEventListener("visibilitychange", v);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", v); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv.id, enVivo]);

  useEffect(() => {
    if (lectura) return;
    api<{ activo: boolean }>("/api/chat/gifs").then((r) => setGifs((g) => ({ ...g, activo: r.activo }))).catch(() => {});
    api<{ rapidas: { texto: string }[] }>("/api/chat/rapidas").then((r) => { if (r.rapidas.length) setRapidas(r.rapidas.map((x) => x.texto)); }).catch(() => {});
  }, [lectura]);
  const cargarStickers = useCallback(async () => {
    setStk((x) => ({ ...x, cargando: true }));
    try { const r = await api<{ stickers: any[] }>("/api/chat/stickers"); setStk((x) => ({ ...x, lista: r.stickers, cargando: false })); }
    catch { setStk((x) => ({ ...x, cargando: false })); }
  }, []);
  useEffect(() => { if (stk.abierto || !lectura) cargarStickers(); }, [stk.abierto, lectura, cargarStickers]);
  const misStickers = useMemo(() => new Set(stk.lista.map((x) => x.id)), [stk.lista]);
  useEffect(() => {
    if (!gifs.abierto) return;
    setGifs((g) => ({ ...g, cargando: true }));
    const h = setTimeout(() => {
      api<{ gifs: { id: string; url: string; titulo: string }[]; error?: string }>(`/api/chat/gifs?q=${encodeURIComponent(gifs.q)}`)
        .then((r) => setGifs((g) => ({ ...g, lista: r.gifs, cargando: false, error: r.error ?? null }))).catch(() => setGifs((g) => ({ ...g, cargando: false, error: "No se pudo contactar con el servidor" })));
    }, gifs.q ? 350 : 0);
    return () => clearTimeout(h);
  }, [gifs.abierto, gifs.q]);

  const todos = useMemo(() => {
    const m = new Map<string, Msg>();
    for (const x of antiguos) m.set(x.id, x);
    for (const x of mensajes) m.set(x.id, x);
    return [...m.values()].sort((a, b) => a.creadoEn.localeCompare(b.creadoEn));
  }, [antiguos, mensajes]);

  // Marcar como leído cuando llegan mensajes ajenos con la pestaña visible.
  useEffect(() => {
    const ult = todos[todos.length - 1];
    if (!ult || document.hidden || lectura) return;
    if (ult.id === ultimoVisto.current) return;
    ultimoVisto.current = ult.id;
    api("/api/chat/leer", { method: "POST", json: { conv: conv.id } }).then(onCambio).catch(() => {});
  }, [todos, conv.id, onCambio]);

  // Mantener el final a la vista si la persona ya estaba abajo.
  useEffect(() => { if (pegado.current) fin.current?.scrollIntoView({ block: "end" }); }, [todos.length, cargado]);

  function alScroll() {
    const c = caja.current; if (!c) return;
    pegado.current = c.scrollHeight - c.scrollTop - c.clientHeight < 120;
  }

  async function masAntiguos() {
    const primero = todos[0]; if (!primero) return;
    const alto = caja.current?.scrollHeight ?? 0;
    pegado.current = false;
    try {
      const r = await api<{ mensajes: Msg[]; hayMas: boolean }>(`/api/chat/mensajes?conv=${conv.id}&antes=${encodeURIComponent(primero.creadoEn)}`);
      setAntiguos((a) => [...r.mensajes, ...a]); setHayMas(r.hayMas);
      requestAnimationFrame(() => { if (caja.current) caja.current.scrollTop = caja.current.scrollHeight - alto; });
    } catch (e: any) { setError(e?.message ?? "No se pudieron cargar los anteriores"); }
  }

  async function enviar() {
    const t = texto.trim();
    if ((!t && !archivos.length) || enviando) return;
    setEnviando(true);
    try {
      if (editando) {
        await api(`/api/chat/mensajes/${editando.id}`, { method: "PATCH", json: { texto: t } });
        setEditando(null);
      } else if (archivos.length) {
        const fd = new FormData();
        fd.set("conv", conv.id); fd.set("texto", t); if (respondiendo) fd.set("respondeA", respondiendo.id);
        archivos.forEach((f) => fd.append("archivo", f));
        await api("/api/chat/adjuntos", { method: "POST", body: fd });
        setArchivos([]); setRespondiendo(null); pegado.current = true;
      } else {
        await api("/api/chat/mensajes", { method: "POST", json: { conv: conv.id, texto: t, respondeA: respondiendo?.id ?? null } });
        if (/🎉|🥳|🎊|enhorabuena|felicidades|venta cerrada/i.test(t)) setFiesta((n) => n + 1);
        setRespondiendo(null); pegado.current = true;
      }
      setTexto(""); setError(null);
      if (area.current) area.current.style.height = "auto";
      await cargar(); onCambio();
    } catch (e: any) { setError(e?.message ?? "No se pudo enviar. Tu texto sigue aquí; vuelve a intentarlo."); }
    finally { setEnviando(false); area.current?.focus(); }
  }

  async function enviarSticker(id: string) {
    setStk((x) => ({ ...x, abierto: false }));
    try {
      await api("/api/chat/mensajes", { method: "POST", json: { conv: conv.id, texto: "", stickerId: id, respondeA: respondiendo?.id ?? null } });
      setRespondiendo(null); pegado.current = true; await cargar(); onCambio();
    } catch (e: any) { setError(e?.message ?? "No se pudo enviar el sticker"); }
  }

  async function ocultarSticker(id: string) {
    try { await api(`/api/chat/stickers/${id}`, { method: "PATCH", json: { activo: false } }); await cargarStickers(); } catch (e: any) { setError(e?.message ?? "No se pudo quitar"); }
  }

  async function guardarSticker(id: string) {
    try { await api(`/api/chat/stickers/${id}`, { method: "PATCH", json: { activo: true } }); await cargarStickers(); setError(null); }
    catch (e: any) { setError(e?.message ?? "No se pudo guardar el sticker"); }
  }

  async function enviarGif(url: string) {
    setGifs((g) => ({ ...g, abierto: false, q: "" }));
    try {
      await api("/api/chat/mensajes", { method: "POST", json: { conv: conv.id, texto: "", gifUrl: url, respondeA: respondiendo?.id ?? null } });
      setRespondiendo(null); pegado.current = true; await cargar(); onCambio();
    } catch (e: any) { setError(e?.message ?? "No se pudo enviar el GIF"); }
  }

  /** Reduce las fotos (máx. 1600 px, JPEG) para ahorrar espacio en el servidor. Los GIF y PDF no se tocan. */
  async function comprimir(f: File): Promise<File> {
    if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 200 * 1024) return f;
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      const g = c.getContext("2d"); if (!g) return f;
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
      const blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
      if (!blob || blob.size >= f.size) return f;
      return new File([blob], f.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
    } catch { return f; }
  }

  async function añadirArchivos(lista: FileList | File[] | null) {
    if (!lista) return;
    const todos = [...lista];
    const validos = todos.filter((f) => /^(image\/(jpeg|png|webp|gif)|application\/pdf)$/.test(f.type));
    if (validos.length < todos.length) setError("Solo se admiten fotos (JPG, PNG, WebP, GIF) y PDF");
    const listos = await Promise.all(validos.map(comprimir));
    setArchivos((a) => [...a, ...listos].slice(0, 4));
    area.current?.focus();
  }

  async function reaccionar(m: Msg, clave: string) {
    setReaccionando(null);
    try { await api(`/api/chat/mensajes/${m.id}/reaccion`, { method: "POST", json: { clave } }); await cargar(); } catch { /* se reintenta al pulsar de nuevo */ }
  }

  async function retirar(m: Msg) {
    setRetirando(null);
    try { await api(`/api/chat/mensajes/${m.id}`, { method: "PATCH", json: { retirar: true } }); await cargar(); onCambio(); }
    catch (e: any) { setError(e?.message ?? "No se pudo retirar"); }
  }

  function insertar(e: string) {
    const el = area.current;
    const ini = el?.selectionStart ?? texto.length, fin2 = el?.selectionEnd ?? texto.length;
    setTexto(texto.slice(0, ini) + e + texto.slice(fin2));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(ini + e.length, ini + e.length); });
  }

  function alEscribir(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setTexto(e.target.value);
    e.target.style.height = "auto";
    e.target.style.height = Math.min(e.target.scrollHeight, 140) + "px";
  }

  const general = conv.tipo === "general";
  let diaPrev = "";
  if (conocidos.current === null && cargado) conocidos.current = new Set(todos.map((m) => m.id));
  const esNuevo = (id: string) => conocidos.current !== null && !conocidos.current.has(id);
  useEffect(() => { if (conocidos.current) todos.forEach((m) => conocidos.current!.add(m.id)); }, [todos]);

  return (
    <>
      <header className="ch-cab-hilo">
        <button className="ch-atras" onClick={onAtras} aria-label="Volver a las conversaciones"><ArrowLeft size={20} /></button>
        {general ? <span className="ch-av-general"><Users size={20} aria-hidden /></span> : <Avatar nombre={conv.nombre} tam={44} />}
        <div>
          <h2>{conv.nombre}</h2>
          <p>{lectura ? "Solo lectura · consulta de auditoría registrada" : general ? "Canal de todo el equipo" : "Mensaje directo"}</p>
        </div>
      </header>

      {fiesta > 0 && <Confeti key={fiesta} />}
      <div className="ch-msgs" ref={caja} onScroll={alScroll} role="log" aria-live="polite" aria-label="Mensajes">
        {hayMas && <button className="ch-mas" onClick={masAntiguos}>Cargar mensajes anteriores</button>}
        {!cargado && <p className="ch-vacio">Cargando…</p>}
        {cargado && todos.length === 0 && !error && (
          <div className="ch-nada ch-nada-chico">
            <span className="ch-nada-ico"><MessageCircle size={28} aria-hidden /></span>
            <p>{general ? "Aún no hay mensajes. Escribe el primero para todo el equipo." : `Escribe a ${conv.nombre.split(" ")[0]}. Solo vosotros dos veréis esta conversación.`}</p>
          </div>
        )}
        {todos.map((m, i) => {
          const dia = diaClave(m.creadoEn);
          const nuevoDia = dia !== diaPrev; diaPrev = dia;
          const mio = !lectura && m.autorId === yo;
          const mostrarAutor = general || lectura;
          const prev = todos[i - 1];
          const seguido = !nuevoDia && prev && prev.autorId === m.autorId && !prev.retirado && Date.parse(m.creadoEn) - Date.parse(prev.creadoEn) < 5 * 60_000;
          const visto = mio && !general && otroLeido && Date.parse(otroLeido) >= Date.parse(m.creadoEn);
          const reacs = Object.keys(m.reacciones);
          const grande = soloEmojis(m.texto) || (!!m.sticker && !m.texto);
          return (
            <div key={m.id} className={esNuevo(m.id) ? "ch-entra" : undefined}>
              {nuevoDia && <div className="ch-dia"><span>{etiquetaDia(m.creadoEn)}</span></div>}
              <div className={`ch-fila ${mio ? "mio" : ""}${seguido ? " seguido" : ""}`}>
                {!mio && mostrarAutor && (seguido ? <span style={{ width: 32 }} /> : <Avatar nombre={m.autor} tam={32} />)}
                <div className="ch-col">
                  {!mio && mostrarAutor && !seguido && <span className="ch-autor">{m.autor}</span>}
                  <div className={`ch-burbuja${grande ? " grande" : ""}${m.retirado ? " retirado" : ""}${sel === m.id ? " sel" : ""}`} onClick={() => setSel(sel === m.id ? null : m.id)}>
                    {m.responde && (
                      <div className="ch-cita"><b>{m.responde.autor}</b><span>{m.responde.texto ?? "Mensaje retirado"}</span></div>
                    )}
                    {m.retirado ? <span className="ch-ret"><Ban size={14} aria-hidden /> Mensaje retirado</span> : (
                      <>
                        {m.sticker && <img className="ch-sticker" src={`/api/chat/stickers/${m.sticker}`} alt="Sticker" />}
                        {m.gif && <img className="ch-gif" src={m.gif} alt="GIF" loading="lazy" />}
                        {m.adjuntos.length > 0 && (
                          <div className={`ch-adjs n${Math.min(m.adjuntos.length, 4)}`}>
                            {m.adjuntos.map((a) => a.mime.startsWith("image/")
                              ? <a key={a.id} href={`/api/chat/adjuntos/${a.id}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} aria-label={`Abrir foto ${a.nombre}`}><img src={`/api/chat/adjuntos/${a.id}`} alt={a.nombre} loading="lazy" /></a>
                              : <a key={a.id} className="ch-pdf" href={`/api/chat/adjuntos/${a.id}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}><FileText size={22} aria-hidden /><span><b>{a.nombre}</b><i>{(a.bytes / 1024 < 1024 ? Math.round(a.bytes / 1024) + " KB" : (a.bytes / 1048576).toFixed(1) + " MB")}</i></span></a>)}
                          </div>
                        )}
                        {m.texto && <span className="ch-texto">{m.texto}</span>}
                      </>
                    )}
                    <span className="ch-meta">
                      {m.editadoEn && !m.retirado && <i>editado</i>}
                      <time>{hora(m.creadoEn)}</time>
                      {mio && !general && !m.retirado && (visto ? <CheckCheck size={14} className="visto" aria-label="Visto" /> : <Check size={14} aria-label="Enviado" />)}
                    </span>
                  </div>
                  {reacs.length > 0 && (
                    <div className="ch-reacs">
                      {reacs.map((r) => {
                        const e = m.reacciones[r];
                        return <button key={r} className={e.yo ? "yo" : ""} onClick={() => reaccionar(m, r)} aria-label={`Reacción ${r}: ${e.n}`} aria-pressed={e.yo}><span className="ch-emo">{r}</span>{e.n > 1 && <b>{e.n}</b>}</button>;
                      })}
                    </div>
                  )}
                  {!m.retirado && !lectura && (
                    <div className="ch-acc" data-abierto={sel === m.id || reaccionando === m.id || retirando === m.id}>
                      {retirando === m.id ? (
                        <span className="ch-conf">¿Retirar este mensaje? El texto se conserva guardado.
                          <button onClick={() => retirar(m)}>Retirar</button><button onClick={() => setRetirando(null)}>Cancelar</button></span>
                      ) : (
                        <>
                          <button onClick={() => { setRespondiendo(m); setEditando(null); area.current?.focus(); }} aria-label="Responder" title="Responder"><Reply size={15} /></button>
                          <button onClick={() => setReaccionando(reaccionando === m.id ? null : m.id)} aria-label="Reaccionar" title="Reaccionar"><SmilePlus size={15} /></button>
                          {m.sticker && !misStickers.has(m.sticker) && <button className="ch-guarda" onClick={() => guardarSticker(m.sticker!)} aria-label="Guardar sticker" title="Guardar en mis stickers"><Plus size={15} /><span>Guardar</span></button>}
                          {mio && <button onClick={() => { setEditando(m); setRespondiendo(null); setTexto(m.texto ?? ""); area.current?.focus(); }} aria-label="Editar" title="Editar"><Pencil size={15} /></button>}
                          {mio && <button onClick={() => setRetirando(m.id)} aria-label="Retirar" title="Retirar"><Undo2 size={15} /></button>}
                          {reaccionando === m.id && (
                            <span className="ch-pop">
                              {REACCIONES.map((r) => <button key={r} onClick={() => reaccionar(m, r)} aria-label={`Reaccionar ${r}`}>{r}</button>)}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={fin} />
      </div>

      {estudio && <EstudioSticker onCerrar={() => setEstudio(false)} onCreado={() => { setEstudio(false); setStk((x) => ({ ...x, abierto: true })); }} />}
      {editorRapidas && <EditorRapidas actuales={rapidas} onCerrar={() => setEditorRapidas(false)} onGuardado={(l) => { setRapidas(l); setEditorRapidas(false); }} />}
      {lectura ? (
        <footer className="ch-compo ch-solo"><Eye size={16} aria-hidden /> Estás consultando esta conversación para auditoría. No puedes escribir, reaccionar ni editar.</footer>
      ) : (
      <footer className="ch-compo">
        {error && <p className="ch-err" role="alert">{error}</p>}
        {(respondiendo || editando) && (
          <div className="ch-ctx">
            {editando ? <Pencil size={15} aria-hidden /> : <Reply size={15} aria-hidden />}
            <span><b>{editando ? "Editando tu mensaje" : `Respondiendo a ${respondiendo!.autor}`}</b>{!editando && <em>{respondiendo!.texto ?? "Mensaje retirado"}</em>}</span>
            <button onClick={() => { setRespondiendo(null); setEditando(null); setTexto(""); }} aria-label="Cancelar"><X size={16} /></button>
          </div>
        )}
        {picker && (
          <div className="ch-picker" role="dialog" aria-label="Emojis">
            <div className="ch-cats">
              {CATEGORIAS.map((c, i) => <button key={c.nombre} className={i === cat ? "on" : ""} onClick={() => setCat(i)} aria-label={c.nombre} title={c.nombre}>{c.icono}</button>)}
            </div>
            <div className="ch-grid">
              {CATEGORIAS[cat].emojis.map((e) => <button key={e} onClick={() => insertar(e)} aria-label={e}>{e}</button>)}
            </div>
          </div>
        )}
        {archivos.length > 0 && (
          <div className="ch-prevs">
            {archivos.map((f, i) => (
              <span key={i} className="ch-prev-arch">
                {f.type.startsWith("image/") ? <img src={URL.createObjectURL(f)} alt="" /> : <FileText size={22} aria-hidden />}
                <em>{f.name}</em>
                <button onClick={() => setArchivos((a) => a.filter((_, j) => j !== i))} aria-label={`Quitar ${f.name}`}><X size={14} /></button>
              </span>
            ))}
          </div>
        )}
        {stk.abierto && (
          <div className="ch-picker" role="dialog" aria-label="Stickers">
            <div className="ch-stk-cab"><b>Mis stickers</b><button className="ch-stk-crear" onClick={() => { setEstudio(true); setStk((x) => ({ ...x, abierto: false })); }}><Plus size={15} aria-hidden /> Crear sticker</button></div>
            <div className="ch-stks">
              {stk.cargando && stk.lista.length === 0 && <p className="ch-vacio">Cargando…</p>}
              {!stk.cargando && stk.lista.length === 0 && <p className="ch-vacio" style={{ gridColumn: "1/-1" }}>Aún no tienes stickers. Crea uno, o guarda los que te manden los demás.</p>}
              {stk.lista.map((x) => (
                <span key={x.id} className="ch-stk">
                  <button onClick={() => enviarSticker(x.id)} aria-label={`Enviar sticker ${x.nombre}`} title={`${x.nombre} · de ${x.autor}`}><img src={`/api/chat/stickers/${x.id}`} alt="" loading="lazy" /></button>
                  <button className="ch-stk-x" onClick={() => ocultarSticker(x.id)} aria-label={`Quitar ${x.nombre} de mis stickers`} title="Quitar de mis stickers"><X size={12} /></button>
                </span>
              ))}
            </div>
          </div>
        )}
        {gifs.abierto && (
          <div className="ch-picker" role="dialog" aria-label="GIFs">
            <div className="ch-gifbusca"><Search size={16} aria-hidden /><input autoFocus value={gifs.q} onChange={(e) => setGifs((g) => ({ ...g, q: e.target.value }))} placeholder="Busca un GIF: playa, aplausos, vacaciones…" aria-label="Buscar GIF" /></div>
            <div className="ch-gifs">
              {gifs.cargando && gifs.lista.length === 0 && <p className="ch-vacio">Buscando…</p>}
              {!gifs.cargando && gifs.error && <p className="ch-vacio" role="alert" style={{ columnSpan: "all" }}>{gifs.error}</p>}
              {!gifs.cargando && !gifs.error && gifs.lista.length === 0 && <p className="ch-vacio" style={{ columnSpan: "all" }}>No hay resultados. Prueba otra palabra.</p>}
              {gifs.lista.map((g) => <button key={g.id} onClick={() => enviarGif(g.url)} aria-label={g.titulo || "GIF"}><img src={g.url} alt="" loading="lazy" /></button>)}
            </div>
            <p className="ch-giphy">Con tecnología de GIPHY</p>
          </div>
        )}
        {!picker && !texto && !editando && !archivos.length && !gifs.abierto && !stk.abierto && (
          <div className="ch-rapidas">
            {rapidas.map((r) => <button key={r} onClick={() => insertar(r)}>{r}</button>)}
            {admin && <button className="ch-rap-edit" onClick={() => setEditorRapidas(true)} aria-label="Editar respuestas rápidas" title="Editar respuestas rápidas"><Settings2 size={15} /></button>}
          </div>
        )}
        <div className="ch-campo">
          <button className={`ch-emoji${picker ? " on" : ""}`} onClick={() => { setPicker((p) => !p); setGifs((g) => ({ ...g, abierto: false })); setStk((x) => ({ ...x, abierto: false })); }} aria-label="Elegir emoji" aria-expanded={picker}><Smile size={22} /></button>
          {!editando && <button className="ch-emoji" onClick={() => inputArchivo.current?.click()} aria-label="Adjuntar foto o PDF"><Paperclip size={21} /></button>}
          <input ref={inputArchivo} type="file" hidden multiple accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" onChange={(e) => { añadirArchivos(e.target.files); e.target.value = ""; }} />
          {!editando && <button className={`ch-emoji${stk.abierto ? " on" : ""}`} onClick={() => { setStk((x) => ({ ...x, abierto: !x.abierto })); setPicker(false); setGifs((g) => ({ ...g, abierto: false })); }} aria-label="Stickers" aria-expanded={stk.abierto}><Sticker size={21} /></button>}
          {!editando && <button className={`ch-emoji ch-gifbtn${gifs.abierto ? " on" : ""}`} onClick={() => { setGifs((g) => ({ ...g, abierto: !g.abierto })); setPicker(false); setStk((x) => ({ ...x, abierto: false })); }} aria-label="Enviar un GIF" aria-expanded={gifs.abierto}>GIF</button>}
          <textarea ref={area} rows={1} value={texto} onChange={alEscribir} maxLength={4000} onPaste={(e) => { const fs = [...e.clipboardData.files]; if (fs.length) { e.preventDefault(); añadirArchivos(fs); } }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); enviar(); } }}
            placeholder={general ? "Escribe al equipo…" : `Escribe a ${conv.nombre.split(" ")[0]}…`} aria-label="Mensaje" />
          <button className={`ch-enviar${enviando ? " volando" : ""}`} onClick={enviar} disabled={(!texto.trim() && !archivos.length) || enviando} aria-label={editando ? "Guardar cambio" : "Enviar"}>
            {editando ? <Check size={20} /> : <Send size={19} />}
          </button>
        </div>
        <p className="ch-pie"><Lock size={12} aria-hidden /> Nada se borra. Si editas o retiras un mensaje, el original queda guardado.</p>
      </footer>
      )}
    </>
  );
}

const COLORES_STK = ["#c8102e", "#16213a", "#138a5b", "#2456d6", "#f5a623", "#7a3fd1", "#ffffff"];
const EMOJIS_STK = ["✈️", "🌴", "🧳", "🎉", "🔥", "❤️", "😂", "👍", "🙏", "☕", "💪", "🥳", "😎", "🚀", "✅", "💶"];

function EstudioSticker({ onCerrar, onCreado }: { onCerrar: () => void; onCreado: () => void }) {
  const [modo, setModo] = useState<"texto" | "imagen">("texto");
  const [emoji, setEmoji] = useState("✈️");
  const [texto, setTexto] = useState("¡Vendido!");
  const [color, setColor] = useState("#c8102e");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [nombre, setNombre] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);

  // Vista previa en vivo (y es la misma imagen que se guarda).
  useEffect(() => {
    const c = lienzo.current; if (!c) return;
    const g = c.getContext("2d"); if (!g) return;
    let vivo = true;
    g.clearRect(0, 0, 512, 512);
    if (modo === "texto") {
      g.fillStyle = color; g.beginPath(); g.roundRect(8, 8, 496, 496, 110); g.fill();
      if (color === "#ffffff") { g.strokeStyle = "#e6e8ee"; g.lineWidth = 6; g.stroke(); }
      g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "230px 'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif"; g.fillText(emoji, 256, texto ? 200 : 256);
      if (texto) {
        let tam = 78; g.font = `800 ${tam}px Inter, system-ui, sans-serif`;
        while (g.measureText(texto).width > 440 && tam > 30) { tam -= 4; g.font = `800 ${tam}px Inter, system-ui, sans-serif`; }
        g.fillStyle = color === "#ffffff" || color === "#f5a623" ? "#16213a" : "#fff"; g.fillText(texto, 256, 396);
      }
    } else if (archivo) {
      createImageBitmap(archivo).then((b) => {
        if (!vivo) return;
        const k = Math.min(496 / b.width, 496 / b.height);
        const w = b.width * k, h = b.height * k;
        g.clearRect(0, 0, 512, 512); g.drawImage(b, (512 - w) / 2, (512 - h) / 2, w, h); b.close?.();
      }).catch(() => setError("No se pudo leer esa imagen"));
    }
    return () => { vivo = false; };
  }, [modo, emoji, texto, color, archivo]);

  async function guardar() {
    const c = lienzo.current; if (!c) return;
    if (!nombre.trim()) { setError("Ponle un nombre al sticker"); return; }
    if (modo === "imagen" && !archivo) { setError("Elige una imagen"); return; }
    setGuardando(true); setError(null);
    try {
      let blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/png"));
      if (blob && blob.size > 900 * 1024) blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.85));
      if (!blob) throw new Error("No se pudo crear la imagen");
      const fd = new FormData();
      fd.set("nombre", nombre.trim()); fd.set("archivo", new File([blob], "sticker." + (blob.type === "image/webp" ? "webp" : "png"), { type: blob.type }));
      await api("/api/chat/stickers", { method: "POST", body: fd });
      onCreado();
    } catch (e: any) { setError(e?.message ?? "No se pudo guardar el sticker"); }
    finally { setGuardando(false); }
  }

  return (
    <div className="ch-modal" role="dialog" aria-modal="true" aria-label="Crear sticker" onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="ch-modal-caja">
        <div className="ch-modal-cab"><h3>Crear sticker</h3><button onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button></div>
        <div className="ch-tabs" role="tablist">
          <button role="tab" aria-selected={modo === "texto"} onClick={() => setModo("texto")}>Con texto y emoji</button>
          <button role="tab" aria-selected={modo === "imagen"} onClick={() => setModo("imagen")}>Con una imagen</button>
        </div>
        <div className="ch-estudio">
          <div className="ch-lienzo"><canvas ref={lienzo} width={512} height={512} aria-label="Vista previa del sticker" /></div>
          <div className="ch-ctrl">
            {modo === "texto" ? (
              <>
                <span className="ch-lbl">Emoji</span>
                <div className="ch-emos">{EMOJIS_STK.map((e) => <button key={e} className={e === emoji ? "on" : ""} onClick={() => setEmoji(e)} aria-label={e}>{e}</button>)}</div>
                <label className="ch-lbl" htmlFor="stk-texto">Texto (opcional)</label>
                <input id="stk-texto" value={texto} maxLength={24} onChange={(e) => setTexto(e.target.value)} />
                <span className="ch-lbl">Color de fondo</span>
                <div className="ch-cols">{COLORES_STK.map((c) => <button key={c} className={c === color ? "on" : ""} style={{ background: c }} onClick={() => setColor(c)} aria-label={`Color ${c}`} />)}</div>
              </>
            ) : (
              <>
                <label className="ch-lbl" htmlFor="stk-img">Imagen (con fondo transparente queda mejor)</label>
                <input id="stk-img" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => { setArchivo(e.target.files?.[0] ?? null); setError(null); }} />
              </>
            )}
            <label className="ch-lbl" htmlFor="stk-nombre">Nombre del sticker</label>
            <input id="stk-nombre" value={nombre} maxLength={40} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Venta cerrada" />
            {error && <p className="ch-err" role="alert">{error}</p>}
            <button className="ch-guardar" onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : "Guardar para el equipo"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function EditorRapidas({ actuales, onCerrar, onGuardado }: { actuales: string[]; onCerrar: () => void; onGuardado: (l: string[]) => void }) {
  const [lista, setLista] = useState<string[]>(actuales);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mover = (i: number, d: number) => setLista((l) => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return n; [n[i], n[j]] = [n[j], n[i]]; return n; });
  async function guardar() {
    const limpias = lista.map((t) => t.trim()).filter(Boolean);
    setGuardando(true); setError(null);
    try { const r = await api<{ rapidas: { texto: string }[] }>("/api/chat/rapidas", { method: "PUT", json: { textos: limpias } }); onGuardado(r.rapidas.map((x) => x.texto)); }
    catch (e: any) { setError(e?.message ?? "No se pudo guardar"); }
    finally { setGuardando(false); }
  }
  return (
    <div className="ch-modal" role="dialog" aria-modal="true" aria-label="Respuestas rápidas" onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="ch-modal-caja" style={{ maxWidth: 480 }}>
        <div className="ch-modal-cab"><h3>Respuestas rápidas</h3><button onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button></div>
        <p className="ch-ayuda">Aparecen sobre el campo de texto para todo el equipo. Puedes usar emojis. Máximo 12.</p>
        <div className="ch-rap-lista">
          {lista.map((t, i) => (
            <div key={i} className="ch-rap-fila">
              <input value={t} maxLength={80} onChange={(e) => setLista((l) => l.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Respuesta ${i + 1}`} />
              <button onClick={() => mover(i, -1)} disabled={i === 0} aria-label="Subir"><ChevronUp size={16} /></button>
              <button onClick={() => mover(i, 1)} disabled={i === lista.length - 1} aria-label="Bajar"><ChevronDown size={16} /></button>
              <button onClick={() => setLista((l) => l.filter((_, j) => j !== i))} aria-label="Quitar"><X size={16} /></button>
            </div>
          ))}
        </div>
        <button className="ch-rap-add" onClick={() => setLista((l) => (l.length < 12 ? [...l, ""] : l))} disabled={lista.length >= 12}><Plus size={15} aria-hidden /> Añadir respuesta</button>
        {error && <p className="ch-err" role="alert">{error}</p>}
        <button className="ch-guardar" onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : "Guardar"}</button>
      </div>
    </div>
  );
}

function Confeti() {
  const col = ["#c8102e", "#16213a", "#f5a623", "#2456d6", "#138a5b", "#7a3fd1"];
  const piezas = useMemo(() => Array.from({ length: 36 }, (_, i) => ({ i, x: Math.random() * 100, d: Math.random() * 0.4, t: 1.4 + Math.random() * 1.2, c: col[i % col.length], r: Math.random() * 360 })), []);
  return <div className="ch-confeti" aria-hidden>{piezas.map((p) => <span key={p.i} style={{ left: p.x + "%", background: p.c, animationDelay: p.d + "s", animationDuration: p.t + "s", transform: `rotate(${p.r}deg)` }} />)}</div>;
}

const CSS = `
.ch{display:grid;grid-template-columns:340px 1fr;height:calc(100vh - 72px);min-height:520px;background:#fff;border:1px solid var(--as-line);border-radius:22px;overflow:hidden}
.ch button{font-family:inherit}
.ch-lista{display:flex;flex-direction:column;border-right:1px solid var(--as-line);min-height:0;background:#fff}
.ch-cab{padding:20px 18px 12px}
.ch-cab h1{font-size:22px;font-weight:800;letter-spacing:-.03em}
.ch-cab p{display:flex;align-items:center;gap:6px;color:var(--as-ink3);font-size:12.5px;margin:4px 0 14px}
.ch-busca{display:flex;align-items:center;gap:8px;border:1.5px solid var(--as-line);border-radius:12px;padding:0 12px;background:#f7f8fa;color:var(--as-ink3)}
.ch-busca:focus-within{border-color:var(--as-red);background:#fff;box-shadow:0 0 0 3px #c8102e1f}
.ch .ch-busca input{border:none!important;background:transparent!important;box-shadow:none!important;min-height:40px;padding:0!important}
.ch-scroll{flex:1;overflow-y:auto;padding:4px 8px 12px}
.ch-sec{font-size:12px;font-weight:700;color:var(--as-ink3);padding:16px 10px 6px}
.ch-item{display:flex;gap:12px;align-items:center;width:100%;border:none;background:transparent;text-align:left;padding:10px;border-radius:14px;cursor:pointer;transition:background .15s}
.ch-item:hover{background:#f3f4f7}
.ch-item[aria-current=true]{background:#eef0f6}
.ch-item-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.ch-item-fila{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ch-item-fila b{font-size:14.5px;font-weight:700;color:var(--as-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ch-item-fila time{font-size:11.5px;color:var(--as-ink3);flex:none}
.ch-prev{font-size:13px;color:var(--as-ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.ch-nl{flex:none;background:var(--as-red);color:#fff;border-radius:99px;font-size:11px;font-weight:700;padding:2px 7px;min-width:20px;text-align:center}
.ch-av-general{flex:none;width:44px;height:44px;border-radius:99px;background:var(--as-navy);color:#fff;display:inline-flex;align-items:center;justify-content:center}
.ch-vacio{color:var(--as-ink3);font-size:13.5px;text-align:center;padding:24px 12px}
.ch-hilo{display:flex;flex-direction:column;min-width:0;min-height:0;background:#f6f7fa}
.ch-cab-hilo{display:flex;align-items:center;gap:12px;padding:14px 20px;background:#fff;border-bottom:1px solid var(--as-line)}
.ch-cab-hilo h2{font-size:16px;font-weight:800;letter-spacing:-.02em}
.ch-cab-hilo p{font-size:12.5px;color:var(--as-ink3);margin-top:2px}
.ch-atras{display:none;border:none;background:transparent;cursor:pointer;color:var(--as-ink);width:40px;height:40px;border-radius:12px;align-items:center;justify-content:center}
.ch-msgs{flex:1;overflow-y:auto;padding:18px 22px 8px;display:flex;flex-direction:column;gap:0}
.ch-mas{align-self:center;border:1.5px solid var(--as-line);background:#fff;border-radius:99px;padding:8px 16px;font-size:13px;font-weight:600;color:var(--as-ink2);cursor:pointer;margin-bottom:12px}
.ch-mas:hover{background:#f3f4f7}
.ch-dia{display:flex;justify-content:center;margin:16px 0 10px}
.ch-dia span{background:#e9ebf1;color:var(--as-ink2);font-size:12px;font-weight:600;border-radius:99px;padding:4px 12px;text-transform:capitalize}
.ch-fila{display:flex;gap:8px;align-items:flex-end;margin-top:10px}
.ch-fila.seguido{margin-top:3px}
.ch-fila.mio{justify-content:flex-end}
.ch-col{display:flex;flex-direction:column;max-width:min(560px,78%);min-width:0}
.ch-fila.mio .ch-col{align-items:flex-end}
.ch-autor{font-size:12px;font-weight:700;color:var(--as-ink2);margin:0 4px 3px}
.ch-burbuja{position:relative;background:#fff;border:1px solid var(--as-line);border-radius:18px 18px 18px 6px;padding:9px 13px 7px;cursor:pointer;word-break:break-word;box-shadow:0 1px 0 #0000000a}
.ch-fila.mio .ch-burbuja{background:var(--as-navy);border-color:var(--as-navy);color:#fff;border-radius:18px 18px 6px 18px}
.ch-texto{white-space:pre-wrap;font-size:14.5px;line-height:1.45}
.ch-meta{display:flex;gap:6px;align-items:center;justify-content:flex-end;margin-top:3px;font-size:11px;color:var(--as-ink3)}
.ch-meta i{font-style:normal}
.ch-fila.mio .ch-meta{color:#ffffffb3}
.ch-meta .visto{color:#7fb0ff}
.ch-burbuja.retirado{background:#f0f1f5;border-style:dashed;color:var(--as-ink3);box-shadow:none}
.ch-fila.mio .ch-burbuja.retirado{background:#e9ebf1;border-color:var(--as-line);color:var(--as-ink3)}
.ch-fila.mio .ch-burbuja.retirado .ch-meta{color:var(--as-ink3)}
.ch-ret{display:inline-flex;align-items:center;gap:6px;font-size:13.5px;font-style:italic}
.ch-cita{display:flex;flex-direction:column;gap:1px;border-left:3px solid var(--as-red);background:#0000000a;border-radius:8px;padding:5px 9px;margin-bottom:6px;font-size:12.5px}
.ch-fila.mio .ch-cita{background:#ffffff1f;border-left-color:#ff8a9b}
.ch-cita b{font-weight:700}
.ch-cita span{opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:320px}
.ch-reacs{display:flex;gap:4px;margin-top:4px;flex-wrap:wrap}
.ch-emo{font-size:15px;line-height:1}
.ch-reacs button{display:inline-flex;align-items:center;gap:4px;animation:chpop .25s ease-out;border:1px solid var(--as-line);background:#fff;border-radius:99px;padding:3px 9px;font-size:12px;font-weight:600;color:var(--as-ink2);cursor:pointer}
.ch-reacs button.yo{background:var(--as-red-soft);border-color:#f1c3c9;color:var(--as-red)}
.ch-acc{display:none;align-items:center;gap:2px;margin-top:4px;position:relative;flex-wrap:wrap}
.ch-fila:hover .ch-acc,.ch-acc[data-abierto=true]{display:flex}
.ch-acc>button{border:none;background:#fff;border:1px solid var(--as-line);width:32px;height:32px;border-radius:10px;cursor:pointer;color:var(--as-ink2);display:inline-flex;align-items:center;justify-content:center}
.ch-acc>button:hover{background:#f3f4f7;color:var(--as-ink)}
.ch-pop{display:flex;gap:2px;background:#fff;border:1px solid var(--as-line);border-radius:14px;padding:3px;box-shadow:0 8px 24px #16213a22;margin-left:6px}
.ch-pop button{font-size:19px;border:none;background:transparent;width:34px;height:34px;border-radius:10px;cursor:pointer;color:var(--as-ink2);display:inline-flex;align-items:center;justify-content:center}
.ch-pop button:hover{background:var(--as-red-soft);color:var(--as-red)}
.ch-conf{display:inline-flex;align-items:center;gap:8px;font-size:12.5px;color:var(--as-ink2);background:#fff;border:1px solid var(--as-line);border-radius:12px;padding:5px 10px;flex-wrap:wrap}
.ch-conf button{border:none;background:none;font-weight:700;cursor:pointer;color:var(--as-red);font-size:12.5px}
.ch-conf button:last-child{color:var(--as-ink2)}
.ch-compo{background:#fff;border-top:1px solid var(--as-line);padding:12px 18px 10px}
.ch-err{background:var(--as-red-soft);color:#8f0b20;border-radius:10px;padding:8px 12px;font-size:13px;margin-bottom:8px}
.ch-ctx{display:flex;align-items:center;gap:10px;background:#f3f4f7;border-left:3px solid var(--as-red);border-radius:10px;padding:7px 10px;margin-bottom:8px;color:var(--as-ink2)}
.ch-ctx span{flex:1;min-width:0;display:flex;flex-direction:column;font-size:12.5px}
.ch-ctx em{font-style:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ch-ctx button{border:none;background:none;cursor:pointer;color:var(--as-ink2);width:28px;height:28px;border-radius:8px}
.ch-campo{display:flex;gap:10px;align-items:flex-end}
.ch .ch-campo textarea{flex:1;resize:none;border-radius:16px!important;min-height:46px;max-height:140px;line-height:1.4;padding:11px 14px!important}
.ch-enviar{flex:none;width:46px;height:46px;border-radius:99px;border:none;background:var(--as-red);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:transform .12s,background .15s}
.ch-enviar:hover:not(:disabled){background:#a30d26}
.ch-enviar:active:not(:disabled){transform:scale(.94)}
.ch-enviar:disabled{background:#d9dbe2;cursor:not-allowed}
.ch-pie{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--as-ink3);margin-top:8px}
.ch-nada{margin:auto;text-align:center;max-width:340px;padding:24px;color:var(--as-ink2)}
.ch-nada h2{font-size:18px;font-weight:800;margin:14px 0 6px;color:var(--as-ink)}
.ch-nada p{font-size:14px;line-height:1.5}
.ch-nada-ico{display:inline-flex;width:68px;height:68px;border-radius:99px;background:#fff;border:1px solid var(--as-line);align-items:center;justify-content:center;color:var(--as-navy)}
.ch-nada-chico{margin:40px auto}
.ch button:focus-visible,.ch textarea:focus-visible{outline:3px solid #c8102e55;outline-offset:2px}
@keyframes chpop{0%{transform:scale(.6)}70%{transform:scale(1.15)}100%{transform:scale(1)}}
@keyframes chcae{0%{transform:translateY(-20px) rotate(0);opacity:1}100%{transform:translateY(80vh) rotate(540deg);opacity:0}}
.ch-hilo{position:relative}
.ch-confeti{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:5}
.ch-confeti span{position:absolute;top:-10px;width:9px;height:14px;border-radius:2px;animation:chcae linear forwards}
.ch-burbuja.grande{background:transparent!important;border-color:transparent!important;box-shadow:none;font-size:44px;line-height:1.1;padding:2px 4px;color:inherit!important}
.ch-burbuja.grande .ch-texto{font-size:44px;line-height:1.1}
.ch-burbuja.grande .ch-meta{color:var(--as-ink3)!important}
.ch-emoji{flex:none;width:46px;height:46px;border-radius:99px;border:1.5px solid var(--as-line);background:#fff;color:var(--as-ink2);cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
.ch-emoji:hover,.ch-emoji.on{background:#fff4d6;border-color:#f5c44a;color:#a86a00}
.ch-picker{border:1px solid var(--as-line);border-radius:16px;margin-bottom:10px;background:#fff;box-shadow:0 8px 28px #16213a1f;overflow:hidden}
.ch-cats{display:flex;gap:2px;padding:6px;border-bottom:1px solid var(--as-line);overflow-x:auto}
.ch-cats button{border:none;background:transparent;font-size:20px;width:40px;height:36px;border-radius:10px;cursor:pointer;flex:none}
.ch-cats button.on{background:#fff4d6}
.ch-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(40px,1fr));gap:2px;padding:8px;max-height:190px;overflow-y:auto}
.ch-grid button{border:none;background:transparent;font-size:24px;height:40px;border-radius:10px;cursor:pointer;transition:transform .1s}
.ch-grid button:hover{background:#f3f4f7;transform:scale(1.25)}
.ch-rapidas{display:flex;flex-wrap:wrap;gap:6px;max-height:84px;overflow-y:auto;overscroll-behavior:contain;margin-bottom:10px;padding:2px 4px 2px 0;scrollbar-width:thin;scrollbar-color:#c9ccd6 transparent}
.ch-rapidas::-webkit-scrollbar{width:6px}
.ch-rapidas::-webkit-scrollbar-thumb{background:#c9ccd6;border-radius:99px}
.ch-rapidas button{flex:none;border:1.5px solid var(--as-line);background:#fff;border-radius:99px;padding:7px 13px;font-size:13px;font-weight:600;color:var(--as-ink2);cursor:pointer;transition:transform .12s,background .15s}
.ch-rapidas button:hover{background:#fff4d6;border-color:#f5c44a;transform:translateY(-1px)}
@keyframes chentra{0%{opacity:0;transform:translateY(14px) scale(.96)}60%{transform:translateY(-2px) scale(1.01)}100%{opacity:1;transform:none}}
.ch-entra{animation:chentra .38s cubic-bezier(.2,.9,.3,1.2)}
@keyframes chvuela{0%{transform:translate(0,0) rotate(0)}100%{transform:translate(18px,-18px) rotate(25deg);opacity:0}}
.ch-enviar.volando svg{animation:chvuela .35s ease-in}
@keyframes chlat{0%,100%{box-shadow:0 0 0 0 #c8102e55}50%{box-shadow:0 0 0 6px #c8102e00}}
.ch-nl{animation:chlat 2s ease-in-out infinite}
.ch-cab-hilo{background:linear-gradient(90deg,#fff 60%,#fff6f7)}
.ch-av-busca{background:#e9ebf1;color:var(--as-ink2)}
.ch-av-sup{background:#fff4d6;color:#a86a00}
.ch-sec{display:flex;align-items:center;gap:6px}
.ch-solo{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--as-ink2);background:#fff9e8}
.ch-gif{display:block;max-width:100%;border-radius:12px;margin-bottom:4px}
.ch-adjs{display:grid;gap:4px;margin-bottom:5px}
.ch-adjs.n1{grid-template-columns:1fr}.ch-adjs.n2,.ch-adjs.n3,.ch-adjs.n4{grid-template-columns:1fr 1fr}
.ch-adjs img{display:block;width:100%;max-height:300px;object-fit:cover;border-radius:12px;background:#e9ebf1;transition:transform .15s}
.ch-adjs a:hover img{transform:scale(1.02)}
.ch-pdf{display:flex!important;align-items:center;gap:10px;grid-column:1/-1;background:#0000000f;border-radius:12px;padding:10px 12px;color:inherit;text-decoration:none}
.ch-pdf span{display:flex;flex-direction:column;min-width:0}.ch-pdf b{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ch-pdf i{font-style:normal;font-size:11.5px;opacity:.7}
.ch-prevs{display:flex;gap:8px;overflow-x:auto;margin-bottom:10px}
.ch-prev-arch{position:relative;flex:none;display:flex;align-items:center;gap:8px;border:1px solid var(--as-line);border-radius:12px;padding:6px 30px 6px 6px;background:#f7f8fa;max-width:200px}
.ch-prev-arch img{width:44px;height:44px;object-fit:cover;border-radius:8px}
.ch-prev-arch em{font-style:normal;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ch-prev-arch button{position:absolute;top:4px;right:4px;border:none;background:#fff;border-radius:99px;width:22px;height:22px;cursor:pointer;display:flex;align-items:center;justify-content:center}
.ch-gifbtn{font-weight:800;font-size:12px;letter-spacing:.04em}
.ch-gifbusca{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--as-line);color:var(--as-ink3)}
.ch .ch-gifbusca input{border:none!important;box-shadow:none!important;min-height:34px;padding:0!important}
.ch-gifs{columns:3;column-gap:6px;padding:8px;max-height:230px;overflow-y:auto}
.ch-gifs button{display:block;width:100%;border:none;padding:0;margin-bottom:6px;background:#e9ebf1;border-radius:10px;overflow:hidden;cursor:pointer;break-inside:avoid;transition:transform .12s}
.ch-gifs button:hover{transform:scale(1.04)}
.ch-gifs img{display:block;width:100%}
.ch-giphy{font-size:10.5px;color:var(--as-ink3);text-align:right;padding:0 12px 6px}

.ch-sticker{display:block;width:170px;max-width:100%;height:auto}
.ch-stk-cab{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;border-bottom:1px solid var(--as-line);font-size:13px}
.ch-stk-crear{display:inline-flex;align-items:center;gap:6px;border:none;background:var(--as-red);color:#fff;font-weight:700;font-size:12.5px;border-radius:99px;padding:7px 13px;cursor:pointer}
.ch-stks{display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:6px;padding:8px;max-height:230px;overflow-y:auto}
.ch-stk{position:relative}
.ch-stk>button:first-child{width:100%;aspect-ratio:1;border:none;background:#f7f8fa;border-radius:12px;padding:4px;cursor:pointer;transition:transform .12s}
.ch-stk>button:first-child:hover{transform:scale(1.08) rotate(-2deg);background:#fff4d6}
.ch-stk img{width:100%;height:100%;object-fit:contain;display:block}
.ch-stk-x{position:absolute;top:2px;right:2px;width:20px;height:20px;border-radius:99px;border:none;background:#fff;box-shadow:0 1px 4px #0003;cursor:pointer;display:none;align-items:center;justify-content:center}
.ch-stk:hover .ch-stk-x,.ch-stk-x:focus-visible{display:flex}
@media (hover:none){.ch-stk-x{display:flex}}
.ch-acc>button.ch-guarda{width:auto;padding:0 12px;gap:6px;font-weight:700;font-size:12.5px;color:var(--as-red)}
.ch-rap-edit{padding:7px 10px!important}
.ch-modal{position:fixed;inset:0;z-index:200;background:#12141a99;display:flex;align-items:center;justify-content:center;padding:16px}
.ch-modal-caja{background:#fff;border-radius:22px;width:100%;max-width:760px;max-height:92vh;overflow-y:auto;padding:20px;box-shadow:0 24px 60px #0005}
.ch-modal-cab{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
.ch-modal-cab h3{font-size:18px;font-weight:800}
.ch-modal-cab button{border:none;background:#f3f4f7;width:36px;height:36px;border-radius:12px;cursor:pointer}
.ch-tabs{display:flex;gap:6px;margin-bottom:14px}
.ch-tabs button{flex:1;border:1.5px solid var(--as-line);background:#fff;border-radius:12px;padding:10px;font-weight:700;font-size:13.5px;cursor:pointer;color:var(--as-ink2)}
.ch-tabs button[aria-selected=true]{background:var(--as-navy);color:#fff;border-color:var(--as-navy)}
.ch-estudio{display:grid;grid-template-columns:260px 1fr;gap:18px}
.ch-lienzo{background:conic-gradient(#f1f2f6 25%,#fff 0 50%,#f1f2f6 0 75%,#fff 0) 0 0/20px 20px;border-radius:18px;border:1px solid var(--as-line);align-self:start}
.ch-lienzo canvas{display:block;width:100%;height:auto}
.ch-ctrl{display:flex;flex-direction:column;gap:8px;min-width:0}
.ch-lbl{font-size:12.5px;font-weight:700;color:var(--as-ink2);margin-top:4px}
.ch-emos{display:flex;flex-wrap:wrap;gap:4px}
.ch-emos button{width:38px;height:38px;border:1.5px solid var(--as-line);background:#fff;border-radius:10px;font-size:20px;cursor:pointer}
.ch-emos button.on{border-color:var(--as-red);background:var(--as-red-soft)}
.ch-cols{display:flex;gap:8px}
.ch-cols button{width:32px;height:32px;border-radius:99px;border:2px solid #fff;box-shadow:0 0 0 1.5px var(--as-line);cursor:pointer}
.ch-cols button.on{box-shadow:0 0 0 3px var(--as-ink)}
.ch-guardar{margin-top:8px;border:none;background:var(--as-red);color:#fff;font-weight:700;font-size:14px;border-radius:12px;min-height:44px;cursor:pointer}
.ch-guardar:disabled{background:#d9dbe2;cursor:not-allowed}
.ch-ayuda{font-size:13px;color:var(--as-ink2);margin-bottom:12px}
.ch-rap-lista{display:flex;flex-direction:column;gap:6px}
.ch-rap-fila{display:flex;gap:4px;align-items:center}
.ch-rap-fila button,.ch-rap-add{border:1.5px solid var(--as-line);background:#fff;border-radius:10px;width:38px;height:42px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
.ch-rap-fila button:disabled{opacity:.35;cursor:default}
.ch-rap-add{width:auto;padding:0 14px;gap:6px;margin:10px 0;font-weight:600;font-size:13px}
@media (max-width:820px){.ch-estudio{grid-template-columns:1fr}.ch-lienzo{max-width:220px;margin:0 auto}}
@media (max-width:820px){
  .ch{grid-template-columns:1fr;height:calc(100dvh - 92px);border-radius:18px}
  .ch[data-vista=lista] .ch-hilo{display:none}
  .ch[data-vista=hilo] .ch-lista{display:none}
  .ch-atras{display:inline-flex}
  .ch-msgs{padding:14px 12px 6px}
  .ch-col{max-width:84%}
  .ch-compo{padding:10px 12px 8px}
  .ch-cab-hilo{padding:10px 12px}
}
@media (prefers-reduced-motion:reduce){.ch *{transition:none!important}}
`;
