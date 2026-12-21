import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { asistenciaTipoPausa } from "@/db/schema";
import { ruta, json, leerJson, limitar, exigirRedOficina } from "@/lib/asistencia/servidor";
import { consumirTokenQr, hashToken } from "@/lib/asistencia/qr";
import { verificarFichaje } from "@/lib/asistencia/webauthn";
import { registrarFichajeTx } from "@/lib/asistencia/cadena";
import type { EstadoJornada } from "@/lib/asistencia/estado";
import { ErrorAsistencia } from "@/lib/asistencia/tipos";
import { perfilDe } from "@/lib/asistencia/consultas";
import { horaMadrid } from "@/lib/asistencia/tiempo";

const Cuerpo = z.object({
  token: z.string().min(16).max(128),
  accion: z.enum(["entrada", "salida", "pausa_inicio", "pausa_fin"]),
  tipoPausaId: z.string().uuid().optional(),
  respuesta: z.any(),
});

// POST /api/asistencia/fichar — gasta el QR, comprueba el móvil (huella/cara/PIN) y registra el fichaje.
// Todo en una transacción: si algo falla, el QR no se gasta y no queda nada a medias.
export const POST = ruta({}, async ({ req, session, ip }) => {
  const u = session.user.id;
  limitar(`fichar:${u}`, 15, 60_000);
  const c = await leerJson(req, Cuerpo);
  exigirRedOficina(ip);

  const perfil = await perfilDe(db, u);
  if (!perfil.ficha) throw new ErrorAsistencia("datos_invalidos", "Tu perfil no tiene control de jornada activado");

  if (c.accion === "pausa_inicio") {
    if (!c.tipoPausaId) throw new ErrorAsistencia("pausa_sin_tipo", "Elige el tipo de pausa");
    const [p] = await db.select({ id: asistenciaTipoPausa.id }).from(asistenciaTipoPausa)
      .where(and(eq(asistenciaTipoPausa.id, c.tipoPausaId), eq(asistenciaTipoPausa.activo, true))).limit(1);
    if (!p) throw new ErrorAsistencia("pausa_sin_tipo", "Tipo de pausa no válido");
  }

  const ua = req.headers.get("user-agent");
  const fila = await db.transaction(async (tx) => {
    const t = await consumirTokenQr(tx, c.token, u);
    if (!t) throw new ErrorAsistencia("token_invalido", "Este QR ya se usó o ha caducado. Toca la pantalla de la tablet para generar uno nuevo y vuelve a escanear.");
    const { dispositivoId } = await verificarFichaje(tx, u, hashToken(c.token), c.respuesta);
    return registrarFichajeTx(tx, {
      userId: u, tipo: c.accion, tipoPausaId: c.accion === "pausa_inicio" ? c.tipoPausaId : null,
      origen: "qr", dispositivoId, kioskoId: t.kioskoId, qrTokenId: t.id, ip, userAgent: ua,
    });
  });

  const estado: EstadoJornada = { entrada: "trabajando", salida: "fuera", pausa_inicio: "en_pausa", pausa_fin: "trabajando" }[c.accion] as EstadoJornada;
  return json({ ok: true, tipo: fila.tipo, hora: horaMadrid(fila.ocurridoEn), estado });
});
