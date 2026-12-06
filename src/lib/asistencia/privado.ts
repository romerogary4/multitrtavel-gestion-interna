import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { ErrorAsistencia } from "./tipos";

/**
 * Justificantes (bajas médicas): son datos de salud. Se guardan FUERA de /uploads y fuera del
 * código, en una carpeta privada que solo sirve un endpoint propio con control de acceso y auditoría.
 */
export const MAX_JUSTIFICANTE = 5 * 1024 * 1024;

export function carpetaPrivada() {
  return process.env.ASISTENCIA_PRIVADO_DIR || path.resolve(process.cwd(), "..", "multitravel-private", "justificantes");
}

type Tipo = { ext: string; mime: string };

/** Reconoce el tipo real por los primeros bytes (no se fía del nombre ni del Content-Type). */
export function detectarTipo(b: Buffer): Tipo | null {
  if (b.length > 4 && b.subarray(0, 4).toString("latin1") === "%PDF") return { ext: "pdf", mime: "application/pdf" };
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: "png", mime: "image/png" };
  return null;
}

export async function guardarJustificante(archivo: File) {
  if (archivo.size > MAX_JUSTIFICANTE) throw new ErrorAsistencia("datos_invalidos", "El archivo supera 5 MB");
  const buf = Buffer.from(await archivo.arrayBuffer());
  const t = detectarTipo(buf);
  if (!t) throw new ErrorAsistencia("datos_invalidos", "Solo se admiten PDF, JPG o PNG");
  const dir = carpetaPrivada();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const nombre = `${randomUUID()}.${t.ext}`;
  await writeFile(path.join(dir, nombre), buf, { mode: 0o600 });
  const original = (archivo.name || `justificante.${t.ext}`).replace(/[^\p{L}\p{N} ._-]/gu, "_").slice(0, 100);
  return { ruta: nombre, nombre: original, mime: t.mime };
}

export async function leerJustificante(ruta: string) {
  // La ruta guardada es solo un nombre generado por nosotros; se rechaza cualquier separador.
  if (!/^[0-9a-f-]{36}\.(pdf|jpg|png)$/.test(ruta)) throw new ErrorAsistencia("datos_invalidos", "Archivo no válido");
  const buf = await readFile(path.join(carpetaPrivada(), ruta));
  const t = detectarTipo(buf);
  return { buf, mime: t?.mime ?? "application/octet-stream" };
}
