import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { asistenciaQrToken } from "@/db/schema";
import type { Ejecutor, Tx } from "./tipos";

/**
 * Tokens del QR dinámico. La tablet los genera, viven pocos segundos y valen para un solo
 * fichaje. En base de datos solo se guarda el hash: aunque alguien leyese la tabla no podría
 * reconstruir un QR válido.
 */
// El QR solo aparece cuando alguien toca la tablet; dura lo bastante para escanear y verificar con el móvil.
export const QR_TTL_MS = 90_000;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function crearTokenQr(ex: Ejecutor, kioskoId: string, ahora = new Date()) {
  const token = randomBytes(24).toString("base64url");
  const expiraEn = new Date(ahora.getTime() + QR_TTL_MS);
  await ex.insert(asistenciaQrToken).values({ kioskoId, tokenHash: hashToken(token), expiraEn });
  return { token, expiraEn };
}

/** Consulta sin gastar el token: ¿existe, no ha caducado y no se ha usado? */
export async function mirarTokenQr(ex: Ejecutor, token: string, ahora = new Date()) {
  if (typeof token !== "string" || token.length < 16 || token.length > 128) return null;
  const [t] = await ex
    .select({ id: asistenciaQrToken.id, kioskoId: asistenciaQrToken.kioskoId, expiraEn: asistenciaQrToken.expiraEn })
    .from(asistenciaQrToken)
    .where(and(
      eq(asistenciaQrToken.tokenHash, hashToken(token)),
      isNull(asistenciaQrToken.usadoEn),
      gt(asistenciaQrToken.expiraEn, ahora),
    ))
    .limit(1);
  return t ?? null;
}

/**
 * Gasta el token de forma atómica: una sola sentencia que comprueba y marca a la vez.
 * Si dos personas escanean el mismo QR a la vez, solo una recibe resultado; la otra recibe null.
 */
export async function consumirTokenQr(tx: Tx, token: string, userId: string, ahora = new Date()) {
  if (typeof token !== "string" || token.length < 16 || token.length > 128) return null;
  const [t] = await tx
    .update(asistenciaQrToken)
    .set({ usadoEn: ahora, usadoPor: userId })
    .where(and(
      eq(asistenciaQrToken.tokenHash, hashToken(token)),
      isNull(asistenciaQrToken.usadoEn),
      gt(asistenciaQrToken.expiraEn, ahora),
    ))
    .returning({ id: asistenciaQrToken.id, kioskoId: asistenciaQrToken.kioskoId });
  return t ?? null;
}

/** Limpieza: los tokens caducados hace más de un día ya no sirven para nada. */
export async function purgarTokensCaducados(ex: Ejecutor, ahora = new Date()) {
  // Solo los que nunca se usaron: los usados están enlazados a un fichaje (prueba de cómo se fichó) y no se borran.
  await ex.delete(asistenciaQrToken).where(and(isNull(asistenciaQrToken.usadoEn), lt(asistenciaQrToken.expiraEn, new Date(ahora.getTime() - 86_400_000))));
}
