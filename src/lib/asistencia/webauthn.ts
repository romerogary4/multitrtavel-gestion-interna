import { randomBytes } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type { AuthenticationResponseJSON, AuthenticatorTransportFuture, RegistrationResponseJSON } from "@simplewebauthn/server";
import { asistenciaDispositivo, type AsistenciaDispositivo } from "@/db/schema";
import { ErrorAsistencia, type Ejecutor } from "./tipos";
import { derivar, firmar, verificarFirma } from "./firma";

/**
 * Dispositivos autorizados (passkeys / WebAuthn).
 * - La clave privada nunca sale del móvil y solo se usa tras huella, cara o PIN (userVerification obligatoria).
 * - Un dispositivo nuevo queda "pendiente" hasta que el administrador lo aprueba.
 * - El desafío del fichaje se deriva del token del QR y de la persona: la firma solo vale para
 *   ese QR y ese usuario.
 */

function rp() {
  const url = process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (!url) throw new Error("BETTER_AUTH_URL no configurado");
  const u = new URL(url);
  return { rpID: u.hostname, origin: u.origin, rpName: "MultiTravel Cherry Matute" };
}

const aB64 = (b: Uint8Array) => Buffer.from(b).toString("base64url");
const deB64 = (s: string) => new Uint8Array(Buffer.from(s, "base64url"));

// ─── Registro de un dispositivo nuevo ─────────────────────────────────────────

export async function opcionesRegistro(ex: Ejecutor, usuario: { id: string; email: string; name: string }) {
  const { rpID, rpName } = rp();
  const existentes = await ex.select({ id: asistenciaDispositivo.credentialId, t: asistenciaDispositivo.transportes })
    .from(asistenciaDispositivo)
    .where(and(eq(asistenciaDispositivo.userId, usuario.id), ne(asistenciaDispositivo.estado, "revocado")));

  const desafio = randomBytes(32);
  const opciones = await generateRegistrationOptions({
    rpID, rpName,
    userName: usuario.email,
    userDisplayName: usuario.name,
    userID: new Uint8Array(Buffer.from(usuario.id)),
    challenge: desafio,
    attestationType: "none",
    excludeCredentials: existentes.map((e) => ({ id: e.id, transports: (e.t ?? undefined) as AuthenticatorTransportFuture[] | undefined })),
    authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
    timeout: 120_000,
  });
  // El desafío viaja firmado y con caducidad: no hace falta guardarlo en base de datos.
  const estado = firmar({ u: usuario.id, ch: opciones.challenge, k: "registro" }, 5 * 60_000);
  return { opciones, estado };
}

export async function verificarRegistro(
  ex: Ejecutor,
  usuarioId: string,
  respuesta: RegistrationResponseJSON,
  estado: string,
  datos: { nombre: string; tipo: "personal" | "asignado" }
): Promise<AsistenciaDispositivo> {
  const p = verificarFirma<{ u: string; ch: string; k: string }>(estado);
  if (!p || p.k !== "registro" || p.u !== usuarioId) {
    throw new ErrorAsistencia("verificacion_fallida", "La solicitud de registro caducó. Inténtalo de nuevo.");
  }
  const { rpID, origin } = rp();
  let info;
  try {
    info = await verifyRegistrationResponse({
      response: respuesta,
      expectedChallenge: p.ch,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
  } catch {
    throw new ErrorAsistencia("verificacion_fallida", "No se pudo verificar el dispositivo");
  }
  if (!info.verified || !info.registrationInfo) {
    throw new ErrorAsistencia("verificacion_fallida", "No se pudo verificar el dispositivo");
  }
  const c = info.registrationInfo.credential;
  const [d] = await ex.insert(asistenciaDispositivo).values({
    userId: usuarioId,
    tipo: datos.tipo,
    nombre: datos.nombre.trim().slice(0, 80) || "Dispositivo",
    credentialId: c.id,
    clavePublica: aB64(c.publicKey),
    contador: c.counter,
    transportes: (c.transports ?? []) as string[],
    estado: "pendiente",
  }).returning();
  return d;
}

// ─── Autenticación al fichar ──────────────────────────────────────────────────

const desafioFichaje = (tokenHash: string, userId: string) => derivar("fichaje", tokenHash, userId);

export async function opcionesFichaje(ex: Ejecutor, userId: string, tokenHash: string) {
  const { rpID } = rp();
  const aprobados = await ex.select().from(asistenciaDispositivo)
    .where(and(eq(asistenciaDispositivo.userId, userId), eq(asistenciaDispositivo.estado, "aprobado")));
  if (aprobados.length === 0) {
    throw new ErrorAsistencia("dispositivo_invalido", "No tienes ningún dispositivo autorizado. Regístralo y pide al administrador que lo apruebe.");
  }
  return generateAuthenticationOptions({
    rpID,
    challenge: new Uint8Array(desafioFichaje(tokenHash, userId)),
    allowCredentials: aprobados.map((d) => ({ id: d.credentialId, transports: (d.transportes ?? undefined) as AuthenticatorTransportFuture[] | undefined })),
    userVerification: "required",
    timeout: 60_000,
  });
}

/**
 * Verifica la firma del móvil. Solo acepta dispositivos de esa persona en estado "aprobado".
 * Devuelve el id del dispositivo para dejarlo anotado en el fichaje.
 */
export async function verificarFichaje(
  ex: Ejecutor,
  userId: string,
  tokenHash: string,
  respuesta: AuthenticationResponseJSON,
  ahora = new Date()
): Promise<{ dispositivoId: string }> {
  const [d] = await ex.select().from(asistenciaDispositivo).where(and(
    eq(asistenciaDispositivo.credentialId, String(respuesta?.id ?? "")),
    eq(asistenciaDispositivo.userId, userId),
    eq(asistenciaDispositivo.estado, "aprobado"),
  )).limit(1);
  if (!d) throw new ErrorAsistencia("dispositivo_invalido", "Este dispositivo no está autorizado para fichar");

  const { rpID, origin } = rp();
  let r;
  try {
    r = await verifyAuthenticationResponse({
      response: respuesta,
      expectedChallenge: aB64(desafioFichaje(tokenHash, userId)),
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: {
        id: d.credentialId,
        publicKey: deB64(d.clavePublica) as any,
        counter: d.contador,
        transports: (d.transportes ?? undefined) as AuthenticatorTransportFuture[] | undefined,
      },
      requireUserVerification: true,
    });
  } catch {
    throw new ErrorAsistencia("verificacion_fallida", "No se pudo verificar tu identidad en este dispositivo");
  }
  if (!r.verified) throw new ErrorAsistencia("verificacion_fallida", "No se pudo verificar tu identidad en este dispositivo");

  await ex.update(asistenciaDispositivo)
    .set({ contador: r.authenticationInfo.newCounter, ultimoUsoEn: ahora })
    .where(eq(asistenciaDispositivo.id, d.id));
  return { dispositivoId: d.id };
}
