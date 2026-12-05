/**
 * Migración del módulo de control de asistencia.
 *
 * - Es idempotente: se puede ejecutar varias veces sin romper nada.
 * - Solo CREA tablas, tipos y triggers nuevos. No modifica ni borra datos existentes.
 * - Único cambio sobre algo existente: añade valores nuevos al enum tipo_notificacion.
 *
 * Ejecutar (con el .env cargado):  npx tsx scripts/migrate-asistencia.ts
 */
import { db } from "@/db";
import { sql } from "drizzle-orm";

// Cada sentencia SQL se ejecuta por separado (compatible con cualquier driver)
async function run(titulo: string, ...consultas: ReturnType<typeof sql>[]) {
  for (const q of consultas) await db.execute(q);
  console.log("  ✓", titulo);
}

async function migrate() {
  console.log("Migración de asistencia: inicio");

  // ── Enums ──────────────────────────────────────────────────────────────────
  const enums: Record<string, string[]> = {
    asistencia_tipo_jornada: ["fija", "turnos", "flexible"],
    asistencia_tipo_evento: ["entrada", "salida", "pausa_inicio", "pausa_fin"],
    asistencia_origen: ["qr", "correccion"],
    asistencia_tipo_dispositivo: ["personal", "asignado"],
    asistencia_estado_dispositivo: ["pendiente", "aprobado", "revocado"],
    asistencia_tipo_ausencia: ["vacaciones", "baja_medica", "permiso_retribuido", "falta_justificada", "falta_injustificada"],
    asistencia_estado_solicitud: ["pendiente", "aprobada", "rechazada", "cancelada"],
    asistencia_ambito_festivo: ["nacional", "autonomico", "local"],
  };
  for (const [nombre, valores] of Object.entries(enums)) {
    const lista = valores.map((v) => `'${v}'`).join(", ");
    await db.execute(sql.raw(`
      DO $$ BEGIN
        CREATE TYPE ${nombre} AS ENUM (${lista});
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `));
    console.log("  ✓ tipo", nombre);
  }

  // ── Nuevos valores del enum de notificaciones ──────────────────────────────
  for (const v of [
    "asistencia_ausencia_solicitada",
    "asistencia_ausencia_resuelta",
    "asistencia_correccion_solicitada",
    "asistencia_correccion_resuelta",
    "asistencia_dispositivo_pendiente",
    "asistencia_recordatorio",
    "asistencia_salida_olvidada",
  ]) {
    await db.execute(sql.raw(`ALTER TYPE tipo_notificacion ADD VALUE IF NOT EXISTS '${v}'`));
  }
  console.log("  ✓ tipos de notificación");

  // ── Tablas ─────────────────────────────────────────────────────────────────
  await run("asistencia_perfil", sql`
    CREATE TABLE IF NOT EXISTS asistencia_perfil (
      user_id text PRIMARY KEY REFERENCES "user"(id),
      tipo_jornada asistencia_tipo_jornada NOT NULL DEFAULT 'fija',
      horas_semanales numeric(4,1) NOT NULL DEFAULT 40.0,
      dias_vacaciones_anuales integer NOT NULL DEFAULT 30,
      fecha_alta date,
      ficha boolean NOT NULL DEFAULT true,
      horario_semanal jsonb,
      creado_en timestamptz NOT NULL DEFAULT now(),
      actualizado_en timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT asistencia_perfil_horas_ck CHECK (horas_semanales >= 0 AND horas_semanales <= 60),
      CONSTRAINT asistencia_perfil_vacaciones_ck CHECK (dias_vacaciones_anuales >= 0 AND dias_vacaciones_anuales <= 60)
    )`);

  await run("asistencia_turno", sql`
    CREATE TABLE IF NOT EXISTS asistencia_turno (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      nombre text NOT NULL,
      color text NOT NULL DEFAULT '#6366f1',
      inicio text NOT NULL,
      fin text NOT NULL,
      descanso_min integer NOT NULL DEFAULT 0,
      activo boolean NOT NULL DEFAULT true,
      creado_en timestamptz NOT NULL DEFAULT now()
    )`);

  await run("asistencia_cuadrante", sql`
    CREATE TABLE IF NOT EXISTS asistencia_cuadrante (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id text NOT NULL REFERENCES "user"(id),
      fecha date NOT NULL,
      turno_id uuid NOT NULL REFERENCES asistencia_turno(id),
      creado_en timestamptz NOT NULL DEFAULT now()
    )`);
  await run("índices cuadrante", sql`CREATE UNIQUE INDEX IF NOT EXISTS asistencia_cuadrante_user_fecha_uq ON asistencia_cuadrante (user_id, fecha)`,
    sql`CREATE INDEX IF NOT EXISTS asistencia_cuadrante_fecha_idx ON asistencia_cuadrante (fecha)`);

  await run("asistencia_tipo_pausa", sql`
    CREATE TABLE IF NOT EXISTS asistencia_tipo_pausa (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      nombre text NOT NULL,
      retribuida boolean NOT NULL DEFAULT false,
      activo boolean NOT NULL DEFAULT true,
      creado_en timestamptz NOT NULL DEFAULT now()
    )`);

  await run("asistencia_kiosko", sql`
    CREATE TABLE IF NOT EXISTS asistencia_kiosko (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      nombre text NOT NULL,
      codigo_hash text,
      codigo_expira_en timestamptz,
      secreto_hash text,
      emparejado_en timestamptz,
      revocado_en timestamptz,
      ultimo_latido_en timestamptz,
      creado_por text REFERENCES "user"(id),
      creado_en timestamptz NOT NULL DEFAULT now()
    )`);
  await run("índice kiosko", sql`
    CREATE UNIQUE INDEX IF NOT EXISTS asistencia_kiosko_secreto_uq ON asistencia_kiosko (secreto_hash)`);

  await run("asistencia_dispositivo", sql`
    CREATE TABLE IF NOT EXISTS asistencia_dispositivo (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id text NOT NULL REFERENCES "user"(id),
      tipo asistencia_tipo_dispositivo NOT NULL DEFAULT 'personal',
      nombre text NOT NULL,
      credential_id text NOT NULL,
      clave_publica text NOT NULL,
      contador integer NOT NULL DEFAULT 0,
      transportes jsonb DEFAULT '[]'::jsonb,
      estado asistencia_estado_dispositivo NOT NULL DEFAULT 'pendiente',
      creado_en timestamptz NOT NULL DEFAULT now(),
      aprobado_por text REFERENCES "user"(id),
      aprobado_en timestamptz,
      revocado_en timestamptz,
      ultimo_uso_en timestamptz
    )`);
  await run("índices dispositivo", sql`CREATE UNIQUE INDEX IF NOT EXISTS asistencia_dispositivo_credential_uq ON asistencia_dispositivo (credential_id)`,
    sql`CREATE INDEX IF NOT EXISTS asistencia_dispositivo_user_idx ON asistencia_dispositivo (user_id)`);

  await run("asistencia_qr_token", sql`
    CREATE TABLE IF NOT EXISTS asistencia_qr_token (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      kiosko_id uuid NOT NULL REFERENCES asistencia_kiosko(id),
      token_hash text NOT NULL,
      creado_en timestamptz NOT NULL DEFAULT now(),
      expira_en timestamptz NOT NULL,
      usado_en timestamptz,
      usado_por text REFERENCES "user"(id)
    )`);
  await run("índices qr_token", sql`CREATE UNIQUE INDEX IF NOT EXISTS asistencia_qr_token_hash_uq ON asistencia_qr_token (token_hash)`,
    sql`CREATE INDEX IF NOT EXISTS asistencia_qr_token_expira_idx ON asistencia_qr_token (expira_en)`);

  await run("asistencia_correccion", sql`
    CREATE TABLE IF NOT EXISTS asistencia_correccion (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id text NOT NULL REFERENCES "user"(id),
      fecha date NOT NULL,
      eventos jsonb NOT NULL,
      motivo text NOT NULL,
      estado asistencia_estado_solicitud NOT NULL DEFAULT 'pendiente',
      creado_en timestamptz NOT NULL DEFAULT now(),
      resuelta_por text REFERENCES "user"(id),
      resuelta_en timestamptz,
      comentario_admin text
    )`);
  await run("índices correccion", sql`CREATE INDEX IF NOT EXISTS asistencia_correccion_user_idx ON asistencia_correccion (user_id)`,
    sql`CREATE INDEX IF NOT EXISTS asistencia_correccion_estado_idx ON asistencia_correccion (estado)`);

  await run("asistencia_fichaje", sql`
    CREATE TABLE IF NOT EXISTS asistencia_fichaje (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id text NOT NULL REFERENCES "user"(id),
      seq integer NOT NULL,
      tipo asistencia_tipo_evento NOT NULL,
      tipo_pausa_id uuid REFERENCES asistencia_tipo_pausa(id),
      ocurrido_en timestamptz NOT NULL,
      registrado_en timestamptz NOT NULL DEFAULT now(),
      origen asistencia_origen NOT NULL DEFAULT 'qr',
      dispositivo_id uuid REFERENCES asistencia_dispositivo(id),
      kiosko_id uuid REFERENCES asistencia_kiosko(id),
      qr_token_id uuid REFERENCES asistencia_qr_token(id),
      correccion_id uuid REFERENCES asistencia_correccion(id),
      ip text,
      user_agent text,
      hash_previo text,
      hash text NOT NULL,
      CONSTRAINT asistencia_fichaje_seq_ck CHECK (seq >= 1)
    )`);
  await run("índices fichaje", sql`CREATE UNIQUE INDEX IF NOT EXISTS asistencia_fichaje_user_seq_uq ON asistencia_fichaje (user_id, seq)`,
    sql`CREATE INDEX IF NOT EXISTS asistencia_fichaje_user_ocurrido_idx ON asistencia_fichaje (user_id, ocurrido_en)`,
    sql`CREATE INDEX IF NOT EXISTS asistencia_fichaje_ocurrido_idx ON asistencia_fichaje (ocurrido_en)`);

  await run("asistencia_ausencia", sql`
    CREATE TABLE IF NOT EXISTS asistencia_ausencia (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id text NOT NULL REFERENCES "user"(id),
      tipo asistencia_tipo_ausencia NOT NULL,
      desde date NOT NULL,
      hasta date NOT NULL,
      dias integer NOT NULL,
      estado asistencia_estado_solicitud NOT NULL DEFAULT 'pendiente',
      motivo text,
      justificante_ruta text,
      justificante_nombre text,
      creada_por text REFERENCES "user"(id),
      solicitada_en timestamptz NOT NULL DEFAULT now(),
      resuelta_por text REFERENCES "user"(id),
      resuelta_en timestamptz,
      comentario_admin text,
      actualizado_en timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT asistencia_ausencia_rango_ck CHECK (desde <= hasta),
      CONSTRAINT asistencia_ausencia_dias_ck CHECK (dias >= 1)
    )`);
  await run("índices ausencia", sql`CREATE INDEX IF NOT EXISTS asistencia_ausencia_user_idx ON asistencia_ausencia (user_id)`,
    sql`CREATE INDEX IF NOT EXISTS asistencia_ausencia_rango_idx ON asistencia_ausencia (desde, hasta)`,
    sql`CREATE INDEX IF NOT EXISTS asistencia_ausencia_estado_idx ON asistencia_ausencia (estado)`);

  await run("asistencia_festivo", sql`
    CREATE TABLE IF NOT EXISTS asistencia_festivo (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      fecha date NOT NULL,
      nombre text NOT NULL,
      ambito asistencia_ambito_festivo NOT NULL DEFAULT 'nacional',
      activo boolean NOT NULL DEFAULT true,
      creado_en timestamptz NOT NULL DEFAULT now()
    )`);
  await run("índice festivo", sql`
    CREATE UNIQUE INDEX IF NOT EXISTS asistencia_festivo_fecha_nombre_uq ON asistencia_festivo (fecha, nombre)`);

  await run("asistencia_auditoria", sql`
    CREATE TABLE IF NOT EXISTS asistencia_auditoria (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      actor_id text REFERENCES "user"(id),
      accion text NOT NULL,
      recurso_tipo text NOT NULL,
      recurso_id text,
      detalle jsonb,
      ip text,
      creado_en timestamptz NOT NULL DEFAULT now()
    )`);
  await run("índices auditoría", sql`CREATE INDEX IF NOT EXISTS asistencia_auditoria_creado_idx ON asistencia_auditoria (creado_en)`,
    sql`CREATE INDEX IF NOT EXISTS asistencia_auditoria_actor_idx ON asistencia_auditoria (actor_id)`);

  // ── Solo escritura: bloquear UPDATE, DELETE y TRUNCATE ─────────────────────
  await run("función de bloqueo", sql`
    CREATE OR REPLACE FUNCTION asistencia_bloquear_modificacion() RETURNS trigger AS $fn$
    BEGIN
      RAISE EXCEPTION 'La tabla % es de solo escritura (registro de jornada): % no permitido', TG_TABLE_NAME, TG_OP
        USING ERRCODE = 'restrict_violation';
    END;
    $fn$ LANGUAGE plpgsql`);

  for (const tabla of ["asistencia_fichaje", "asistencia_auditoria"]) {
    await db.execute(sql.raw(`DROP TRIGGER IF EXISTS ${tabla}_inmutable ON ${tabla}`));
    await db.execute(sql.raw(`
      CREATE TRIGGER ${tabla}_inmutable
      BEFORE UPDATE OR DELETE ON ${tabla}
      FOR EACH ROW EXECUTE FUNCTION asistencia_bloquear_modificacion()`));
    await db.execute(sql.raw(`DROP TRIGGER IF EXISTS ${tabla}_sin_truncate ON ${tabla}`));
    await db.execute(sql.raw(`
      CREATE TRIGGER ${tabla}_sin_truncate
      BEFORE TRUNCATE ON ${tabla}
      FOR EACH STATEMENT EXECUTE FUNCTION asistencia_bloquear_modificacion()`));
    console.log("  ✓ trigger de solo escritura en", tabla);
  }

  console.log("Migración de asistencia: completada");
  process.exit(0);
}

migrate().catch((e) => {
  console.error("✗ Error en la migración:", e);
  process.exit(1);
});
