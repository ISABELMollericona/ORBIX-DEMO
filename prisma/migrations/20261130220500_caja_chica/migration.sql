CREATE TABLE "cajas_chicas" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "sucursal_id" INTEGER NOT NULL,
    "saldo_inicial" DECIMAL(12,2) NOT NULL,
    "saldo_actual" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVA',
    "id_usuario_apertura" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cajas_chicas_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "caja_chica_movimientos" (
    "id" SERIAL NOT NULL,
    "caja_chica_id" INTEGER NOT NULL,
    "tipo" TEXT NOT NULL,
    "concepto" TEXT NOT NULL,
    "comprobante" TEXT,
    "monto" DECIMAL(12,2) NOT NULL,
    "saldo_anterior" DECIMAL(12,2) NOT NULL,
    "saldo_posterior" DECIMAL(12,2) NOT NULL,
    "id_usuario" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "caja_chica_movimientos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "cajas_chicas_sucursal_id_nombre_key"
    ON "cajas_chicas"("sucursal_id", "nombre");

CREATE INDEX "caja_chica_movimientos_caja_chica_id_created_at_idx"
    ON "caja_chica_movimientos"("caja_chica_id", "created_at");

ALTER TABLE "cajas_chicas"
    ADD CONSTRAINT "cajas_chicas_sucursal_id_fkey"
    FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "cajas_chicas"
    ADD CONSTRAINT "cajas_chicas_id_usuario_apertura_fkey"
    FOREIGN KEY ("id_usuario_apertura") REFERENCES "usuarios"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "caja_chica_movimientos"
    ADD CONSTRAINT "caja_chica_movimientos_caja_chica_id_fkey"
    FOREIGN KEY ("caja_chica_id") REFERENCES "cajas_chicas"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "caja_chica_movimientos"
    ADD CONSTRAINT "caja_chica_movimientos_id_usuario_fkey"
    FOREIGN KEY ("id_usuario") REFERENCES "usuarios"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
