import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { getServerSession } from "@/lib/auth-helpers";
import { ErrorAsistencia } from "./tipos";
import { ipDe } from "./auditoria";
import type { AppSession } from "@/types";

/**
 * Envoltorios comunes de las rutas de asistencia: sesión, permisos, comprobación de origen,
 * límite de intentos y traducción de errores a respuestas 4xx sin filtrar detalles internos.
 */

export const COOKIE_KIOSKO = "mt_kiosko";

export const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

export const fallo = (mensaje: string, status = 400, extra?: Record<string, unknown>) =>
  json({ error: mensaje, ...extra }, status);

/** Excepción para cortar una ruta con una respuesta concreta. */
export class Corte extends Error {
  constructor(public respuesta: NextResponse) { super("corte"); }
}

const ESTADO_ERROR: Record<string, number> = {
  transicion_invalida: 409,
  pausa_sin_tipo: 400,
  token_invalido: 410,
  dispositivo_invalido: 403,
  verificacion_fallida: 403,
  kiosko_invalido: 400,
  datos_invalidos: 400,
};

// ─── Límite de intentos en memoria (complementa el de nginx) ──────────────────

const intentos = new Map<string, { n: number; hasta: number }>();
setInterval(() => {
  const t = Date.now();
  for (const [k, v] of intentos) if (v.hasta < t) intentos.delete(k);
}, 5 * 60_000).unref?.();

export function limitar(clave: string, max: number, ventanaMs: number) {
  const t = Date.now();
  const e = intentos.get(clave);
  if (!e || e.hasta < t) { intentos.set(clave, { n: 1, hasta: t + ventanaMs }); return; }
  if (++e.n > max) throw new Corte(fallo("Demasiados intentos. Espera un momento.", 429));
}

// ─── Origen: las peticiones que modifican datos deben venir de la propia web ──

function comprobarOrigen(req: NextRequest) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origen = req.headers.get("origin");
  const base = process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (!origen || !base) return; // sin Origin (herramientas del servidor): la cookie SameSite ya protege
  if (new URL(origen).host !== new URL(base).host) throw new Corte(fallo("Origen no permitido", 403));
}

export type Ctx = { req: NextRequest; ip: string | null; session: AppSession; params: Record<string, string> };

type Opciones = { admin?: boolean };

/** Ruta con sesión (y rol de administrador si se pide). */
export function ruta(
  opts: Opciones,
  fn: (c: Ctx) => Promise<NextResponse>
) {
  return async (req: NextRequest, extra: { params: Promise<Record<string, string>> }) => {
    try {
      comprobarOrigen(req);
      const session = await getServerSession();
      if (!session) return fallo("No autorizado", 401);
      if (opts.admin && session.user.rol !== "administrador") return fallo("No tienes permiso", 403);
      const params = (await extra?.params) ?? {};
      return await fn({ req, ip: ipDe(req.headers), session, params });
    } catch (e) {
      return traducir(e);
    }
  };
}

/** Ruta sin sesión de persona (tablet o cron): la autenticación la hace la propia función. */
export function rutaAbierta(fn: (req: NextRequest, ip: string | null) => Promise<NextResponse>) {
  return async (req: NextRequest) => {
    try {
      comprobarOrigen(req);
      return await fn(req, ipDe(req.headers));
    } catch (e) {
      return traducir(e);
    }
  };
}

export function traducir(e: unknown): NextResponse {
  if (e instanceof Corte) return e.respuesta;
  if (e instanceof ErrorAsistencia) return fallo(e.message, ESTADO_ERROR[e.codigo] ?? 400, { codigo: e.codigo });
  if (e instanceof ZodError) return fallo(e.issues[0]?.message ?? "Datos no válidos", 400);
  console.error("[asistencia]", e);
  return fallo("Error interno", 500);
}

export async function leerJson<T>(req: NextRequest, esquema: { parse(x: unknown): T }): Promise<T> {
  let cuerpo: unknown;
  try { cuerpo = await req.json(); } catch { throw new Corte(fallo("Cuerpo no válido", 400)); }
  return esquema.parse(cuerpo);
}

/** Si el administrador definió ASISTENCIA_IPS_OFICINA, solo se ficha desde esas IP públicas. */
export function exigirRedOficina(ip: string | null) {
  const lista = (process.env.ASISTENCIA_IPS_OFICINA ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (lista.length === 0) return;
  if (!ip || !lista.includes(ip)) {
    throw new ErrorAsistencia("dispositivo_invalido", "Conéctate al wifi de la oficina para fichar");
  }
}
