ALTER TABLE "devoluciones_ventas"
  ALTER COLUMN "cantidad" TYPE DECIMAL(12,3) USING ROUND("cantidad"::numeric, 3),
  ALTER COLUMN "cantidad_aprobada" TYPE DECIMAL(12,3) USING ROUND("cantidad_aprobada"::numeric, 3);
