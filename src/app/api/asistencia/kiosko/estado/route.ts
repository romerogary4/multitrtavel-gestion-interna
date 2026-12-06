import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { asistenciaFichaje, user } from "@/db/schema";
import { autenticarKiosko } from "@/lib/asistencia/kiosko";
import { COOKIE_KIOSKO, fallo, json, rutaAbierta } from "@/lib/asistencia/servidor";
import { horaMadrid } from "@/lib/asistencia/tiempo";

// GET /api/asistencia/kiosko/estado — últimos fichajes hechos con esta tablet (solo nombre de pila y hora).
export const GET = rutaAbierta(async (req) => {
  const k = await autenticarKiosko(db, req.cookies.get(COOKIE_KIOSKO)?.value);
  if (!k) return fallo("Tablet no emparejada", 401, { codigo: "no_emparejada" });
  const filas = await db
    .select({ id: asistenciaFichaje.id, tipo: asistenciaFichaje.tipo, en: asistenciaFichaje.registradoEn, nombre: user.name })
    .from(asistenciaFichaje)
    .innerJoin(user, eq(user.id, asistenciaFichaje.userId))
    .where(eq(asistenciaFichaje.kioskoId, k.id))
    .orderBy(desc(asistenciaFichaje.registradoEn))
    .limit(6);
  return json({
    ahora: new Date().toISOString(),
    ultimos: filas.map((f) => ({ id: f.id, tipo: f.tipo, hora: horaMadrid(f.en), nombre: f.nombre.split(" ")[0] })),
  });
});
