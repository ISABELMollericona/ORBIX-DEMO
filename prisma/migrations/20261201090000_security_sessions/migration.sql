ALTER TABLE "usuarios"
    ADD COLUMN "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "mfa_secret" TEXT,
    ADD COLUMN "locked_until" TIMESTAMP(3),
    ADD COLUMN "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "last_failed_at" TIMESTAMP(3);

CREATE TABLE "sesiones_usuario" (
    "id" TEXT NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "ip" TEXT,
    "agente" TEXT,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sesiones_usuario_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "intentos_login" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER,
    "identifier" TEXT NOT NULL,
    "ip" TEXT,
    "exitoso" BOOLEAN NOT NULL,
    "motivo" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "intentos_login_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "sesiones_usuario_usuario_id_activa_idx"
    ON "sesiones_usuario"("usuario_id", "activa");
CREATE INDEX "sesiones_usuario_expires_at_idx"
    ON "sesiones_usuario"("expires_at");
CREATE INDEX "intentos_login_identifier_created_at_idx"
    ON "intentos_login"("identifier", "created_at");
CREATE INDEX "intentos_login_usuario_id_created_at_idx"
    ON "intentos_login"("usuario_id", "created_at");

ALTER TABLE "sesiones_usuario"
    ADD CONSTRAINT "sesiones_usuario_usuario_id_fkey"
    FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "intentos_login"
    ADD CONSTRAINT "intentos_login_usuario_id_fkey"
    FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
