import { and, asc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { asistenciaAusencia, asistenciaCuadrante, asistenciaFichaje, asistenciaPerfil, asistenciaTurno, user } from "@/db/schema";
import { ruta, json } from "@/lib/asistencia/servidor";
import { estadoDesdeUltimo } from "@/lib/asistencia/estado";
import { horaMadrid, hoyMadrid, instanteDesdeMadrid, sumarDias } from "@/lib/asistencia/tiempo";
import type { TipoEvento } from "@/lib/asistencia/tipos";

// GET /api/asistencia/admin/ahora — quién está dentro, en pausa, fuera o sin fichar. Solo lectura.
export const GET = ruta({ admin: true }, async () => {
  const hoy = hoyMadrid();
  const [personas, fichajes, cuadrante, turnos, ausencias] = await Promise.all([
    db.select({ id: user.id, nombre: user.name, perfil: asistenciaPerfil }).from(user)
      .innerJoin(asistenciaPerfil, eq(asistenciaPerfil.userId, user.id))
      .where(and(eq(user.activo, true), eq(asistenciaPerfil.ficha, true))).orderBy(asc(user.name)),
    db.select().from(asistenciaFichaje).where(gte(asistenciaFichaje.ocurridoEn, instanteDesdeMadrid(sumarDias(hoy, -1)))).orderBy(asc(asistenciaFichaje.ocurridoEn), asc(asistenciaFichaje.seq)),
    db.select().from(asistenciaCuadrante).where(eq(asistenciaCuadrante.fecha, hoy)),
    db.select().from(asistenciaTurno),
    db.select().from(asistenciaAusencia).where(and(eq(asistenciaAusencia.estado, "aprobada"), lte(asistenciaAusencia.desde, hoy), gte(asistenciaAusencia.hasta, hoy))),
  ]);
  const turnoPorId = new Map(turnos.map((t) => [t.id, t]));
  const ahoraMin = (() => { const [h, m] = horaMadrid(new Date()).split(":").map(Number); return h * 60 + m; })();

  const lista = personas.map((p) => {
    const mios = fichajes.filter((f) => f.userId === p.id);
    const ultimo = mios[mios.length - 1];
    const estado = estadoDesdeUltimo((ultimo?.tipo as TipoEvento | undefined) ?? null);
    const entradaHoy = mios.some((f) => f.tipo === "entrada" && instanteDesdeMadrid(hoy) <= f.ocurridoEn);
    const c = cuadrante.find((x) => x.userId === p.id);
    const t = c ? turnoPorId.get(c.turnoId) : undefined;
    const aus = ausencias.find((a) => a.userId === p.id);
    const [ih, im] = t ? t.inicio.split(":").map(Number) : [0, 0];
    const tarde = !!t && !aus && estado === "fuera" && !entradaHoy && ahoraMin > ih * 60 + im + 10;
    return {
      id: p.id, nombre: p.nombre, estado,
      desde: ultimo && estado !== "fuera" ? horaMadrid(ultimo.ocurridoEn) : null,
      ultimaSalida: ultimo && estado === "fuera" && entradaHoy ? horaMadrid(ultimo.ocurridoEn) : null,
      turno: t ? { nombre: t.nombre, color: t.color, inicio: t.inicio, fin: t.fin } : null,
      ausencia: aus?.tipo ?? null, tarde,
    };
  });
  return json({ hoy, ahora: horaMadrid(new Date()), personas: lista });
});
