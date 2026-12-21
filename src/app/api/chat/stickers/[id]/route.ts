import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ruta, json, fallo } from "@/lib/asistencia/servidor";
import { idValido } from "@/lib/chat/servidor";
import { leerAdjunto } from "@/lib/chat/archivos";

// GET → la imagen del sticker (cualquier persona con sesión; así se ven también los de mensajes antiguos).
export const GET = ruta({}, async ({ params }) => {
  const id = idValido(params.id);
  const r = await db.execute(sql`SELECT ruta, mime FROM chat_sticker WHERE id = ${id}::uuid`);
  const s = r.rows[0] as any;
  if (!s) return fallo("Sticker no encontrado", 404);
  const buf = await leerAdjunto(s.ruta);
  return new NextResponse(new Uint8Array(buf), {
    headers: { "Content-Type": s.mime, "Cache-Control": "private, max-age=86400, immutable", "X-Content-Type-Options": "nosniff" },
  });
});

// PATCH { activo } → guarda el sticker en MI colección (true) o lo quita de ella (false). El sticker en sí nunca se borra.
export const PATCH = ruta({}, async ({ session, params, req }) => {
  const id = idValido(params.id);
  const b = await req.json().catch(() => ({}));
  const activo = b?.activo !== false;
  const r = await db.execute(sql`SELECT 1 FROM chat_sticker WHERE id = ${id}::uuid`);
  if (!r.rows.length) return fallo("Sticker no encontrado", 404);
  await db.execute(sql`
    INSERT INTO chat_sticker_guardado (user_id, sticker_id, activo) VALUES (${session.user.id}, ${id}::uuid, ${activo})
    ON CONFLICT (user_id, sticker_id) DO UPDATE SET activo = ${activo}, guardado_en = CASE WHEN ${activo} THEN now() ELSE chat_sticker_guardado.guardado_en END`);
  return json({ ok: true });
});
