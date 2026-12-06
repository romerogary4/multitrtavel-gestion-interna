import { z } from "zod";
import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  asistenciaAuditoria, asistenciaCuadrante, asistenciaDispositivo, asistenciaFestivo, asistenciaKiosko,
  asistenciaPerfil, asistenciaTipoPausa, asistenciaTurno, user,
} from "@/db/schema";
import { ruta, json, fallo, leerJson, type Ctx } from "@/lib/asistencia/servidor";
import { auditar } from "@/lib/asistencia/auditoria";
import { crearKiosko, revocarKiosko } from "@/lib/asistencia/kiosko";
import { verificarCadena } from "@/lib/asistencia/cadena";
import { crearNotificacion } from "@/lib/notificaciones";
import { esFechaValida, esHoraValida, hoyMadrid } from "@/lib/asistencia/tiempo";
import { PERFIL_POR_DEFECTO } from "@/lib/asistencia/consultas";

/**
 * Configuración del módulo (solo administrador). Una ruta con un recurso por nombre:
 * perfiles, turnos, pausas, festivos, cuadrante, kioskos, dispositivos, auditoria, cadena.
 * Cada cambio queda en la auditoría de solo escritura.
 */

const hora = z.string().refine(esHoraValida, "Hora no válida (HH:MM)");
const fecha = z.string().refine(esFechaValida, "Fecha no válida");
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color no válido");

const Horario = z.record(z.enum(["1", "2", "3", "4", "5", "6", "7"]), z.object({
  inicio: hora, fin: hora, descansoMin: z.number().int().min(0).max(240),
})).nullable();

const Perfil = z.object({
  userId: z.string().max(100),
  tipoJornada: z.enum(["fija", "turnos", "flexible"]),
  horasSemanales: z.number().min(0).max(60),
  diasVacacionesAnuales: z.number().int().min(0).max(60),
  fechaAlta: fecha.nullable(),
  ficha: z.boolean(),
  horarioSemanal: Horario,
});
const Turno = z.object({ nombre: z.string().min(1).max(60), color, inicio: hora, fin: hora, descansoMin: z.number().int().min(0).max(240) });

// Festivos nacionales de fecha fija. Los autonómicos y locales de Madrid los carga el administrador
// a partir del calendario laboral oficial del año (BOCM), porque cambian cada año.
const FIJOS_NACIONALES: [string, string][] = [
  ["01-01", "Año Nuevo"], ["01-06", "Epifanía del Señor"], ["05-01", "Fiesta del Trabajo"],
  ["08-15", "Asunción de la Virgen"], ["10-12", "Fiesta Nacional de España"], ["11-01", "Todos los Santos"],
  ["12-06", "Día de la Constitución"], ["12-08", "Inmaculada Concepción"], ["12-25", "Navidad"],
];

type Manejador = (c: Ctx) => Promise<Response>;
type Recurso = Partial<Record<"GET" | "POST" | "PUT" | "PATCH" | "DELETE", Manejador>>;

