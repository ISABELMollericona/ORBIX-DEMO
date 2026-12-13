-- Clasificación ABC: CHAVIX guarda la cantidad vendida y el valor de inventario de cada producto.
ALTER TABLE "clasificacion_abc"
  ADD COLUMN IF NOT EXISTS "cantidad_vendida" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "valor_inventario" DECIMAL(14,2) NOT NULL DEFAULT 0;
