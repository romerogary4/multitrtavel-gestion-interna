import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { asistenciaCorreccion, user } from "@/db/schema";
import { ruta, json, fallo, leerJson, limitar } from "@/lib/asistencia/servidor";
import { auditar } from "@/lib/asistencia/auditoria";
import { crearNotificacion } from "@/lib/notificaciones";
import { prepararCorreccion } from "@/lib/asistencia/correcciones";

// GET — mis correcciones (administrador: todas, con el día tal como está registrado)
export const GET = ruta({}, async ({ session }) => {
  const esAdmin = session.user.rol === "administrador";
  const filas = await db.select({ c: asistenciaCorreccion, nombre: user.name })
    .from(asistenciaCorreccion).innerJoin(user, eq(user.id, asistenciaCorreccion.userId))
    .where(esAdmin ? undefined : eq(asistenciaCorreccion.userId, session.user.id))
    .orderBy(desc(asistenciaCorreccion.creadoEn)).limit(200);
  return json({ correcciones: filas.map(({ c, nombre }) => ({ ...c, nombre })) });
});

const Crear = z.object({
  fecha: z.string(),
  motivo: z.string().min(5, "Explica el motivo").max(500),
  eventos: z.array(z.object({
    tipo: z.enum(["entrada", "salida", "pausa_inicio", "pausa_fin"]),
    hora: z.string(), tipoPausaId: z.string().uuid().optional(),
  })).min(1).max(12),
});

// POST — la persona pide añadir fichajes que faltan (p. ej. salida olvidada). Los aprueba el administrador.
export const POST = ruta({}, async ({ req, session, ip }) => {
  limitar(`corr:${session.user.id}`, 10, 10 * 60_000);
  const c = await leerJson(req, Crear);
  const u = session.user.id;
  const [dup] = await db.select({ id: asistenciaCorreccion.id }).from(asistenciaCorreccion)
    .where(and(eq(asistenciaCorreccion.userId, u), eq(asistenciaCorreccion.fecha, c.fecha), eq(asistenciaCorreccion.estado, "pendiente"))).limit(1);
  if (dup) return fallo("Ya tienes una corrección pendiente para ese día");

  await prepararCorreccion(db, u, c.fecha, c.eventos);
  const [fila] = await db.insert(asistenciaCorreccion).values({ userId: u, fecha: c.fecha, eventos: c.eventos, motivo: c.motivo.trim() }).returning();
  await auditar(db, { actorId: u, accion: "correccion_solicitada", recursoTipo: "correccion", recursoId: fila.id, detalle: { fecha: c.fecha }, ip });
  await crearNotificacion({
    tipo: "asistencia_correccion_solicitada", paraAdmin: true,
    titulo: "✏️ Corrección de fichaje",
    mensaje: `${session.user.name} pide corregir el ${c.fecha.split("-").reverse().join("/")}: ${c.eventos.map((e) => `${e.tipo.replace("_", " ")} ${e.hora}`).join(", ")}`,
  });
  return json({ ok: true, id: fila.id }, 201);
});

