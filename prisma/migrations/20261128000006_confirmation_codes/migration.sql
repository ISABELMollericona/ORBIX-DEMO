CREATE TABLE IF NOT EXISTS "codigos_confirmacion" (
  "id" SERIAL PRIMARY KEY,
  "usuario_id" INTEGER NOT NULL,
  "entidad" TEXT NOT NULL,
  "entidad_id" INTEGER NOT NULL,
  "accion" TEXT NOT NULL,
  "codigo_hash" TEXT NOT NULL,
  "intentos" INTEGER NOT NULL DEFAULT 0,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "consumed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "codigos_confirmacion_usuario_entidad_idx"
  ON "codigos_confirmacion" ("usuario_id", "entidad", "entidad_id", "accion");
