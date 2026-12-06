import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { asistenciaAusencia } from "@/db/schema";
import { ruta, json, fallo, leerJson } from "@/lib/asistencia/servidor";
import { auditar } from "@/lib/asistencia/auditoria";
import { crearNotificacion } from "@/lib/notificaciones";
import { hoyMadrid } from "@/lib/asistencia/tiempo";

const fmt = (f: string) => f.split("-").reverse().join("/");

// PATCH /api/asistencia/ausencias/:id — aprobar/rechazar (administrador) o cancelar (la persona o el administrador).
export const PATCH = ruta({}, async ({ req, session, params, ip }) => {
  const c = await leerJson(req, z.object({ accion: z.enum(["aprobar", "rechazar", "cancelar"]), comentario: z.string().max(500).optional() }));
  const esAdmin = session.user.rol === "administrador";
  const [a] = await db.select().from(asistenciaAusencia).where(eq(asistenciaAusencia.id, params.id)).limit(1);
  if (!a) return fallo("Solicitud no encontrada", 404);
  const ahora = new Date();

  if (c.accion === "cancelar") {
    if (!esAdmin && a.userId !== session.user.id) return fallo("No tienes permiso", 403);
    if (a.estado === "cancelada" || a.estado === "rechazada") return fallo("Ya no se puede cancelar");
    if (!esAdmin && a.estado === "aprobada" && a.desde <= hoyMadrid()) return fallo("Una ausencia ya empezada solo la puede cancelar el administrador");
    await db.update(asistenciaAusencia).set({ estado: "cancelada", actualizadoEn: ahora }).where(eq(asistenciaAusencia.id, a.id));
    await auditar(db, { actorId: session.user.id, accion: "ausencia_cancelada", recursoTipo: "ausencia", recursoId: a.id, ip });
    if (esAdmin && a.userId !== session.user.id) {
      await crearNotificacion({ tipo: "asistencia_ausencia_resuelta", paraAgenteId: a.userId, titulo: "↩️ Ausencia cancelada", mensaje: `Se canceló tu ausencia del ${fmt(a.desde)} al ${fmt(a.hasta)}.` });
    }
    return json({ ok: true, estado: "cancelada" });
  }

  if (!esAdmin) return fallo("No tienes permiso", 403);
  if (a.estado !== "pendiente") return fallo("Esta solicitud ya está resuelta");
  const estado = c.accion === "aprobar" ? "aprobada" : "rechazada";
  await db.update(asistenciaAusencia).set({
    estado, resueltaPor: session.user.id, resueltaEn: ahora, comentarioAdmin: c.comentario?.trim() || null, actualizadoEn: ahora,
  }).where(eq(asistenciaAusencia.id, a.id));
  await auditar(db, { actorId: session.user.id, accion: `ausencia_${estado}`, recursoTipo: "ausencia", recursoId: a.id, detalle: { persona: a.userId, tipo: a.tipo }, ip });
  await crearNotificacion({
    tipo: "asistencia_ausencia_resuelta", paraAgenteId: a.userId,
    titulo: estado === "aprobada" ? "✅ Solicitud aprobada" : "❌ Solicitud rechazada",
    mensaje: `Del ${fmt(a.desde)} al ${fmt(a.hasta)}${c.comentario ? ` · ${c.comentario}` : ""}`,
  });
  return json({ ok: true, estado });
});
