import { createHash } from "node:crypto";
import { asc, desc, eq, sql } from "drizzle-orm";
import { asistenciaFichaje, type AsistenciaFichaje } from "@/db/schema";
import { ErrorAsistencia, type Ejecutor, type Tx, type TipoEvento } from "./tipos";
import { estadoDesdeUltimo, estadoTras } from "./estado";
import type { DB } from "@/db";

/**
 * Registro de jornada encadenado.
 * Cada fichaje guarda el hash del anterior de esa misma persona (hashPrevio) y su propio hash.
 * Si alguien alterase una fila directamente en la base de datos (saltándose el trigger),
 * verificarCadena() lo detecta porque el hash dejaría de coincidir.
 */

export type DatosHash = {
  userId: string; seq: number; tipo: TipoEvento; tipoPausaId: string | null;
  ocurridoEn: Date; registradoEn: Date; origen: "qr" | "correccion";
  dispositivoId: string | null; kioskoId: string | null; qrTokenId: string | null; correccionId: string | null;
  ip: string | null; userAgent: string | null; hashPrevio: string | null;
};

/** Representación canónica: un array de valores en orden fijo (no depende del orden de claves). */
export function canonico(d: DatosHash): string {
  return JSON.stringify([
    1, d.userId, d.seq, d.tipo, d.tipoPausaId,
    d.ocurridoEn.toISOString(), d.registradoEn.toISOString(), d.origen,
    d.dispositivoId, d.kioskoId, d.qrTokenId, d.correccionId,
    d.ip, d.userAgent, d.hashPrevio,
  ]);
}

export const calcularHash = (d: DatosHash) => createHash("sha256").update(canonico(d)).digest("hex");

export type NuevoFichaje = {
  userId: string;
  tipo: TipoEvento;
  tipoPausaId?: string | null;
  origen: "qr" | "correccion";
  /** Solo para correcciones aprobadas. En fichajes por QR se ignora: manda el reloj del servidor. */
  ocurridoEn?: Date;
  dispositivoId?: string | null;
  kioskoId?: string | null;
  qrTokenId?: string | null;
  correccionId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
};

const recortar = (s: string | null | undefined, n: number) => (s ? s.slice(0, n) : null);

/** Debe llamarse dentro de una transacción. Serializa los fichajes de una misma persona. */
export async function registrarFichajeTx(tx: Tx, f: NuevoFichaje): Promise<AsistenciaFichaje> {
  if (f.tipo === "pausa_inicio" && !f.tipoPausaId) {
    throw new ErrorAsistencia("pausa_sin_tipo", "Hay que indicar el tipo de pausa");
  }
  if (f.origen === "correccion" && (!f.ocurridoEn || !f.correccionId)) {
    throw new ErrorAsistencia("datos_invalidos", "Una corrección necesita la hora y su solicitud");
  }

  // Un solo fichaje a la vez por persona: evita dos entradas simultáneas y roturas de la cadena.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${f.userId}, 7))`);

  const [ultimo] = await tx
    .select()
    .from(asistenciaFichaje)
    .where(eq(asistenciaFichaje.userId, f.userId))
    .orderBy(desc(asistenciaFichaje.seq))
    .limit(1);

  if (f.origen === "qr") {
    // El estado actual es el del último evento en el tiempo, no el último insertado.
    const [ultimoEnElTiempo] = await tx
      .select({ tipo: asistenciaFichaje.tipo })
      .from(asistenciaFichaje)
      .where(eq(asistenciaFichaje.userId, f.userId))
      .orderBy(desc(asistenciaFichaje.ocurridoEn), desc(asistenciaFichaje.seq))
      .limit(1);
    const estado = estadoDesdeUltimo(ultimoEnElTiempo?.tipo);
    if (!estadoTras(estado, f.tipo)) {
      throw new ErrorAsistencia("transicion_invalida", `No se puede registrar "${f.tipo}" estando "${estado}"`);
    }
  }

  const registradoEn = new Date();
  const ocurridoEn = f.origen === "qr" ? registradoEn : (f.ocurridoEn as Date);
  const datos: DatosHash = {
    userId: f.userId,
    seq: (ultimo?.seq ?? 0) + 1,
    tipo: f.tipo,
    tipoPausaId: f.tipoPausaId ?? null,
    ocurridoEn,
    registradoEn,
    origen: f.origen,
    dispositivoId: f.dispositivoId ?? null,
    kioskoId: f.kioskoId ?? null,
    qrTokenId: f.qrTokenId ?? null,
    correccionId: f.correccionId ?? null,
    ip: recortar(f.ip, 64),
    userAgent: recortar(f.userAgent, 300),
    hashPrevio: ultimo?.hash ?? null,
  };
  const hash = calcularHash(datos);

  const [fila] = await tx.insert(asistenciaFichaje).values({ ...datos, hash }).returning();
  return fila;
}

export function registrarFichaje(db: DB, f: NuevoFichaje): Promise<AsistenciaFichaje> {
  return db.transaction((tx) => registrarFichajeTx(tx, f));
}

export type ResultadoCadena = {
  ok: boolean;
  total: number;
  errores: { userId: string; seq: number; problema: string }[];
};

/** Recorre la cadena de una persona (o de todas) y comprueba números de orden, enlaces y hashes. */
export async function verificarCadena(ex: Ejecutor, userId?: string): Promise<ResultadoCadena> {
  const filas = await ex
    .select()
    .from(asistenciaFichaje)
    .where(userId ? eq(asistenciaFichaje.userId, userId) : undefined)
    .orderBy(asc(asistenciaFichaje.userId), asc(asistenciaFichaje.seq));

  const errores: ResultadoCadena["errores"] = [];
  let actual: string | null = null;
  let previo: AsistenciaFichaje | null = null;

  for (const r of filas) {
    if (r.userId !== actual) { actual = r.userId; previo = null; }
    const esperadoSeq = (previo?.seq ?? 0) + 1;
    if (r.seq !== esperadoSeq) errores.push({ userId: r.userId, seq: r.seq, problema: `salto de numeración (esperaba ${esperadoSeq})` });
    if ((r.hashPrevio ?? null) !== (previo?.hash ?? null)) errores.push({ userId: r.userId, seq: r.seq, problema: "el enlace con el fichaje anterior no coincide" });
    const recalculado = calcularHash({
      userId: r.userId, seq: r.seq, tipo: r.tipo, tipoPausaId: r.tipoPausaId,
      ocurridoEn: r.ocurridoEn, registradoEn: r.registradoEn, origen: r.origen,
      dispositivoId: r.dispositivoId, kioskoId: r.kioskoId, qrTokenId: r.qrTokenId, correccionId: r.correccionId,
      ip: r.ip, userAgent: r.userAgent, hashPrevio: r.hashPrevio,
    });
    if (recalculado !== r.hash) errores.push({ userId: r.userId, seq: r.seq, problema: "el contenido no coincide con su hash (fila alterada)" });
    previo = r;
  }
  return { ok: errores.length === 0, total: filas.length, errores };
}
