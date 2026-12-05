import {
  pgTable, text, timestamp, boolean, pgEnum,
  uuid, integer, decimal, json,
  date, jsonb, index, uniqueIndex,
} from "drizzle-orm/pg-core";

// ─── Enums ───────────────────────────────────────────────────────────────────

export const rolEnum = pgEnum("rol", ["agente", "agente_senior", "agente_doc", "agente_clientes", "administrador"]);

export const formaPagoEnum = pgEnum("forma_pago", [
  "transferencia", "tarjeta", "efectivo",
]);

export const estadoClienteEnum = pgEnum("estado_cliente", [
  "pendiente_pago",          // registrado, pendiente de pagar
  "pendiente_confirmacion",  // pagó, esperando confirmación del admin
  "pagado",                  // confirmado por admin
  "cancelado",               // tiene devolución
  // legacy (mantener compatibilidad)
  "pendiente", "pendiente_admin", "activo", "devuelto",
]);

export const estadoSolicitudEnum = pgEnum("estado_solicitud", [
  "pendiente", "aprobada", "rechazada",
]);

export const tipoServicioEnum = pgEnum("tipo_servicio", [
  "azafata", "documentacion_notaria", "seguro_viaje", "maleta_extra", "otro",
]);

export const tipoPagoEnum = pgEnum("tipo_pago", [
  "completo", "plazo",
]);

// ─── Tablas de Better Auth ────────────────────────────────────────────────────

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  rol: rolEnum("rol").notNull().default("agente"),
  activo: boolean("activo").notNull().default(true),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// ─── Paquetes ─────────────────────────────────────────────────────────────────

export const paquete = pgTable("paquete", {
  id: uuid("id").defaultRandom().primaryKey(),
  nombre: text("nombre").notNull(),
  descripcion: text("descripcion"),
  activo: boolean("activo").notNull().default(true),
  creadoEn: timestamp("creado_en").notNull().defaultNow(),
  creadoPor: text("creado_por").references(() => user.id),
});

// ─── Clientes ────────────────────────────────────────────────────────────────

export const cliente = pgTable("cliente", {
  id: uuid("id").defaultRandom().primaryKey(),
  // Datos personales
  nombre: text("nombre").notNull(),
  apellidos: text("apellidos").notNull(),
  email: text("email"),
  telefono: text("telefono").notNull(),
  direccion: text("direccion"),
  nacionalidad: text("nacionalidad"),
  // Documento de identidad
  tipoDocumento: text("tipo_documento"),
  numeroDocumento: text("numero_documento"),
  imagenDocumento: text("imagen_documento"),
  // Paquete contratado
  paqueteId: uuid("paquete_id").references(() => paquete.id),
  destino: text("destino"),
  localizador: text("localizador"),
  fechaSalida: timestamp("fecha_salida"),
  fechaRegreso: timestamp("fecha_regreso"),
  // Pago
  formaPago: formaPagoEnum("forma_pago"),
  tipoPago: tipoPagoEnum("tipo_pago").default("completo"),
  montoTotal: decimal("monto_total", { precision: 10, scale: 2 }),
  montoPagado: decimal("monto_pagado", { precision: 10, scale: 2 }),
  moneda: text("moneda").default("EUR"),
  // Estado del proceso
  estado: estadoClienteEnum("estado").notNull().default("pendiente"),
  notas: text("notas"),
  // Agente y admin
  historialEstados: json("historial_estados").$type<{ estado: string; nota?: string; comprobante?: string; fecha: string; adminId: string }[]>().default([]),
  agenteId: text("agente_id").notNull().references(() => user.id),
  adminId: text("admin_id").references(() => user.id),
  creadoEn: timestamp("creado_en").notNull().defaultNow(),
  actualizadoEn: timestamp("actualizado_en").notNull().defaultNow(),
}, (t) => [
  { name: "cliente_agente_idx", columns: [t.agenteId] },
  { name: "cliente_estado_idx", columns: [t.estado] },
  { name: "cliente_creado_idx", columns: [t.creadoEn] },
  { name: "cliente_nombre_idx", columns: [t.nombre, t.apellidos] },
  { name: "cliente_documento_idx", columns: [t.numeroDocumento] },
]);

