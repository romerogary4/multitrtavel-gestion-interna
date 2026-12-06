import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { asistenciaAusencia } from "@/db/schema";
import { ruta, json, fallo, limitar } from "@/lib/asistencia/servidor";
import { auditar } from "@/lib/asistencia/auditoria";
import { guardarJustificante, leerJustificante } from "@/lib/asistencia/privado";

// GET: descarga del justificante. Solo la propia persona o el administrador; cada lectura queda auditada.
export const GET = ruta({}, async ({ session, params, ip }) => {
  const [a] = await db.select().from(asistenciaAusencia).where(eq(asistenciaAusencia.id, params.id)).limit(1);
  const permitido = a && (a.userId === session.user.id || session.user.rol === "administrador");
  if (!a || !permitido || !a.justificanteRuta) return fallo("No encontrado", 404);
  // Si no se puede dejar constancia del acceso, no se sirve el archivo.
  await auditar(db, { actorId: session.user.id, accion: "justificante_leido", recursoTipo: "ausencia", recursoId: a.id, detalle: { persona: a.userId }, ip });
  const { buf, mime } = await leerJustificante(a.justificanteRuta);
  const nombre = encodeURIComponent(a.justificanteNombre || "justificante");
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename*=UTF-8''${nombre}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
});

// POST: subir (o sustituir) el justificante. multipart/form-data con el campo "archivo".
export const POST = ruta({}, async ({ req, session, params, ip }) => {
  limitar(`just:${session.user.id}`, 10, 10 * 60_000);
  const [a] = await db.select().from(asistenciaAusencia).where(eq(asistenciaAusencia.id, params.id)).limit(1);
  if (!a || (a.userId !== session.user.id && session.user.rol !== "administrador")) return fallo("No encontrado", 404);
  const form = await req.formData().catch(() => null);
  const archivo = form?.get("archivo");
  if (!(archivo instanceof File)) return fallo("Falta el archivo");
  const g = await guardarJustificante(archivo);
  await db.update(asistenciaAusencia).set({ justificanteRuta: g.ruta, justificanteNombre: g.nombre, actualizadoEn: new Date() }).where(eq(asistenciaAusencia.id, a.id));
  await auditar(db, { actorId: session.user.id, accion: "justificante_subido", recursoTipo: "ausencia", recursoId: a.id, detalle: { persona: a.userId }, ip });
  return json({ ok: true });
});