const recursos: Record<string, Recurso> = {
  perfiles: {
    async GET() {
      const filas = await db.select({ id: user.id, nombre: user.name, email: user.email, rol: user.rol, perfil: asistenciaPerfil })
        .from(user).leftJoin(asistenciaPerfil, eq(asistenciaPerfil.userId, user.id)).where(eq(user.activo, true)).orderBy(asc(user.name));
      return json({ personas: filas.map((f) => ({ id: f.id, nombre: f.nombre, email: f.email, rol: f.rol, configurado: !!f.perfil, perfil: f.perfil ?? { userId: f.id, ...PERFIL_POR_DEFECTO } })) });
    },
    async PUT({ req, session, ip }) {
      const c = await leerJson(req, Perfil);
      const [u] = await db.select({ id: user.id }).from(user).where(eq(user.id, c.userId)).limit(1);
      if (!u) return fallo("Persona no encontrada", 404);
      const valores = { tipoJornada: c.tipoJornada, horasSemanales: c.horasSemanales.toFixed(1), diasVacacionesAnuales: c.diasVacacionesAnuales, fechaAlta: c.fechaAlta, ficha: c.ficha, horarioSemanal: c.horarioSemanal, actualizadoEn: new Date() };
      await db.insert(asistenciaPerfil).values({ userId: c.userId, ...valores }).onConflictDoUpdate({ target: asistenciaPerfil.userId, set: valores });
      await auditar(db, { actorId: session.user.id, accion: "perfil_actualizado", recursoTipo: "perfil", recursoId: c.userId, detalle: c, ip });
      return json({ ok: true });
    },
  },

  turnos: {
    async GET() { return json({ turnos: await db.select().from(asistenciaTurno).orderBy(asc(asistenciaTurno.nombre)) }); },
    async POST({ req, session, ip }) {
      const c = await leerJson(req, Turno);
      const [t] = await db.insert(asistenciaTurno).values(c).returning();
      await auditar(db, { actorId: session.user.id, accion: "turno_creado", recursoTipo: "turno", recursoId: t.id, detalle: c, ip });
      return json({ ok: true, id: t.id }, 201);
    },
    async PUT({ req, session, ip }) {
      const c = await leerJson(req, Turno.extend({ id: z.string().uuid(), activo: z.boolean() }));
      const { id, ...resto } = c;
      await db.update(asistenciaTurno).set(resto).where(eq(asistenciaTurno.id, id));
      await auditar(db, { actorId: session.user.id, accion: "turno_actualizado", recursoTipo: "turno", recursoId: id, detalle: resto, ip });
      return json({ ok: true });
    },
  },

  // La naturaleza (retribuida o no) no se puede cambiar una vez creada: alteraría con efecto
  // retroactivo las horas ya calculadas. Para cambiarla se crea otro tipo y se desactiva el antiguo.
  pausas: {
    async GET() { return json({ pausas: await db.select().from(asistenciaTipoPausa).orderBy(asc(asistenciaTipoPausa.nombre)) }); },
    async POST({ req, session, ip }) {
      const c = await leerJson(req, z.object({ nombre: z.string().min(1).max(60), retribuida: z.boolean() }));
      const [p] = await db.insert(asistenciaTipoPausa).values(c).returning();
      await auditar(db, { actorId: session.user.id, accion: "pausa_creada", recursoTipo: "pausa", recursoId: p.id, detalle: c, ip });
      return json({ ok: true, id: p.id }, 201);
    },
    async PUT({ req, session, ip }) {
      const c = await leerJson(req, z.object({ id: z.string().uuid(), nombre: z.string().min(1).max(60), activo: z.boolean() }));
      await db.update(asistenciaTipoPausa).set({ nombre: c.nombre, activo: c.activo }).where(eq(asistenciaTipoPausa.id, c.id));
      await auditar(db, { actorId: session.user.id, accion: "pausa_actualizada", recursoTipo: "pausa", recursoId: c.id, detalle: c, ip });
      return json({ ok: true });
    },
  },

  festivos: {
    async GET({ req }) {
      const anio = Number(new URL(req.url).searchParams.get("anio")) || Number(hoyMadrid().slice(0, 4));
      const f = await db.select().from(asistenciaFestivo).where(and(gte(asistenciaFestivo.fecha, `${anio}-01-01`), lte(asistenciaFestivo.fecha, `${anio}-12-31`))).orderBy(asc(asistenciaFestivo.fecha));
      return json({ anio, festivos: f });
    },
    async POST({ req, session, ip }) {
      const sp = new URL(req.url).searchParams;
      if (sp.get("accion") === "precargar") {
        const anio = Number(sp.get("anio"));
        if (!anio || anio < 2020 || anio > 2100) return fallo("Año no válido");
        const r = await db.insert(asistenciaFestivo).values(FIJOS_NACIONALES.map(([d, nombre]) => ({ fecha: `${anio}-${d}`, nombre, ambito: "nacional" as const }))).onConflictDoNothing().returning({ id: asistenciaFestivo.id });
        await auditar(db, { actorId: session.user.id, accion: "festivos_precargados", recursoTipo: "festivo", detalle: { anio, añadidos: r.length }, ip });
        return json({ ok: true, añadidos: r.length });
      }
      const c = await leerJson(req, z.object({ fecha, nombre: z.string().min(1).max(80), ambito: z.enum(["nacional", "autonomico", "local"]) }));
      const [f] = await db.insert(asistenciaFestivo).values(c).onConflictDoNothing().returning();
      if (!f) return fallo("Ese festivo ya existe");
      await auditar(db, { actorId: session.user.id, accion: "festivo_creado", recursoTipo: "festivo", recursoId: f.id, detalle: c, ip });
      return json({ ok: true, id: f.id }, 201);
    },
    async PUT({ req, session, ip }) {
      const c = await leerJson(req, z.object({ id: z.string().uuid(), nombre: z.string().min(1).max(80), activo: z.boolean() }));
      await db.update(asistenciaFestivo).set({ nombre: c.nombre, activo: c.activo }).where(eq(asistenciaFestivo.id, c.id));
      await auditar(db, { actorId: session.user.id, accion: "festivo_actualizado", recursoTipo: "festivo", recursoId: c.id, detalle: c, ip });
      return json({ ok: true });
    },
    async DELETE({ req, session, ip }) {
      const id = new URL(req.url).searchParams.get("id") ?? "";
      if (!z.string().uuid().safeParse(id).success) return fallo("Id no válido");
      await db.delete(asistenciaFestivo).where(eq(asistenciaFestivo.id, id));
      await auditar(db, { actorId: session.user.id, accion: "festivo_eliminado", recursoTipo: "festivo", recursoId: id, ip });
      return json({ ok: true });
    },
  },

  cuadrante: {
    async GET({ req }) {
      const sp = new URL(req.url).searchParams;
      const desde = sp.get("desde") ?? "", hasta = sp.get("hasta") ?? "";
      if (!esFechaValida(desde) || !esFechaValida(hasta)) return fallo("Fechas no válidas");
      const filas = await db.select().from(asistenciaCuadrante).where(and(gte(asistenciaCuadrante.fecha, desde), lte(asistenciaCuadrante.fecha, hasta)));
      return json({ cuadrante: filas });
    },
    // Asigna (o quita, con turnoId null) un turno a una persona en una o varias fechas.
    async PUT({ req, session, ip }) {
      const c = await leerJson(req, z.object({ userId: z.string().max(100), fechas: z.array(fecha).min(1).max(62), turnoId: z.string().uuid().nullable() }));
      if (c.turnoId) {
        const [t] = await db.select({ id: asistenciaTurno.id }).from(asistenciaTurno).where(and(eq(asistenciaTurno.id, c.turnoId), eq(asistenciaTurno.activo, true))).limit(1);
        if (!t) return fallo("Turno no válido", 404);
      }
      await db.transaction(async (tx) => {
        for (const f of c.fechas) {
          if (c.turnoId) {
            await tx.insert(asistenciaCuadrante).values({ userId: c.userId, fecha: f, turnoId: c.turnoId })
              .onConflictDoUpdate({ target: [asistenciaCuadrante.userId, asistenciaCuadrante.fecha], set: { turnoId: c.turnoId } });
          } else {
            await tx.delete(asistenciaCuadrante).where(and(eq(asistenciaCuadrante.userId, c.userId), eq(asistenciaCuadrante.fecha, f)));
          }
        }
      });
      await auditar(db, { actorId: session.user.id, accion: "cuadrante_actualizado", recursoTipo: "cuadrante", recursoId: c.userId, detalle: { fechas: c.fechas.length, turnoId: c.turnoId }, ip });
      return json({ ok: true });
    },
  },

  kioskos: {
    async GET() {
      const filas = await db.select({
        id: asistenciaKiosko.id, nombre: asistenciaKiosko.nombre, emparejadoEn: asistenciaKiosko.emparejadoEn,
        revocadoEn: asistenciaKiosko.revocadoEn, ultimoLatidoEn: asistenciaKiosko.ultimoLatidoEn,
        codigoExpiraEn: asistenciaKiosko.codigoExpiraEn, creadoEn: asistenciaKiosko.creadoEn,
      }).from(asistenciaKiosko).orderBy(desc(asistenciaKiosko.creadoEn));
      return json({ kioskos: filas });
    },
    async POST({ req, session, ip }) {
      const c = await leerJson(req, z.object({ nombre: z.string().min(1).max(80) }));
      const r = await crearKiosko(db, c.nombre, session.user.id);
      await auditar(db, { actorId: session.user.id, accion: "kiosko_creado", recursoTipo: "kiosko", recursoId: r.kioskoId, ip });
      return json({ ok: true, ...r, expiraEn: r.expiraEn.toISOString() }, 201);
    },
    async DELETE({ req, session, ip }) {
      const id = new URL(req.url).searchParams.get("id") ?? "";
      if (!z.string().uuid().safeParse(id).success) return fallo("Id no válido");
      await revocarKiosko(db, id);
      await auditar(db, { actorId: session.user.id, accion: "kiosko_revocado", recursoTipo: "kiosko", recursoId: id, ip });
      return json({ ok: true });
    },
  },

  dispositivos: {
    async GET() {
      const filas = await db.select({
        id: asistenciaDispositivo.id, userId: asistenciaDispositivo.userId, persona: user.name, nombre: asistenciaDispositivo.nombre,
        tipo: asistenciaDispositivo.tipo, estado: asistenciaDispositivo.estado, creadoEn: asistenciaDispositivo.creadoEn,
        aprobadoEn: asistenciaDispositivo.aprobadoEn, ultimoUsoEn: asistenciaDispositivo.ultimoUsoEn,
      }).from(asistenciaDispositivo).innerJoin(user, eq(user.id, asistenciaDispositivo.userId))
        .orderBy(sql`case ${asistenciaDispositivo.estado} when 'pendiente' then 0 when 'aprobado' then 1 else 2 end`, desc(asistenciaDispositivo.creadoEn));
      return json({ dispositivos: filas });
    },
    async PATCH({ req, session, ip }) {
      const c = await leerJson(req, z.object({ id: z.string().uuid(), accion: z.enum(["aprobar", "revocar"]), tipo: z.enum(["personal", "asignado"]).optional() }));
      const [d] = await db.select().from(asistenciaDispositivo).where(eq(asistenciaDispositivo.id, c.id)).limit(1);
      if (!d) return fallo("Dispositivo no encontrado", 404);
      const ahora = new Date();
      if (c.accion === "aprobar") {
        if (d.estado === "revocado") return fallo("Un dispositivo revocado no se puede aprobar; que lo registre de nuevo");
        await db.update(asistenciaDispositivo).set({ estado: "aprobado", aprobadoPor: session.user.id, aprobadoEn: ahora, tipo: c.tipo ?? d.tipo }).where(eq(asistenciaDispositivo.id, d.id));
      } else {
        await db.update(asistenciaDispositivo).set({ estado: "revocado", revocadoEn: ahora }).where(eq(asistenciaDispositivo.id, d.id));
      }
      await auditar(db, { actorId: session.user.id, accion: c.accion === "aprobar" ? "dispositivo_aprobado" : "dispositivo_revocado", recursoTipo: "dispositivo", recursoId: d.id, detalle: { persona: d.userId, tipo: c.tipo ?? d.tipo }, ip });
      await crearNotificacion({
        tipo: "asistencia_dispositivo_pendiente", paraAgenteId: d.userId,
        titulo: c.accion === "aprobar" ? "✅ Dispositivo aprobado" : "🚫 Dispositivo revocado",
        mensaje: c.accion === "aprobar" ? `Ya puedes fichar con "${d.nombre}".` : `"${d.nombre}" ya no puede fichar.`,
      });
      return json({ ok: true });
    },
  },

  auditoria: {
    async GET({ req }) {
      const sp = new URL(req.url).searchParams;
      const limite = Math.min(Number(sp.get("limite")) || 200, 500);
      const accion = sp.get("accion");
      const filas = await db.select({ a: asistenciaAuditoria, actor: user.name }).from(asistenciaAuditoria)
        .leftJoin(user, eq(user.id, asistenciaAuditoria.actorId))
        .where(accion ? eq(asistenciaAuditoria.accion, accion) : undefined)
        .orderBy(desc(asistenciaAuditoria.creadoEn)).limit(limite);
      return json({ registros: filas.map(({ a, actor }) => ({ ...a, actor })) });
    },
  },

  cadena: {
    async GET({ req, session, ip }) {
      const userId = new URL(req.url).searchParams.get("userId") || undefined;
      const r = await verificarCadena(db, userId);
      await auditar(db, { actorId: session.user.id, accion: "cadena_verificada", recursoTipo: "fichaje", detalle: { ok: r.ok, total: r.total, errores: r.errores.length }, ip });
      return json(r);
    },
  },
};

function despachar(metodo: keyof Recurso) {
  return ruta({ admin: true }, async (c) => {
    const h = recursos[c.params.recurso]?.[metodo];
    if (!h) return fallo("No encontrado", 404);
    return (await h(c)) as ReturnType<typeof json>;
  });
}

export const GET = despachar("GET");
export const POST = despachar("POST");
export const PUT = despachar("PUT");
export const PATCH = despachar("PATCH");
export const DELETE = despachar("DELETE");
