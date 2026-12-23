-- Índices para claves foráneas y fechas usadas por listas e informes.
-- Solo crea índices: no cambia ni borra datos.

CREATE INDEX IF NOT EXISTS "facturas_sucursal_id_fecha_idx" ON "facturas"("sucursal_id", "fecha");
CREATE INDEX IF NOT EXISTS "facturas_fecha_idx" ON "facturas"("fecha");
CREATE INDEX IF NOT EXISTS "facturas_id_caja_sesion_idx" ON "facturas"("id_caja_sesion");
CREATE INDEX IF NOT EXISTS "facturas_id_cliente_idx" ON "facturas"("id_cliente");
CREATE INDEX IF NOT EXISTS "detalle_factura_id_factura_idx" ON "detalle_factura"("id_factura");
CREATE INDEX IF NOT EXISTS "detalle_factura_id_producto_idx" ON "detalle_factura"("id_producto");
CREATE INDEX IF NOT EXISTS "stock_id_producto_sucursal_id_idx" ON "stock"("id_producto", "sucursal_id");
CREATE INDEX IF NOT EXISTS "stock_sucursal_id_idx" ON "stock"("sucursal_id");
CREATE INDEX IF NOT EXISTS "stock_lotes_id_lote_idx" ON "stock_lotes"("id_lote");
CREATE INDEX IF NOT EXISTS "lotes_id_producto_sucursal_id_idx" ON "lotes"("id_producto", "sucursal_id");
CREATE INDEX IF NOT EXISTS "movimientos_inventario_id_producto_created_at_idx" ON "movimientos_inventario"("id_producto", "created_at");
CREATE INDEX IF NOT EXISTS "movimientos_inventario_sucursal_id_created_at_idx" ON "movimientos_inventario"("sucursal_id", "created_at");
CREATE INDEX IF NOT EXISTS "compras_sucursal_id_created_at_idx" ON "compras"("sucursal_id", "created_at");
CREATE INDEX IF NOT EXISTS "detalle_compras_id_compra_idx" ON "detalle_compras"("id_compra");
CREATE INDEX IF NOT EXISTS "detalle_compras_id_producto_idx" ON "detalle_compras"("id_producto");
CREATE INDEX IF NOT EXISTS "devoluciones_ventas_id_factura_idx" ON "devoluciones_ventas"("id_factura");
CREATE INDEX IF NOT EXISTS "caja_sesiones_id_usuario_estado_idx" ON "caja_sesiones"("id_usuario", "estado");
CREATE INDEX IF NOT EXISTS "caja_sesiones_sucursal_id_fecha_apertura_idx" ON "caja_sesiones"("sucursal_id", "fecha_apertura");