// ─── Plan de pagos ────────────────────────────────────────────────────────────

export const pagoCliente = pgTable("pago_cliente", {
  id: uuid("id").defaultRandom().primaryKey(),
  clienteId: uuid("cliente_id").notNull().references(() => cliente.id, { onDelete: "cascade" }),
  monto: decimal("monto", { precision: 10, scale: 2 }).notNull(),
  moneda: text("moneda").default("EUR"),
  formaPago: formaPagoEnum("forma_pago").notNull(),
  comprobante: text("comprobante"),
  notas: text("notas"),
  registradoPor: text("registrado_por").references(() => user.id),
  confirmado: boolean("confirmado").notNull().default(false),
  confirmadoEn: timestamp("confirmado_en"),
  confirmadoPor: text("confirmado_por").references(() => user.id),
  creadoEn: timestamp("creado_en").notNull().defaultNow(),
}, (t) => [
  { name: "pago_cliente_idx", columns: [t.clienteId] },
  { name: "pago_fecha_idx", columns: [t.creadoEn] },
]);

// ─── Devoluciones ─────────────────────────────────────────────────────────────

export const devolucion = pgTable("devolucion", {
  id: uuid("id").defaultRandom().primaryKey(),
  clienteId: uuid("cliente_id").notNull().references(() => cliente.id, { onDelete: "cascade" }),
  monto: decimal("monto", { precision: 10, scale: 2 }).notNull(),
  moneda: text("moneda").default("EUR"),
  motivo: text("motivo").notNull(),
  comprobante: text("comprobante"),
  procesadoPor: text("procesado_por").references(() => user.id),
  creadoEn: timestamp("creado_en").notNull().defaultNow(),
});

// ─── Documentos del cliente ───────────────────────────────────────────────────

export const documento = pgTable("documento", {
  id: uuid("id").defaultRandom().primaryKey(),
  clienteId: uuid("cliente_id").notNull().references(() => cliente.id, { onDelete: "cascade" }),
  nombre: text("nombre").notNull(),
  tipo: text("tipo").notNull(),
  rutaArchivo: text("ruta_archivo").notNull(),
  nombreOriginal: text("nombre_original").notNull(),
  mimeType: text("mime_type").notNull(),
  tamano: integer("tamano"),
  subidoPor: text("subido_por").references(() => user.id),
  subidoEn: timestamp("subido_en").notNull().defaultNow(),
});

// ─── Servicios especiales ─────────────────────────────────────────────────────

export const servicioEspecial = pgTable("servicio_especial", {
  id: uuid("id").defaultRandom().primaryKey(),
  clienteId: uuid("cliente_id").notNull().references(() => cliente.id, { onDelete: "cascade" }),
  tipoServicio: text("tipo_servicio").notNull(),
  descripcionServicio: text("descripcion_servicio"),
  monto: decimal("monto", { precision: 10, scale: 2 }),
  moneda: text("moneda").default("EUR"),
  justificacion: text("justificacion").notNull(),
  estado: estadoSolicitudEnum("estado").notNull().default("pendiente"),
  motivoRechazo: text("motivo_rechazo"),
  agenteId: text("agente_id").notNull().references(() => user.id),
  adminId: text("admin_id").references(() => user.id),
  revisadoEn: timestamp("revisado_en"),
  comprobantes: json("comprobantes").$type<string[]>().default([]),
  creadoEn: timestamp("creado_en").notNull().defaultNow(),
  actualizadoEn: timestamp("actualizado_en").notNull().defaultNow(),
}, (t) => [
  { name: "servicio_agente_idx", columns: [t.agenteId] },
  { name: "servicio_estado_idx", columns: [t.estado] },
]);

