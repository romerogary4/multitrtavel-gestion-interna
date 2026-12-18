import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ruta, fallo } from "@/lib/asistencia/servidor";
import { esSupervisor, conversacionDe, idValido } from "@/lib/chat/servidor";
import { leerAdjunto } from "@/lib/chat/archivos";

// GET — sirve el archivo solo a quien participa en la conversación.
export const GET = ruta({}, async ({ session, params }) => {
  const id = idValido(params.id);
  const r = await db.execute(sql`SELECT a.ruta, a.nombre, a.mime, m.conversacion_id, m.retirado_en FROM chat_adjunto a JOIN chat_mensaje m ON m.id = a.mensaje_id WHERE a.id = ${id}::uuid`);
  const a = r.rows[0] as any;
  if (!a) return fallo("Archivo no encontrado", 404);
  await conversacionDe(a.conversacion_id, session.user.id, { supervisor: esSupervisor(session.user.email), lectura: true });
  if (a.retirado_en) return fallo("Mensaje retirado", 410);
  const buf = await leerAdjunto(a.ruta);
  const imagen = a.mime.startsWith("image/");
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": a.mime,
      "Content-Disposition": `${imagen ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(a.nombre)}`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
