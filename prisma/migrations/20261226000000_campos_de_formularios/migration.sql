-- Campos que los formularios pedían y no se guardaban. Solo agrega columnas nulables.
ALTER TABLE "movimientos_inventario"
  ADD COLUMN IF NOT EXISTS "fecha_documento" DATE,
  ADD COLUMN IF NOT EXISTS "precio_venta" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "tipo_cambio" DECIMAL(10,4),
  ADD COLUMN IF NOT EXISTS "precio_compra_tc" DECIMAL(14,2),
  ADD COLUMN IF NOT EXISTS "precio_venta_tc" DECIMAL(14,2);

ALTER TABLE "compras"
  ADD COLUMN IF NOT EXISTS "con_factura" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "nro_doc_proveedor" TEXT;

ALTER TABLE "facturas"
  ADD COLUMN IF NOT EXISTS "monto_efectivo_usd" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "monto_qr_usd" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "tipo_cambio" DECIMAL(10,4);

ALTER TABLE "productos" ADD COLUMN IF NOT EXISTS "id_categoria" INTEGER;

DO $$ BEGIN
  ALTER TABLE "productos" ADD CONSTRAINT "productos_id_categoria_fkey"
    FOREIGN KEY ("id_categoria") REFERENCES "categorias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
