-- Las ventas a granel usan milésimas (0,125 kg). Con dos decimales el stock se redondeaba.
ALTER TABLE "lotes" ALTER COLUMN "cantidad_inicial" TYPE DECIMAL(12,3);
ALTER TABLE "stock" ALTER COLUMN "stock_total" TYPE DECIMAL(12,3), ALTER COLUMN "cantidad_disponible" TYPE DECIMAL(12,3);
ALTER TABLE "stock_lotes" ALTER COLUMN "cantidad" TYPE DECIMAL(12,3);
ALTER TABLE "movimientos_inventario" ALTER COLUMN "cantidad" TYPE DECIMAL(12,3), ALTER COLUMN "stock_anterior" TYPE DECIMAL(12,3), ALTER COLUMN "stock_posterior" TYPE DECIMAL(12,3);
ALTER TABLE "detalle_factura" ALTER COLUMN "cantidad" TYPE DECIMAL(12,3);
ALTER TABLE "detalle_traspasos" ALTER COLUMN "cantidad" TYPE DECIMAL(12,3);
