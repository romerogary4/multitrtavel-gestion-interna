-- Migración del módulo de control de asistencia (generada desde scripts/migrate-asistencia.ts)
-- Idempotente: solo CREA cosas nuevas. Se ejecuta en una sola transacción (todo o nada).
-- Uso:  psql "$URL" -v ON_ERROR_STOP=1 -1 -f scripts/migrate-asistencia.sql

DO $$ BEGIN
        CREATE TYPE asistencia_tipo_jornada AS ENUM ('fija', 'turnos', 'flexible');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;

DO $$ BEGIN
        CREATE TYPE asistencia_tipo_evento AS ENUM ('entrada', 'salida', 'pausa_inicio', 'pausa_fin');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;

DO $$ BEGIN
        CREATE TYPE asistencia_origen AS ENUM ('qr', 'correccion');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;

DO $$ BEGIN
        CREATE TYPE asistencia_tipo_dispositivo AS ENUM ('personal', 'asignado');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;

DO $$ BEGIN
        CREATE TYPE asistencia_estado_dispositivo AS ENUM ('pendiente', 'aprobado', 'revocado');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;

DO $$ BEGIN
        CREATE TYPE asistencia_tipo_ausencia AS ENUM ('vacaciones', 'baja_medica', 'permiso_retribuido', 'falta_justificada', 'falta_injustificada');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;

DO $$ BEGIN
        CREATE TYPE asistencia_estado_solicitud AS ENUM ('pendiente', 'aprobada', 'rechazada', 'cancelada');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;

DO $$ BEGIN
        CREATE TYPE asistencia_ambito_festivo AS ENUM ('nacional', 'autonomico', 'local');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;

ALTER TYPE tipo_notificacion ADD VALUE IF NOT EXISTS 'asistencia_ausencia_solicitada';

ALTER TYPE tipo_notificacion ADD VALUE IF NOT EXISTS 'asistencia_ausencia_resuelta';

ALTER TYPE tipo_notificacion ADD VALUE IF NOT EXISTS 'asistencia_correccion_solicitada';

ALTER TYPE tipo_notificacion ADD VALUE IF NOT EXISTS 'asistencia_correccion_resuelta';

ALTER TYPE tipo_notificacion ADD VALUE IF NOT EXISTS 'asistencia_dispositivo_pendiente';

ALTER TYPE tipo_notificacion ADD VALUE IF NOT EXISTS 'asistencia_recordatorio';

ALTER TYPE tipo_notificacion ADD VALUE IF NOT EXISTS 'asistencia_salida_olvidada';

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
    );

CREATE TABLE IF NOT EXISTS asistencia_turno (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      nombre text NOT NULL,
      color text NOT NULL DEFAULT '#6366f1',
      inicio text NOT NULL,
      fin text NOT NULL,
      descanso_min integer NOT NULL DEFAULT 0,
      activo boolean NOT NULL DEFAULT true,
      creado_en timestamptz NOT NULL DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS asistencia_cuadrante (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id text NOT NULL REFERENCES "user"(id),
      fecha date NOT NULL,
      turno_id uuid NOT NULL REFERENCES asistencia_turno(id),
      creado_en timestamptz NOT NULL DEFAULT now()
    );

CREATE UNIQUE INDEX IF NOT EXISTS asistencia_cuadrante_user_fecha_uq ON asistencia_cuadrante (user_id, fecha);

CREATE INDEX IF NOT EXISTS asistencia_cuadrante_fecha_idx ON asistencia_cuadrante (fecha);

CREATE TABLE IF NOT EXISTS asistencia_tipo_pausa (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      nombre text NOT NULL,
      retribuida boolean NOT NULL DEFAULT false,
      activo boolean NOT NULL DEFAULT true,
      creado_en timestamptz NOT NULL DEFAULT now()
    );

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
    );

CREATE UNIQUE INDEX IF NOT EXISTS asistencia_kiosko_secreto_uq ON asistencia_kiosko (secreto_hash);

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
    );

CREATE UNIQUE INDEX IF NOT EXISTS asistencia_dispositivo_credential_uq ON asistencia_dispositivo (credential_id);

CREATE INDEX IF NOT EXISTS asistencia_dispositivo_user_idx ON asistencia_dispositivo (user_id);

