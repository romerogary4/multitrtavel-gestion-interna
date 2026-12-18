import { sql } from "drizzle-orm";
import { db } from "@/db";
import { fallo, Corte } from "@/lib/asistencia/servidor";

/** Chat interno: acceso a conversaciones. Los directos solo los ven sus dos participantes. */

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Conv = { id: string; tipo: "general" | "directo"; clave: string };

export const iso = (v: unknown) => (v ? new Date(v as any).toISOString() : null);

export function idValido(id: string | null | undefined): string {
  if (!id || !UUID.test(id)) throw new Corte(fallo("Identificador no válido", 400));
  return id;
}

/** Devuelve la conversación solo si la persona puede verla. */
export async function conversacionDe(convId: string, userId: string): Promise<Conv> {
  const r = await db.execute(sql`SELECT id, tipo, clave FROM chat_conversacion WHERE id = ${convId}::uuid`);
  const c = r.rows[0] as Conv | undefined;
  if (!c) throw new Corte(fallo("Conversación no encontrada", 404));
  if (c.tipo === "directo" && !c.clave.split("|").includes(userId)) throw new Corte(fallo("No tienes acceso a esta conversación", 403));
  return c;
}

export const claveDirecto = (a: string, b: string) => [a, b].sort().join("|");