// ─── Cuadre diario ────────────────────────────────────────────────────────────

export const cuadreDiario = pgTable("cuadre_diario", {
  id: uuid("id").defaultRandom().primaryKey(),
  fecha: timestamp("fecha").notNull(),
  ingresosEfectivo: decimal("ingresos_efectivo", { precision: 10, scale: 2 }).default("0"),
  ingresosTransferencia: decimal("ingresos_transferencia", { precision: 10, scale: 2 }).default("0"),
  ingresosTarjeta: decimal("ingresos_tarjeta", { precision: 10, scale: 2 }).default("0"),
  gastosEfectivo: decimal("gastos_efectivo", { precision: 10, scale: 2 }).default("0"),
  gastosTransferencia: decimal("gastos_transferencia", { precision: 10, scale: 2 }).default("0"),
  gastosTarjeta: decimal("gastos_tarjeta", { precision: 10, scale: 2 }).default("0"),
  notas: text("notas"),
  detalles: json("detalles").$type<CuadreDetalle[]>().default([]),
  cerrado: boolean("cerrado").notNull().default(false),
  cerradoEn: timestamp("cerrado_en"),
  adminId: text("admin_id").notNull().references(() => user.id),
  creadoEn: timestamp("creado_en").notNull().defaultNow(),
  actualizadoEn: timestamp("actualizado_en").notNull().defaultNow(),
}, (t) => [
  { name: "cuadre_fecha_idx", columns: [t.fecha] },
  { name: "cuadre_cerrado_idx", columns: [t.cerrado] },
]);

// ─── Types ────────────────────────────────────────────────────────────────────

export type CuadreDetalle = {
  descripcion: string; monto: number;
  tipo: "ingreso" | "gasto"; formaPago: "efectivo" | "transferencia" | "tarjeta";
};

export type User = typeof user.$inferSelect;
export type NewUser = typeof user.$inferInsert;
export type Cliente = typeof cliente.$inferSelect;
export type NewCliente = typeof cliente.$inferInsert;
export type Paquete = typeof paquete.$inferSelect;
export type Documento = typeof documento.$inferSelect;
export type ServicioEspecial = typeof servicioEspecial.$inferSelect;
export type CuadreDiario = typeof cuadreDiario.$inferSelect;
export type PagoCliente = typeof pagoCliente.$inferSelect;
export type Devolucion = typeof devolucion.$inferSelect;

// ─── Catálogo de tipos de servicio especial ───────────────────────────────────

export const tipoServicio = pgTable("catalogo_servicio", {
  id: uuid("id").defaultRandom().primaryKey(),
  nombre: text("nombre").notNull(),
  icono: text("icono").notNull().default("⭐"),
  descripcion: text("descripcion"),
  precioBase: decimal("precio_base", { precision: 10, scale: 2 }),
  activo: boolean("activo").notNull().default(true),
  orden: integer("orden").notNull().default(0),
  creadoEn: timestamp("creado_en").notNull().defaultNow(),
});

export type TipoServicio = typeof tipoServicio.$inferSelect;

// ─── Notificaciones ───────────────────────────────────────────────────────────

export const tipoNotificacionEnum = pgEnum("tipo_notificacion", [
  "cliente_nuevo",
  "pago_registrado",
  "servicio_solicitado",
  "servicio_aprobado",
  "servicio_rechazado",
  "cliente_confirmado",
  "estado_cliente",
  "cuadre_pendiente",
  "doc_nueva_solicitud",
  "doc_estado_cambiado",
  "asistencia_ausencia_solicitada",
  "asistencia_ausencia_resuelta",
  "asistencia_correccion_solicitada",
  "asistencia_correccion_resuelta",
  "asistencia_dispositivo_pendiente",
  "asistencia_recordatorio",
  "asistencia_salida_olvidada",
]);

