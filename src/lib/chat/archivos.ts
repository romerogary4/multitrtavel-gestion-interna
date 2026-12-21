import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { carpetaPrivada, detectarTipo } from "@/lib/asistencia/privado";

/** Archivos del chat: carpeta privada fuera de /uploads, solo servidos por un endpoint con control de acceso. */
export const MAX_ADJUNTO = 8 * 1024 * 1024;
export const MAX_ADJUNTOS = 4;

export function carpetaChat() {
  return process.env.CHAT_PRIVADO_DIR || path.join(carpetaPrivada(), "..", "chat");
}

export function tipoChat(b: Buffer): { ext: string; mime: string } | null {
  const base = detectarTipo(b);
  if (base) return base;
  if (b.length > 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return { ext: "webp", mime: "image/webp" };
  if (b.length > 6 && b.subarray(0, 4).toString("latin1") === "GIF8") return { ext: "gif", mime: "image/gif" };
  return null;
}

export async function guardarAdjunto(f: File) {
  if (f.size > MAX_ADJUNTO) throw new Error("Cada archivo puede pesar hasta 8 MB");
  const buf = Buffer.from(await f.arrayBuffer());
  const t = tipoChat(buf);
  if (!t) throw new Error("Solo se admiten fotos (JPG, PNG, WebP, GIF) y PDF");
  const dir = carpetaChat();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const ruta = `${randomUUID()}.${t.ext}`;
  await writeFile(path.join(dir, ruta), buf, { mode: 0o600 });
  const nombre = (f.name || `archivo.${t.ext}`).replace(/[^\p{L}\p{N} ._-]/gu, "_").slice(0, 100);
  return { ruta, nombre, mime: t.mime, bytes: buf.length };
}

export async function leerAdjunto(ruta: string) {
  if (!/^[0-9a-f-]{36}\.(pdf|jpg|png|webp|gif)$/.test(ruta)) throw new Error("Archivo no válido");
  return readFile(path.join(carpetaChat(), ruta));
}

export const MAX_STICKER = 2 * 1024 * 1024;

export async function guardarSticker(f: File) {
  if (f.size > MAX_STICKER) throw new Error("El sticker pesa demasiado (máximo 2 MB)");
  const buf = Buffer.from(await f.arrayBuffer());
  const t = tipoChat(buf);
  if (!t || !t.mime.startsWith("image/")) throw new Error("El sticker debe ser una imagen (PNG, JPG, WebP o GIF)");
  const dir = carpetaChat();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const ruta = `${randomUUID()}.${t.ext}`;
  await writeFile(path.join(dir, ruta), buf, { mode: 0o600 });
  return { ruta, mime: t.mime };
}
