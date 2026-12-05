import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Firmas HMAC para estados sin guardar nada en base de datos (p. ej. el desafío de registro de
 * un dispositivo). La clave se deriva de BETTER_AUTH_SECRET con un contexto propio, de modo que
 * no se reutiliza tal cual la del login.
 */
function clave(): Buffer {
  const secreto = process.env.BETTER_AUTH_SECRET;
  if (!secreto || secreto.length < 16) throw new Error("BETTER_AUTH_SECRET no configurado o demasiado corto");
  return createHmac("sha256", secreto).update("multitravel-asistencia-v1").digest();
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");

export function firmar(payload: Record<string, unknown>, ttlMs: number, ahora = Date.now()): string {
  const cuerpo = b64(JSON.stringify({ ...payload, exp: ahora + ttlMs }));
  const firma = b64(createHmac("sha256", clave()).update(cuerpo).digest());
  return `${cuerpo}.${firma}`;
}

export function verificarFirma<T extends Record<string, unknown>>(token: string, ahora = Date.now()): T | null {
  if (typeof token !== "string" || token.length > 4096) return null;
  const partes = token.split(".");
  if (partes.length !== 2) return null;
  const [cuerpo, firma] = partes;
  const esperada = createHmac("sha256", clave()).update(cuerpo).digest();
  let recibida: Buffer;
  try { recibida = Buffer.from(firma, "base64url"); } catch { return null; }
  if (recibida.length !== esperada.length || !timingSafeEqual(recibida, esperada)) return null;
  try {
    const payload = JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf8"));
    if (typeof payload.exp !== "number" || payload.exp < ahora) return null;
    return payload as T;
  } catch { return null; }
}

/** Valor determinista derivado de la clave (para desafíos que se pueden recalcular en el servidor). */
export function derivar(...partes: string[]): Buffer {
  return createHmac("sha256", clave()).update(partes.join("|")).digest();
}
