import { EventEmitter } from "node:events";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Avisos en tiempo real del chat. La app corre en un único proceso (pm2, modo fork), así que basta un
 * emisor en memoria: cuando alguien escribe, se avisa a las pantallas conectadas SIN consultar la base de
 * datos periódicamente. Si algún día hubiese varios procesos, las pantallas siguen funcionando por sondeo lento.
 */
export type EventoChat = { convId: string; para: string[] | null; tipo: string };

const g = globalThis as any;
const bus: EventEmitter = g.__chatBus ?? (g.__chatBus = new EventEmitter().setMaxListeners(500));

export function escucharChat(fn: (e: EventoChat) => void) {
  bus.on("ev", fn);
  return () => { bus.off("ev", fn); };
}

/** Avisa a quienes participan en la conversación (todos, si es el canal general). Nunca rompe la petición. */
export async function avisarChat(convId: string, tipo = "msg") {
  try {
    const r = await db.execute(sql`SELECT tipo, clave FROM chat_conversacion WHERE id = ${convId}::uuid`);
    const c = r.rows[0] as any;
    if (!c) return;
    bus.emit("ev", { convId, para: c.tipo === "general" ? null : String(c.clave).split("|"), tipo } as EventoChat);
  } catch { /* el aviso es un extra: si falla, el sondeo lento lo recoge */ }
}