export const notificacion = pgTable("notificacion", {
  id: uuid("id").defaultRandom().primaryKey(),
  tipo: tipoNotificacionEnum("tipo").notNull(),
  titulo: text("titulo").notNull(),
  mensaje: text("mensaje").notNull(),
  leida: boolean("leida").notNull().default(false),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  paraAdmin: boolean("para_admin").notNull().default(false),
  paraAgente: boolean("para_agente").notNull().default(false),
  clienteId: uuid("cliente_id").references(() => cliente.id, { onDelete: "cascade" }),
  servicioId: uuid("servicio_id"),
  creadoEn: timestamp("creado_en").notNull().defaultNow(),
}, (t) => [
  { name: "notif_user_idx", columns: [t.userId] },
  { name: "notif_leida_idx", columns: [t.leida] },
  { name: "notif_creado_idx", columns: [t.creadoEn] },
]);

export type Notificacion = typeof notificacion.$inferSelect;

// ─── To Do List ───────────────────────────────────────────────────────────────

export const prioridadEnum = pgEnum("prioridad", ["baja", "media", "alta"]);

export const tarea = pgTable("tarea", {
  id: uuid("id").defaultRandom().primaryKey(),
  titulo: text("titulo").notNull(),
  descripcion: text("descripcion"),
  completada: boolean("completada").notNull().default(false),
  prioridad: prioridadEnum("prioridad").notNull().default("media"),
  fechaLimite: timestamp("fecha_limite"),
  recordatorio: timestamp("recordatorio"),
  recordatorioEnviado: boolean("recordatorio_enviado").notNull().default(false),
  creadoPor: text("creado_por").notNull().references(() => user.id, { onDelete: "cascade" }),
  asignadoA: text("asignado_a").references(() => user.id, { onDelete: "set null" }),
  completadaEn: timestamp("completada_en"),
  creadoEn: timestamp("creado_en").notNull().defaultNow(),
  actualizadoEn: timestamp("actualizado_en").notNull().defaultNow(),
}, (t) => [
  { name: "tarea_creado_por_idx", columns: [t.creadoPor] },
  { name: "tarea_asignado_a_idx", columns: [t.asignadoA] },
  { name: "tarea_completada_idx", columns: [t.completada] },
  { name: "tarea_fecha_limite_idx", columns: [t.fechaLimite] },
]);

export type Tarea = typeof tarea.$inferSelect;

// ─── Documentación ────────────────────────────────────────────────────────────

export const estadoDocSolicitudEnum = pgEnum("estado_doc_solicitud", [
  "solicitado", "pendiente", "enviado", "recibido", "entregado", "pagado", "cancelado",
]);

export const docSolicitud = pgTable("doc_solicitud", {
  id: uuid("id").defaultRandom().primaryKey(),
  titulo: text("titulo").notNull(),
  descripcion: text("descripcion"),
  estado: estadoDocSolicitudEnum("estado").notNull().default("solicitado"),
  creadoPor: text("creado_por").notNull().references(() => user.id),
  actualizadoEn: timestamp("actualizado_en").notNull().defaultNow(),
  creadoEn: timestamp("creado_en").notNull().defaultNow(),
}, (t) => [
  { name: "doc_solicitud_creado_idx", columns: [t.creadoPor] },
]);

export const docSolicitudHistorial = pgTable("doc_solicitud_historial", {
  id: uuid("id").defaultRandom().primaryKey(),
  solicitudId: uuid("solicitud_id").notNull().references(() => docSolicitud.id, { onDelete: "cascade" }),
  estadoAnterior: text("estado_anterior"),
  estadoNuevo: text("estado_nuevo").notNull(),
  nota: text("nota"),
  comprobante: text("comprobante"),
  creadoPor: text("creado_por").notNull().references(() => user.id),
  creadoEn: timestamp("creado_en").notNull().defaultNow(),
}, (t) => [
  { name: "doc_historial_solicitud_idx", columns: [t.solicitudId] },
]);

