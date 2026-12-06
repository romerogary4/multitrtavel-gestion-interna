import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { asistenciaDispositivo } from "@/db/schema";
import { ruta, json } from "@/lib/asistencia/servidor";

// GET /api/asistencia/dispositivos — mis dispositivos
export const GET = ruta({}, async ({ session }) => {
  const filas = await db.select({
    id: asistenciaDispositivo.id, nombre: asistenciaDispositivo.nombre, tipo: asistenciaDispositivo.tipo,
    estado: asistenciaDispositivo.estado, creadoEn: asistenciaDispositivo.creadoEn, ultimoUsoEn: asistenciaDispositivo.ultimoUsoEn,
  }).from(asistenciaDispositivo).where(eq(asistenciaDispositivo.userId, session.user.id)).orderBy(desc(asistenciaDispositivo.creadoEn));
  return json({ dispositivos: filas });
});
