import { asistenciaAuditoria } from "@/db/schema";
import type { Ejecutor } from "./tipos";

/**
 * Anota en la tabla de solo escritura quién hizo qué. Si falla, lanza el error: para accesos a
 * datos de salud no se debe servir nada que no haya quedado registrado.
 */
export async function auditar(
  ex: Ejecutor,
  e: { actorId?: string | null; accion: string; recursoTipo: string; recursoId?: string | null; detalle?: unknown; ip?: string | null }
) {
  await ex.insert(asistenciaAuditoria).values({
    actorId: e.actorId ?? null,
    accion: e.accion,
    recursoTipo: e.recursoTipo,
    recursoId: e.recursoId ?? null,
    detalle: (e.detalle ?? null) as any,
    ip: e.ip ?? null,
  });
}

/** IP del cliente detrás de nginx. Solo para registro y auditoría, nunca para autorizar. */
export function ipDe(headers: Headers): string | null {
  const f = headers.get("x-forwarded-for");
  if (f) return f.split(",")[0].trim().slice(0, 64);
  return headers.get("x-real-ip")?.slice(0, 64) ?? null;
}