export type DocSolicitud = typeof docSolicitud.$inferSelect;
export type DocSolicitudHistorial = typeof docSolicitudHistorial.$inferSelect;

// ─── Contabilidad de clientes ─────────────────────────────────────────────────

export const contabilidadCliente = pgTable("contabilidad_cliente", {
  id: uuid("id").defaultRandom().primaryKey(),
  clienteId: uuid("cliente_id").notNull().references(() => cliente.id, { onDelete: "cascade" }).unique(),
  contabilizado: boolean("contabilizado").notNull().default(false),
  comentario: text("comentario"),
  contabilizadoEn: timestamp("contabilizado_en"),
  contabilizadoPor: text("contabilizado_por").references(() => user.id),
  creadoEn: timestamp("creado_en").notNull().defaultNow(),
  actualizadoEn: timestamp("actualizado_en").notNull().defaultNow(),
});

export type ContabilidadCliente = typeof contabilidadCliente.$inferSelect;

// ─── Validación de vuelos ─────────────────────────────────────────────────────

export const validacionVuelos = pgTable("validacion_vuelos", {
  id: uuid("id").defaultRandom().primaryKey(),
  clienteId: uuid("cliente_id").notNull().references(() => cliente.id, { onDelete: "cascade" }).unique(),
  idaConfirmada: boolean("ida_confirmada").notNull().default(false),
  idaComentario: text("ida_comentario"),
  idaConfirmadaEn: timestamp("ida_confirmada_en"),
  vueltaConfirmada: boolean("vuelta_confirmada").notNull().default(false),
  vueltaComentario: text("vuelta_comentario"),
  vueltaConfirmadaEn: timestamp("vuelta_confirmada_en"),
  actualizadoPor: text("actualizado_por").references(() => user.id),
  creadoEn: timestamp("creado_en").notNull().defaultNow(),
  actualizadoEn: timestamp("actualizado_en").notNull().defaultNow(),
});

export type ValidacionVuelos = typeof validacionVuelos.$inferSelect;

// ═══════════════════════════════════════════════════════════════════════════════
// CONTROL DE ASISTENCIA
// Todas las fechas y horas usan timestamptz (instante absoluto). La zona
// horaria de negocio es Europe/Madrid y se aplica solo al calcular o mostrar.
// asistencia_fichaje y asistencia_auditoria son de solo escritura: un trigger
// de PostgreSQL bloquea UPDATE, DELETE y TRUNCATE (ver scripts/migrate-asistencia.ts).
// ═══════════════════════════════════════════════════════════════════════════════

export const asistenciaTipoJornadaEnum = pgEnum("asistencia_tipo_jornada", ["fija", "turnos", "flexible"]);
export const asistenciaTipoEventoEnum = pgEnum("asistencia_tipo_evento", ["entrada", "salida", "pausa_inicio", "pausa_fin"]);
export const asistenciaOrigenEnum = pgEnum("asistencia_origen", ["qr", "correccion"]);
export const asistenciaTipoDispositivoEnum = pgEnum("asistencia_tipo_dispositivo", ["personal", "asignado"]);
export const asistenciaEstadoDispositivoEnum = pgEnum("asistencia_estado_dispositivo", ["pendiente", "aprobado", "revocado"]);
export const asistenciaTipoAusenciaEnum = pgEnum("asistencia_tipo_ausencia", [
  "vacaciones", "baja_medica", "permiso_retribuido", "falta_justificada", "falta_injustificada",
]);
export const asistenciaEstadoSolicitudEnum = pgEnum("asistencia_estado_solicitud", [
  "pendiente", "aprobada", "rechazada", "cancelada",
]);
export const asistenciaAmbitoFestivoEnum = pgEnum("asistencia_ambito_festivo", ["nacional", "autonomico", "local"]);

// Horario semanal por persona. Claves: día ISO (1 = lunes … 7 = domingo).
export type HorarioSemanal = Partial<Record<"1" | "2" | "3" | "4" | "5" | "6" | "7", {
  inicio: string;      // "09:00"
  fin: string;         // "18:00"
  descansoMin: number; // minutos de descanso no retribuido previstos
}>>;

