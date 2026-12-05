import { createHash, randomBytes, randomInt } from "node:crypto";
import { and, eq, gt, isNotNull, isNull } from "drizzle-orm";
import { asistenciaKiosko, type AsistenciaKiosko } from "@/db/schema";
import { ErrorAsistencia, type Ejecutor } from "./tipos";

/**
 * La tablet de la oficina no es una persona: se empareja una vez con un código que genera el
 * administrador y desde entonces se identifica con un secreto propio (cookie httpOnly).
 * En base de datos solo se guardan los hashes del código y del secreto.
 */
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin 0/O/1/I para que se pueda teclear sin dudas
export const CODIGO_TTL_MS = 15 * 60_000;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const normalizar = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");

function generarCodigo(): string {
  let c = "";
  for (let i = 0; i < 8; i++) c += ALFABETO[randomInt(ALFABETO.length)];
  return c;
}

export const formatearCodigo = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;

export async function crearKiosko(ex: Ejecutor, nombre: string, adminId: string, ahora = new Date()) {
  const codigo = generarCodigo();
  const [k] = await ex.insert(asistenciaKiosko).values({
    nombre: nombre.trim().slice(0, 80),
    codigoHash: sha(codigo),
    codigoExpiraEn: new Date(ahora.getTime() + CODIGO_TTL_MS),
    creadoPor: adminId,
  }).returning({ id: asistenciaKiosko.id });
  return { kioskoId: k.id, codigo: formatearCodigo(codigo), expiraEn: new Date(ahora.getTime() + CODIGO_TTL_MS) };
}

/** Intercambia el código de un solo uso por el secreto permanente de la tablet. */
export async function emparejarKiosko(ex: Ejecutor, codigoIntroducido: string, ahora = new Date()) {
  const codigo = normalizar(codigoIntroducido);
  if (codigo.length !== 8) throw new ErrorAsistencia("kiosko_invalido", "Código no válido");
  const secreto = randomBytes(32).toString("base64url");
  // Una sola sentencia: comprueba el código, lo gasta y fija el secreto.
  const [k] = await ex.update(asistenciaKiosko)
    .set({ secretoHash: sha(secreto), emparejadoEn: ahora, codigoHash: null, codigoExpiraEn: null })
    .where(and(
      eq(asistenciaKiosko.codigoHash, sha(codigo)),
      gt(asistenciaKiosko.codigoExpiraEn, ahora),
      isNull(asistenciaKiosko.emparejadoEn),
      isNull(asistenciaKiosko.revocadoEn),
    ))
    .returning({ id: asistenciaKiosko.id, nombre: asistenciaKiosko.nombre });
  if (!k) throw new ErrorAsistencia("kiosko_invalido", "Código no válido o caducado");
  return { kioskoId: k.id, nombre: k.nombre, secreto };
}

/** Devuelve la tablet si el secreto es válido y no está revocada; si no, null. */
export async function autenticarKiosko(ex: Ejecutor, secreto: string | undefined | null): Promise<AsistenciaKiosko | null> {
  if (!secreto || secreto.length < 32 || secreto.length > 100) return null;
  const [k] = await ex.select().from(asistenciaKiosko).where(and(
    eq(asistenciaKiosko.secretoHash, sha(secreto)),
    isNotNull(asistenciaKiosko.emparejadoEn),
    isNull(asistenciaKiosko.revocadoEn),
  )).limit(1);
  return k ?? null;
}

export async function revocarKiosko(ex: Ejecutor, kioskoId: string, ahora = new Date()) {
  await ex.update(asistenciaKiosko)
    .set({ revocadoEn: ahora, secretoHash: null, codigoHash: null, codigoExpiraEn: null })
    .where(eq(asistenciaKiosko.id, kioskoId));
}
