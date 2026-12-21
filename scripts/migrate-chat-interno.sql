-- Migración del chat interno (tablas nuevas con prefijo chat_; no toca ninguna tabla existente).
-- Idempotente: se puede ejecutar más de una vez. Todo o nada (una sola transacción).
-- Uso:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f scripts/migrate-chat-interno.sql
-- (o pegar el contenido en el editor SQL de Neon)

CREATE TABLE IF NOT EXISTS chat_conversacion (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo        text NOT NULL CHECK (tipo IN ('general', 'directo')),
  clave       text NOT NULL UNIQUE,            -- 'general' o 'idA|idB' (ids ordenados)
  creada_en   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_mensaje (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversacion_id  uuid NOT NULL REFERENCES chat_conversacion(id),
  autor_id         text NOT NULL REFERENCES "user"(id),
  texto            text NOT NULL CHECK (char_length(texto) BETWEEN 1 AND 4000),
  responde_a       uuid REFERENCES chat_mensaje(id),
  creado_en        timestamptz NOT NULL DEFAULT now(),
  editado_en       timestamptz,
  retirado_en      timestamptz,
  retirado_por     text REFERENCES "user"(id)
);
CREATE INDEX IF NOT EXISTS chat_mensaje_conv_idx ON chat_mensaje (conversacion_id, creado_en DESC);

-- Cada texto anterior de un mensaje editado queda guardado aquí, para siempre.
CREATE TABLE IF NOT EXISTS chat_mensaje_version (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mensaje_id  uuid NOT NULL REFERENCES chat_mensaje(id),
  texto       text NOT NULL,
  guardada_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_version_msg_idx ON chat_mensaje_version (mensaje_id);

CREATE TABLE IF NOT EXISTS chat_lectura (
  conversacion_id uuid NOT NULL REFERENCES chat_conversacion(id),
  user_id         text NOT NULL REFERENCES "user"(id),
  leido_hasta     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversacion_id, user_id)
);

CREATE TABLE IF NOT EXISTS chat_reaccion (
  mensaje_id  uuid NOT NULL REFERENCES chat_mensaje(id),
  user_id     text NOT NULL REFERENCES "user"(id),
  clave       text NOT NULL,                    -- el propio emoji
  creada_en   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (mensaje_id, user_id, clave)
);

-- Las reacciones son emojis libres (si la tabla ya existía con la lista antigua, se actualiza la restricción).
ALTER TABLE chat_reaccion DROP CONSTRAINT IF EXISTS chat_reaccion_clave_check;
ALTER TABLE chat_reaccion DROP CONSTRAINT IF EXISTS chat_reaccion_largo;
ALTER TABLE chat_reaccion ADD CONSTRAINT chat_reaccion_largo CHECK (char_length(clave) BETWEEN 1 AND 16);

-- Nada se borra: la base de datos rechaza cualquier DELETE sobre conversaciones, mensajes y versiones.
CREATE OR REPLACE FUNCTION chat_no_borrar() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'El chat es un registro permanente: no se puede borrar (%).', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

-- Del mensaje solo pueden cambiar el texto (al editar), editado_en y retirado_*; autor, fecha y conversación son inmutables.
CREATE OR REPLACE FUNCTION chat_mensaje_inmutable() RETURNS trigger AS $$
BEGIN
  IF NEW.autor_id IS DISTINCT FROM OLD.autor_id
     OR NEW.conversacion_id IS DISTINCT FROM OLD.conversacion_id
     OR NEW.creado_en IS DISTINCT FROM OLD.creado_en
     OR NEW.responde_a IS DISTINCT FROM OLD.responde_a THEN
    RAISE EXCEPTION 'Autor, fecha y conversación de un mensaje no se pueden modificar.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION chat_version_inmutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Las versiones guardadas de un mensaje no se pueden modificar.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS chat_mensaje_no_borrar ON chat_mensaje;
CREATE TRIGGER chat_mensaje_no_borrar BEFORE DELETE ON chat_mensaje FOR EACH ROW EXECUTE FUNCTION chat_no_borrar();
DROP TRIGGER IF EXISTS chat_conversacion_no_borrar ON chat_conversacion;
CREATE TRIGGER chat_conversacion_no_borrar BEFORE DELETE ON chat_conversacion FOR EACH ROW EXECUTE FUNCTION chat_no_borrar();
DROP TRIGGER IF EXISTS chat_version_no_borrar ON chat_mensaje_version;
CREATE TRIGGER chat_version_no_borrar BEFORE DELETE ON chat_mensaje_version FOR EACH ROW EXECUTE FUNCTION chat_no_borrar();
DROP TRIGGER IF EXISTS chat_version_no_modificar ON chat_mensaje_version;
CREATE TRIGGER chat_version_no_modificar BEFORE UPDATE ON chat_mensaje_version FOR EACH ROW EXECUTE FUNCTION chat_version_inmutable();
DROP TRIGGER IF EXISTS chat_mensaje_campos_fijos ON chat_mensaje;
CREATE TRIGGER chat_mensaje_campos_fijos BEFORE UPDATE ON chat_mensaje FOR EACH ROW EXECUTE FUNCTION chat_mensaje_inmutable();

-- Canal general
INSERT INTO chat_conversacion (tipo, clave) VALUES ('general', 'general') ON CONFLICT (clave) DO NOTHING;

-- ─── Fase 2: fotos, archivos, GIFs ───────────────────────────────────────────
ALTER TABLE chat_mensaje ADD COLUMN IF NOT EXISTS gif_url text;
ALTER TABLE chat_mensaje DROP CONSTRAINT IF EXISTS chat_mensaje_texto_check;
ALTER TABLE chat_mensaje DROP CONSTRAINT IF EXISTS chat_mensaje_texto_largo;
ALTER TABLE chat_mensaje ADD CONSTRAINT chat_mensaje_texto_largo CHECK (char_length(texto) <= 4000);

CREATE TABLE IF NOT EXISTS chat_adjunto (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mensaje_id  uuid NOT NULL REFERENCES chat_mensaje(id),
  ruta        text NOT NULL,          -- nombre del archivo en la carpeta privada (nunca se borra)
  nombre      text NOT NULL,
  mime        text NOT NULL,
  bytes       integer NOT NULL,
  creado_en   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_adjunto_msg_idx ON chat_adjunto (mensaje_id);

DROP TRIGGER IF EXISTS chat_adjunto_no_borrar ON chat_adjunto;
CREATE TRIGGER chat_adjunto_no_borrar BEFORE DELETE ON chat_adjunto FOR EACH ROW EXECUTE FUNCTION chat_no_borrar();
DROP TRIGGER IF EXISTS chat_adjunto_no_modificar ON chat_adjunto;
CREATE TRIGGER chat_adjunto_no_modificar BEFORE UPDATE ON chat_adjunto FOR EACH ROW EXECUTE FUNCTION chat_version_inmutable();

-- ─── Fase 3: stickers y respuestas rápidas editables ─────────────────────────
CREATE TABLE IF NOT EXISTS chat_sticker (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre      text NOT NULL CHECK (char_length(nombre) BETWEEN 1 AND 40),
  ruta        text NOT NULL,               -- archivo en la carpeta privada del chat
  mime        text NOT NULL,
  creado_por  text NOT NULL REFERENCES "user"(id),
  activo      boolean NOT NULL DEFAULT true,   -- "ocultar" en vez de borrar
  creado_en   timestamptz NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS chat_sticker_no_borrar ON chat_sticker;
CREATE TRIGGER chat_sticker_no_borrar BEFORE DELETE ON chat_sticker FOR EACH ROW EXECUTE FUNCTION chat_no_borrar();

ALTER TABLE chat_mensaje ADD COLUMN IF NOT EXISTS sticker_id uuid REFERENCES chat_sticker(id);

CREATE TABLE IF NOT EXISTS chat_respuesta_rapida (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  texto       text NOT NULL CHECK (char_length(texto) BETWEEN 1 AND 80),
  orden       integer NOT NULL DEFAULT 0,
  activa      boolean NOT NULL DEFAULT true,   -- las quitadas se desactivan, no se borran
  creada_en   timestamptz NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS chat_rapida_no_borrar ON chat_respuesta_rapida;
CREATE TRIGGER chat_rapida_no_borrar BEFORE DELETE ON chat_respuesta_rapida FOR EACH ROW EXECUTE FUNCTION chat_no_borrar();

INSERT INTO chat_respuesta_rapida (texto, orden)
SELECT t.texto, t.orden FROM (VALUES
  ('👍 Hecho', 1), ('✈️ ¡Venta cerrada!', 2), ('☕ ¿Café?', 3),
  ('🙏 Gracias', 4), ('🎉 ¡Enhorabuena!', 5), ('👀 Lo miro ahora', 6)
) AS t(texto, orden)
WHERE NOT EXISTS (SELECT 1 FROM chat_respuesta_rapida);

-- ─── Stickers personales: cada persona guarda los suyos (y los que le gusten de otros) ───
CREATE TABLE IF NOT EXISTS chat_sticker_guardado (
  user_id     text NOT NULL REFERENCES "user"(id),
  sticker_id  uuid NOT NULL REFERENCES chat_sticker(id),
  activo      boolean NOT NULL DEFAULT true,   -- "quitar" = desactivar, no borrar
  guardado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, sticker_id)
);
INSERT INTO chat_sticker_guardado (user_id, sticker_id)
SELECT creado_por, id FROM chat_sticker ON CONFLICT DO NOTHING;