export type EventoCorreccion = {
  tipo: "entrada" | "salida" | "pausa_inicio" | "pausa_fin";
  hora: string;        // "HH:MM" en hora de Madrid
  tipoPausaId?: string;
};

// ─── Perfil laboral de cada persona ───────────────────────────────────────────

export const asistenciaPerfil = pgTable("asistencia_perfil", {
  userId: text("user_id").primaryKey().references(() => user.id),
  tipoJornada: asistenciaTipoJornadaEnum("tipo_jornada").notNull().default("fija"),
  horasSemanales: decimal("horas_semanales", { precision: 4, scale: 1 }).notNull().default("40.0"),
  diasVacacionesAnuales: integer("dias_vacaciones_anuales").notNull().default(30),
  fechaAlta: date("fecha_alta", { mode: "string" }),
  ficha: boolean("ficha").notNull().default(true),
  horarioSemanal: jsonb("horario_semanal").$type<HorarioSemanal | null>(),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
  actualizadoEn: timestamp("actualizado_en", { withTimezone: true }).notNull().defaultNow(),
});

// ─── Turnos y cuadrante (turnos rotativos) ────────────────────────────────────

export const asistenciaTurno = pgTable("asistencia_turno", {
  id: uuid("id").defaultRandom().primaryKey(),
  nombre: text("nombre").notNull(),
  color: text("color").notNull().default("#6366f1"),
  inicio: text("inicio").notNull(),
  fin: text("fin").notNull(),
  descansoMin: integer("descanso_min").notNull().default(0),
  activo: boolean("activo").notNull().default(true),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
});

export const asistenciaCuadrante = pgTable("asistencia_cuadrante", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull().references(() => user.id),
  fecha: date("fecha", { mode: "string" }).notNull(),
  turnoId: uuid("turno_id").notNull().references(() => asistenciaTurno.id),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("asistencia_cuadrante_user_fecha_uq").on(t.userId, t.fecha),
  index("asistencia_cuadrante_fecha_idx").on(t.fecha),
]);

// ─── Tipos de pausa (los define el administrador) ─────────────────────────────

export const asistenciaTipoPausa = pgTable("asistencia_tipo_pausa", {
  id: uuid("id").defaultRandom().primaryKey(),
  nombre: text("nombre").notNull(),
  retribuida: boolean("retribuida").notNull().default(false),
  activo: boolean("activo").notNull().default(true),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
});

// ─── Tablet de la oficina (kiosko) ────────────────────────────────────────────

export const asistenciaKiosko = pgTable("asistencia_kiosko", {
  id: uuid("id").defaultRandom().primaryKey(),
  nombre: text("nombre").notNull(),
  // Código de emparejamiento de un solo uso (se guarda solo su hash)
  codigoHash: text("codigo_hash"),
  codigoExpiraEn: timestamp("codigo_expira_en", { withTimezone: true }),
  // Credencial permanente de la tablet (se guarda solo su hash)
  secretoHash: text("secreto_hash"),
  emparejadoEn: timestamp("emparejado_en", { withTimezone: true }),
  revocadoEn: timestamp("revocado_en", { withTimezone: true }),
  ultimoLatidoEn: timestamp("ultimo_latido_en", { withTimezone: true }),
  creadoPor: text("creado_por").references(() => user.id),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("asistencia_kiosko_secreto_uq").on(t.secretoHash),
]);

// ─── Dispositivos autorizados por persona (WebAuthn / passkey) ────────────────

