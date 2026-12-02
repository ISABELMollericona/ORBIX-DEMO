ALTER TABLE "movimientos_bancarios"
    ADD COLUMN "estado_conciliacion" TEXT NOT NULL DEFAULT 'PENDIENTE',
    ADD COLUMN "diferencia" DECIMAL(12,2),
    ADD COLUMN "observacion" TEXT,
    ADD COLUMN "numero_cuenta" TEXT,
    ADD COLUMN "hash_importacion" TEXT,
    ADD COLUMN "sucursal_id" INTEGER,
    ADD COLUMN "id_factura" INTEGER,
    ADD COLUMN "id_compra" INTEGER,
    ADD COLUMN "id_usuario" INTEGER;

UPDATE "movimientos_bancarios"
SET "estado_conciliacion" = 'CONCILIADA'
WHERE "conciliado" = TRUE;

CREATE UNIQUE INDEX "movimientos_bancarios_id_factura_key"
    ON "movimientos_bancarios"("id_factura");

CREATE UNIQUE INDEX "movimientos_bancarios_id_compra_key"
    ON "movimientos_bancarios"("id_compra");

CREATE UNIQUE INDEX "movimientos_bancarios_sucursal_id_numero_cuenta_hash_importacion_key"
    ON "movimientos_bancarios"("sucursal_id", "numero_cuenta", "hash_importacion");

CREATE INDEX "movimientos_bancarios_sucursal_id_fecha_idx"
    ON "movimientos_bancarios"("sucursal_id", "fecha");

ALTER TABLE "movimientos_bancarios"
    ADD CONSTRAINT "movimientos_bancarios_sucursal_id_fkey"
    FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "movimientos_bancarios"
    ADD CONSTRAINT "movimientos_bancarios_id_factura_fkey"
    FOREIGN KEY ("id_factura") REFERENCES "facturas"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "movimientos_bancarios"
    ADD CONSTRAINT "movimientos_bancarios_id_compra_fkey"
    FOREIGN KEY ("id_compra") REFERENCES "compras"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "movimientos_bancarios"
    ADD CONSTRAINT "movimientos_bancarios_id_usuario_fkey"
    FOREIGN KEY ("id_usuario") REFERENCES "usuarios"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
