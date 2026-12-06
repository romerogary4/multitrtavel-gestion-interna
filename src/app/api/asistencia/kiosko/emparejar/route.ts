import { z } from "zod";
import { db } from "@/db";
import { emparejarKiosko } from "@/lib/asistencia/kiosko";
import { auditar } from "@/lib/asistencia/auditoria";
import { COOKIE_KIOSKO, json, leerJson, limitar, rutaAbierta } from "@/lib/asistencia/servidor";

// POST /api/asistencia/kiosko/emparejar — la tablet canjea el código de un solo uso por su credencial.
export const POST = rutaAbierta(async (req, ip) => {
  limitar(`emparejar:${ip}`, 8, 10 * 60_000);
  const { codigo } = await leerJson(req, z.object({ codigo: z.string().min(6).max(20) }));
  const r = await emparejarKiosko(db, codigo);
  await auditar(db, { accion: "kiosko_emparejado", recursoTipo: "kiosko", recursoId: r.kioskoId, ip });
  const res = json({ ok: true, nombre: r.nombre });
  res.cookies.set(COOKIE_KIOSKO, r.secreto, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict",
    path: "/", maxAge: 60 * 60 * 24 * 365 * 3,
  });
  return res;
});