export const asistenciaDispositivo = pgTable("asistencia_dispositivo", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull().references(() => user.id),
  tipo: asistenciaTipoDispositivoEnum("tipo").notNull().default("personal"),
  nombre: text("nombre").notNull(),
  credentialId: text("credential_id").notNull(),
  clavePublica: text("clave_publica").notNull(),
  contador: integer("contador").notNull().default(0),
  transportes: jsonb("transportes").$type<string[]>().default([]),
  estado: asistenciaEstadoDispositivoEnum("estado").notNull().default("pendiente"),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
  aprobadoPor: text("aprobado_por").references(() => user.id),
  aprobadoEn: timestamp("aprobado_en", { withTimezone: true }),
  revocadoEn: timestamp("revocado_en", { withTimezone: true }),
  ultimoUsoEn: timestamp("ultimo_uso_en", { withTimezone: true }),
}, (t) => [
  uniqueIndex("asistencia_dispositivo_credential_uq").on(t.credentialId),
  index("asistencia_dispositivo_user_idx").on(t.userId),
]);

// ─── Tokens QR de un solo uso (los genera la tablet) ──────────────────────────

export const asistenciaQrToken = pgTable("asistencia_qr_token", {
  id: uuid("id").defaultRandom().primaryKey(),
  kioskoId: uuid("kiosko_id").notNull().references(() => asistenciaKiosko.id),
  tokenHash: text("token_hash").notNull(),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
  expiraEn: timestamp("expira_en", { withTimezone: true }).notNull(),
  usadoEn: timestamp("usado_en", { withTimezone: true }),
  usadoPor: text("usado_por").references(() => user.id),
}, (t) => [
  uniqueIndex("asistencia_qr_token_hash_uq").on(t.tokenHash),
  index("asistencia_qr_token_expira_idx").on(t.expiraEn),
]);

// ─── Correcciones de fichajes (las pide la persona y las aprueba el admin) ────

export const asistenciaCorreccion = pgTable("asistencia_correccion", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull().references(() => user.id),
  fecha: date("fecha", { mode: "string" }).notNull(),
  eventos: jsonb("eventos").$type<EventoCorreccion[]>().notNull(),
  motivo: text("motivo").notNull(),
  estado: asistenciaEstadoSolicitudEnum("estado").notNull().default("pendiente"),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
  resueltaPor: text("resuelta_por").references(() => user.id),
  resueltaEn: timestamp("resuelta_en", { withTimezone: true }),
  comentarioAdmin: text("comentario_admin"),
}, (t) => [
  index("asistencia_correccion_user_idx").on(t.userId),
  index("asistencia_correccion_estado_idx").on(t.estado),
]);

// ─── Registro de jornada (SOLO ESCRITURA, encadenado con hash) ────────────────
// seq crece de 1 en 1 por persona. hash = SHA-256 de los datos del fichaje más
// el hash anterior de esa persona, de modo que cualquier alteración se detecta.

export const asistenciaFichaje = pgTable("asistencia_fichaje", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull().references(() => user.id),
  seq: integer("seq").notNull(),
  tipo: asistenciaTipoEventoEnum("tipo").notNull(),
  tipoPausaId: uuid("tipo_pausa_id").references(() => asistenciaTipoPausa.id),
  // Instante real del evento (en una corrección es el instante corregido)
  ocurridoEn: timestamp("ocurrido_en", { withTimezone: true }).notNull(),
  // Instante en que el servidor registró el fichaje (siempre reloj del servidor)
  registradoEn: timestamp("registrado_en", { withTimezone: true }).notNull().defaultNow(),
  origen: asistenciaOrigenEnum("origen").notNull().default("qr"),
  dispositivoId: uuid("dispositivo_id").references(() => asistenciaDispositivo.id),
  kioskoId: uuid("kiosko_id").references(() => asistenciaKiosko.id),
  qrTokenId: uuid("qr_token_id").references(() => asistenciaQrToken.id),
  correccionId: uuid("correccion_id").references(() => asistenciaCorreccion.id),
  ip: text("ip"),
  userAgent: text("user_agent"),
  hashPrevio: text("hash_previo"),
  hash: text("hash").notNull(),
}, (t) => [
  uniqueIndex("asistencia_fichaje_user_seq_uq").on(t.userId, t.seq),
  index("asistencia_fichaje_user_ocurrido_idx").on(t.userId, t.ocurridoEn),
  index("asistencia_fichaje_ocurrido_idx").on(t.ocurridoEn),
]);

