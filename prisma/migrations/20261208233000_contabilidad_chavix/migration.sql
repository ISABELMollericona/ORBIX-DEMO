-- Contabilidad como en CHAVIX: número correlativo, sucursal y estados del asiento.
ALTER TABLE "libro_diario"
  ADD COLUMN "numero" SERIAL NOT NULL,
  ADD COLUMN "sucursal_id" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "libro_diario" ALTER COLUMN "estado" SET DEFAULT 'APROBADO';

-- Los asientos que ya existían contaban como válidos.
UPDATE "libro_diario" SET "estado" = 'APROBADO' WHERE "estado" = 'ACTIVO';

CREATE UNIQUE INDEX "libro_diario_numero_key" ON "libro_diario"("numero");
CREATE INDEX "libro_diario_sucursal_id_fecha_idx" ON "libro_diario"("sucursal_id", "fecha");