CREATE TABLE IF NOT EXISTS asistencia_qr_token (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      kiosko_id uuid NOT NULL REFERENCES asistencia_kiosko(id),
      token_hash text NOT NULL,
      creado_en timestamptz NOT NULL DEFAULT now(),
      expira_en timestamptz NOT NULL,
      usado_en timestamptz,
      usado_por text REFERENCES "user"(id)
    );

CREATE UNIQUE INDEX IF NOT EXISTS asistencia_qr_token_hash_uq ON asistencia_qr_token (token_hash);

CREATE INDEX IF NOT EXISTS asistencia_qr_token_expira_idx ON asistencia_qr_token (expira_en);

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
    );

CREATE INDEX IF NOT EXISTS asistencia_correccion_user_idx ON asistencia_correccion (user_id);

CREATE INDEX IF NOT EXISTS asistencia_correccion_estado_idx ON asistencia_correccion (estado);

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
    );

CREATE UNIQUE INDEX IF NOT EXISTS asistencia_fichaje_user_seq_uq ON asistencia_fichaje (user_id, seq);

CREATE INDEX IF NOT EXISTS asistencia_fichaje_user_ocurrido_idx ON asistencia_fichaje (user_id, ocurrido_en);

CREATE INDEX IF NOT EXISTS asistencia_fichaje_ocurrido_idx ON asistencia_fichaje (ocurrido_en);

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
    );

CREATE INDEX IF NOT EXISTS asistencia_ausencia_user_idx ON asistencia_ausencia (user_id);

CREATE INDEX IF NOT EXISTS asistencia_ausencia_rango_idx ON asistencia_ausencia (desde, hasta);

CREATE INDEX IF NOT EXISTS asistencia_ausencia_estado_idx ON asistencia_ausencia (estado);

CREATE TABLE IF NOT EXISTS asistencia_festivo (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      fecha date NOT NULL,
      nombre text NOT NULL,
      ambito asistencia_ambito_festivo NOT NULL DEFAULT 'nacional',
      activo boolean NOT NULL DEFAULT true,
      creado_en timestamptz NOT NULL DEFAULT now()
    );

CREATE UNIQUE INDEX IF NOT EXISTS asistencia_festivo_fecha_nombre_uq ON asistencia_festivo (fecha, nombre);

CREATE TABLE IF NOT EXISTS asistencia_auditoria (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      actor_id text REFERENCES "user"(id),
      accion text NOT NULL,
      recurso_tipo text NOT NULL,
      recurso_id text,
      detalle jsonb,
      ip text,
      creado_en timestamptz NOT NULL DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS asistencia_auditoria_creado_idx ON asistencia_auditoria (creado_en);

CREATE INDEX IF NOT EXISTS asistencia_auditoria_actor_idx ON asistencia_auditoria (actor_id);

CREATE OR REPLACE FUNCTION asistencia_bloquear_modificacion() RETURNS trigger AS $fn$
    BEGIN
      RAISE EXCEPTION 'La tabla % es de solo escritura (registro de jornada): % no permitido', TG_TABLE_NAME, TG_OP
        USING ERRCODE = 'restrict_violation';
    END;
    $fn$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS asistencia_fichaje_inmutable ON asistencia_fichaje;

CREATE TRIGGER asistencia_fichaje_inmutable
      BEFORE UPDATE OR DELETE ON asistencia_fichaje
      FOR EACH ROW EXECUTE FUNCTION asistencia_bloquear_modificacion();

DROP TRIGGER IF EXISTS asistencia_fichaje_sin_truncate ON asistencia_fichaje;

CREATE TRIGGER asistencia_fichaje_sin_truncate
      BEFORE TRUNCATE ON asistencia_fichaje
      FOR EACH STATEMENT EXECUTE FUNCTION asistencia_bloquear_modificacion();

DROP TRIGGER IF EXISTS asistencia_auditoria_inmutable ON asistencia_auditoria;

CREATE TRIGGER asistencia_auditoria_inmutable
      BEFORE UPDATE OR DELETE ON asistencia_auditoria
      FOR EACH ROW EXECUTE FUNCTION asistencia_bloquear_modificacion();

DROP TRIGGER IF EXISTS asistencia_auditoria_sin_truncate ON asistencia_auditoria;

CREATE TRIGGER asistencia_auditoria_sin_truncate
      BEFORE TRUNCATE ON asistencia_auditoria
      FOR EACH STATEMENT EXECUTE FUNCTION asistencia_bloquear_modificacion();
