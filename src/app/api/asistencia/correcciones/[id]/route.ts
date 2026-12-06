import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { asistenciaCorreccion } from "@/db/schema";
import { ruta, json, fallo, leerJson } from "@/lib/asistencia/servidor";
import { auditar } from "@/lib/asistencia/auditoria";
import { crearNotificacion } from "@/lib/notificaciones";
import { prepararCorreccion } from "@/lib/asistencia/correcciones";
import { registrarFichajeTx } from "@/lib/asistencia/cadena";

// PATCH — el administrador aprueba o rechaza; la persona puede retirar la suya mientras esté pendiente.
// Al aprobar se AÑADEN fichajes (origen "corrección") a la cadena: lo anterior no se toca ni se borra.
export const PATCH = ruta({}, async ({ req, session, params, ip }) => {
  const c = await leerJson(req, z.object({ accion: z.enum(["aprobar", "rechazar", "cancelar"]), comentario: z.string().max(500).optional() }));
  const esAdmin = session.user.rol === "administrador";
  const [corr] = await db.select().from(asistenciaCorreccion).where(eq(asistenciaCorreccion.id, params.id)).limit(1);
  if (!corr) return fallo("Corrección no encontrada", 404);
  if (corr.estado !== "pendiente") return fallo("Esta corrección ya está resuelta");
  const ahora = new Date();

  if (c.accion === "cancelar") {
    if (corr.userId !== session.user.id && !esAdmin) return fallo("No tienes permiso", 403);
    await db.update(asistenciaCorreccion).set({ estado: "cancelada", resueltaEn: ahora, resueltaPor: session.user.id }).where(eq(asistenciaCorreccion.id, corr.id));
    await auditar(db, { actorId: session.user.id, accion: "correccion_cancelada", recursoTipo: "correccion", recursoId: corr.id, ip });
    return json({ ok: true, estado: "cancelada" });
  }
  if (!esAdmin) return fallo("No tienes permiso", 403);

  if (c.accion === "rechazar") {
    await db.update(asistenciaCorreccion).set({ estado: "rechazada", resueltaPor: session.user.id, resueltaEn: ahora, comentarioAdmin: c.comentario?.trim() || null }).where(eq(asistenciaCorreccion.id, corr.id));
  } else {
    await db.transaction(async (tx) => {
      // Se vuelve a comprobar con los fichajes de ese día tal como están ahora.
      const { nuevos } = await prepararCorreccion(tx, corr.userId, corr.fecha, corr.eventos);
      for (const e of nuevos) {
        await registrarFichajeTx(tx, { userId: corr.userId, tipo: e.tipo, tipoPausaId: e.tipoPausaId, origen: "correccion", ocurridoEn: e.ocurridoEn, correccionId: corr.id, ip });
      }
      await tx.update(asistenciaCorreccion).set({ estado: "aprobada", resueltaPor: session.user.id, resueltaEn: ahora, comentarioAdmin: c.comentario?.trim() || null }).where(eq(asistenciaCorreccion.id, corr.id));
    });
  }
  await auditar(db, { actorId: session.user.id, accion: `correccion_${c.accion === "aprobar" ? "aprobada" : "rechazada"}`, recursoTipo: "correccion", recursoId: corr.id, detalle: { persona: corr.userId, fecha: corr.fecha }, ip });
  await crearNotificacion({
    tipo: "asistencia_correccion_resuelta", paraAgenteId: corr.userId,
    titulo: c.accion === "aprobar" ? "✅ Corrección aprobada" : "❌ Corrección rechazada",
    mensaje: `Día ${corr.fecha.split("-").reverse().join("/")}${c.comentario ? ` · ${c.comentario}` : ""}`,
  });
  return json({ ok: true, estado: c.accion === "aprobar" ? "aprobada" : "rechazada" });
});