// ─── Ausencias: vacaciones, bajas, permisos y faltas ──────────────────────────
// solicitadaEn decide la prioridad entre solicitudes que coinciden.

export const asistenciaAusencia = pgTable("asistencia_ausencia", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull().references(() => user.id),
  tipo: asistenciaTipoAusenciaEnum("tipo").notNull(),
  desde: date("desde", { mode: "string" }).notNull(),
  hasta: date("hasta", { mode: "string" }).notNull(),
  dias: integer("dias").notNull(),
  estado: asistenciaEstadoSolicitudEnum("estado").notNull().default("pendiente"),
  motivo: text("motivo"),
  // Dato de salud: se guarda FUERA de /uploads y solo lo sirve un endpoint propio
  justificanteRuta: text("justificante_ruta"),
  justificanteNombre: text("justificante_nombre"),
  creadaPor: text("creada_por").references(() => user.id),
  solicitadaEn: timestamp("solicitada_en", { withTimezone: true }).notNull().defaultNow(),
  resueltaPor: text("resuelta_por").references(() => user.id),
  resueltaEn: timestamp("resuelta_en", { withTimezone: true }),
  comentarioAdmin: text("comentario_admin"),
  actualizadoEn: timestamp("actualizado_en", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("asistencia_ausencia_user_idx").on(t.userId),
  index("asistencia_ausencia_rango_idx").on(t.desde, t.hasta),
  index("asistencia_ausencia_estado_idx").on(t.estado),
]);

// ─── Festivos (los edita el administrador) ────────────────────────────────────

export const asistenciaFestivo = pgTable("asistencia_festivo", {
  id: uuid("id").defaultRandom().primaryKey(),
  fecha: date("fecha", { mode: "string" }).notNull(),
  nombre: text("nombre").notNull(),
  ambito: asistenciaAmbitoFestivoEnum("ambito").notNull().default("nacional"),
  activo: boolean("activo").notNull().default(true),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("asistencia_festivo_fecha_nombre_uq").on(t.fecha, t.nombre),
]);

// ─── Auditoría (SOLO ESCRITURA): accesos a datos de salud y cambios del admin ─

export const asistenciaAuditoria = pgTable("asistencia_auditoria", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorId: text("actor_id").references(() => user.id),
  accion: text("accion").notNull(),
  recursoTipo: text("recurso_tipo").notNull(),
  recursoId: text("recurso_id"),
  detalle: jsonb("detalle"),
  ip: text("ip"),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("asistencia_auditoria_creado_idx").on(t.creadoEn),
  index("asistencia_auditoria_actor_idx").on(t.actorId),
]);

export type AsistenciaPerfil = typeof asistenciaPerfil.$inferSelect;
export type AsistenciaTurno = typeof asistenciaTurno.$inferSelect;
export type AsistenciaCuadrante = typeof asistenciaCuadrante.$inferSelect;
export type AsistenciaTipoPausa = typeof asistenciaTipoPausa.$inferSelect;
export type AsistenciaKiosko = typeof asistenciaKiosko.$inferSelect;
export type AsistenciaDispositivo = typeof asistenciaDispositivo.$inferSelect;
export type AsistenciaQrToken = typeof asistenciaQrToken.$inferSelect;
export type AsistenciaCorreccion = typeof asistenciaCorreccion.$inferSelect;
export type AsistenciaFichaje = typeof asistenciaFichaje.$inferSelect;
export type AsistenciaAusencia = typeof asistenciaAusencia.$inferSelect;
export type AsistenciaFestivo = typeof asistenciaFestivo.$inferSelect;
export type AsistenciaAuditoria = typeof asistenciaAuditoria.$inferSelect;
