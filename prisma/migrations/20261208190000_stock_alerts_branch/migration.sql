-- Alertas de stock bajo por sucursal. "leida" = false significa alerta ACTIVA.
ALTER TABLE "alertas_stock_bajo" ADD COLUMN "sucursal_id" INTEGER;

CREATE INDEX "alertas_stock_bajo_sucursal_id_leida_idx" ON "alertas_stock_bajo"("sucursal_id", "leida");

-- Una sola alerta activa por producto y sucursal.
CREATE UNIQUE INDEX "alertas_stock_bajo_activa_key" ON "alertas_stock_bajo"("id_producto", "sucursal_id") WHERE "leida" = false;
