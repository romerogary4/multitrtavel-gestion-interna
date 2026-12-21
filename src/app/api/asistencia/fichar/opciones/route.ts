import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { asistenciaFichaje, asistenciaTipoPausa } from "@/db/schema";
import { ruta, json, leerJson, limitar, exigirRedOficina } from "@/lib/asistencia/servidor";
import { mirarTokenQr, hashToken } from "@/lib/asistencia/qr";
import { opcionesFichaje } from "@/lib/asistencia/webauthn";
import { accionesPermitidas, estadoDesdeUltimo } from "@/lib/asistencia/estado";
import { ErrorAsistencia } from "@/lib/asistencia/tipos";
import { perfilDe } from "@/lib/asistencia/consultas";

// POST /api/asistencia/fichar/opciones — con el QR escaneado, devuelve qué puedes hacer y el desafío del móvil.
export const POST = ruta({}, async ({ req, session, ip }) => {
  const u = session.user.id;
  limitar(`fichar-op:${u}`, 30, 60_000);
  const { token } = await leerJson(req, z.object({ token: z.string().min(16).max(128) }));
  exigirRedOficina(ip);

  const perfil = await perfilDe(db, u);
  if (!perfil.ficha) throw new ErrorAsistencia("datos_invalidos", "Tu perfil no tiene control de jornada activado");

  const t = await mirarTokenQr(db, token);
  if (!t) throw new ErrorAsistencia("token_invalido", "Este QR ha caducado. Toca la pantalla de la tablet para generar uno nuevo y vuelve a escanear.");

  const opciones = await opcionesFichaje(db, u, hashToken(token));
  const [ultimo] = await db.select({ tipo: asistenciaFichaje.tipo }).from(asistenciaFichaje).where(eq(asistenciaFichaje.userId, u))
    .orderBy(desc(asistenciaFichaje.ocurridoEn), desc(asistenciaFichaje.seq)).limit(1);
  const estado = estadoDesdeUltimo(ultimo?.tipo);
  const pausas = await db.select({ id: asistenciaTipoPausa.id, nombre: asistenciaTipoPausa.nombre, retribuida: asistenciaTipoPausa.retribuida })
    .from(asistenciaTipoPausa).where(eq(asistenciaTipoPausa.activo, true));

  return json({ opciones, estado, acciones: accionesPermitidas(estado), pausas, expiraEn: t.expiraEn.toISOString() });
});
