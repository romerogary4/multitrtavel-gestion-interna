import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { asistenciaDispositivo } from "@/db/schema";
import { ruta, json, fallo } from "@/lib/asistencia/servidor";
import { auditar } from "@/lib/asistencia/auditoria";

// DELETE /api/asistencia/dispositivos/:id — doy de baja uno de mis dispositivos (no se borra: queda revocado).
export const DELETE = ruta({}, async ({ session, params, ip }) => {
  const [d] = await db.update(asistenciaDispositivo).set({ estado: "revocado", revocadoEn: new Date() })
    .where(and(eq(asistenciaDispositivo.id, params.id), eq(asistenciaDispositivo.userId, session.user.id)))
    .returning({ id: asistenciaDispositivo.id });
  if (!d) return fallo("Dispositivo no encontrado", 404);
  await auditar(db, { actorId: session.user.id, accion: "dispositivo_baja_propia", recursoTipo: "dispositivo", recursoId: d.id, ip });
  return json({ ok: true });
});
