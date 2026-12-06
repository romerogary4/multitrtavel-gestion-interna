import { z } from "zod";
import { db } from "@/db";
import { ruta, json, leerJson, limitar } from "@/lib/asistencia/servidor";
import { verificarRegistro } from "@/lib/asistencia/webauthn";
import { auditar } from "@/lib/asistencia/auditoria";
import { crearNotificacion } from "@/lib/notificaciones";

// POST /api/asistencia/dispositivos/verificar — termina el alta. Queda "pendiente" hasta que el admin lo apruebe.
export const POST = ruta({}, async ({ req, session, ip }) => {
  limitar(`disp-ver:${session.user.id}`, 10, 10 * 60_000);
  const c = await leerJson(req, z.object({ respuesta: z.any(), estado: z.string().max(4096), nombre: z.string().min(1).max(80) }));
  const d = await db.transaction(async (tx) => {
    const fila = await verificarRegistro(tx, session.user.id, c.respuesta, c.estado, { nombre: c.nombre, tipo: "personal" });
    await auditar(tx, { actorId: session.user.id, accion: "dispositivo_registrado", recursoTipo: "dispositivo", recursoId: fila.id, detalle: { nombre: fila.nombre }, ip });
    return fila;
  });
  await crearNotificacion({
    tipo: "asistencia_dispositivo_pendiente", paraAdmin: true,
    titulo: "📱 Dispositivo pendiente de aprobar",
    mensaje: `${session.user.name} ha registrado "${d.nombre}" para fichar.`,
  });
  return json({ ok: true, id: d.id, estado: d.estado });
});
