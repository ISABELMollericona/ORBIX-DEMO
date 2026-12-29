-- Facturación a Impuestos (SIAT): solo agrega columnas.
ALTER TABLE "siat_facturas"
  ADD COLUMN IF NOT EXISTS "paquete_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "punto_venta" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "tipo_factura" INTEGER,
  ADD COLUMN IF NOT EXISTS "ambiente" INTEGER,
  ADD COLUMN IF NOT EXISTS "cuis" TEXT,
  ADD COLUMN IF NOT EXISTS "numero_siat" INTEGER,
  ADD COLUMN IF NOT EXISTS "numero_anterior" TEXT,
  ADD COLUMN IF NOT EXISTS "mensaje_error" TEXT,
  ADD COLUMN IF NOT EXISTS "fecha_emision" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "fecha_envio" TIMESTAMP(3);

ALTER TABLE "siat_paquetes"
  ADD COLUMN IF NOT EXISTS "notas" TEXT,
  ADD COLUMN IF NOT EXISTS "cufd" TEXT,
  ADD COLUMN IF NOT EXISTS "cuis" TEXT,
  ADD COLUMN IF NOT EXISTS "punto_venta" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "codigo_recepcion_evento" TEXT,
  ADD COLUMN IF NOT EXISTS "mensaje_error" TEXT,
  ADD COLUMN IF NOT EXISTS "fecha_envio" TIMESTAMP(3);

ALTER TABLE "siat_eventos"
  ADD COLUMN IF NOT EXISTS "codigo_punto_venta" INTEGER;

ALTER TABLE "siat_anulaciones"
  ADD COLUMN IF NOT EXISTS "mensaje_error" TEXT,
  ADD COLUMN IF NOT EXISTS "id_usuario" INTEGER;

ALTER TABLE "sin_catalogos"
  ADD COLUMN IF NOT EXISTS "activo" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "notas_credito_debito"
  ADD COLUMN IF NOT EXISTS "codigo_recepcion" TEXT;
