import { eq } from "drizzle-orm";
import { db } from "@/db";
import { asistenciaKiosko } from "@/db/schema";
import { autenticarKiosko } from "@/lib/asistencia/kiosko";
import { crearTokenQr, purgarTokensCaducados } from "@/lib/asistencia/qr";
import { COOKIE_KIOSKO, fallo, json, rutaAbierta } from "@/lib/asistencia/servidor";

// GET /api/asistencia/kiosko/qr — la tablet pide un token nuevo (vive 30 s, vale para un fichaje).
export const GET = rutaAbierta(async (req) => {
  const k = await autenticarKiosko(db, req.cookies.get(COOKIE_KIOSKO)?.value);
  if (!k) return fallo("Tablet no emparejada", 401, { codigo: "no_emparejada" });
  const { token, expiraEn } = await crearTokenQr(db, k.id);
  await db.update(asistenciaKiosko).set({ ultimoLatidoEn: new Date() }).where(eq(asistenciaKiosko.id, k.id));
  if (Math.random() < 0.02) await purgarTokensCaducados(db);
  const base = (process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
  return json({ url: `${base}/fichar?t=${token}`, expiraEn: expiraEn.toISOString(), nombre: k.nombre });
});
