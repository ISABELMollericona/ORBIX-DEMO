ALTER TABLE "lotes"
ADD COLUMN "sucursal_id" INTEGER,
ADD COLUMN "id_proveedor" INTEGER,
ALTER COLUMN "cantidad_inicial" TYPE DECIMAL(12,2) USING "cantidad_inicial"::DECIMAL(12,2);

WITH "lote_sucursal" AS (
  SELECT
    "detalle_compras"."id_lote",
    MIN("compras"."sucursal_id") AS "sucursal_id"
  FROM "detalle_compras"
  INNER JOIN "compras" ON "compras"."id" = "detalle_compras"."id_compra"
  WHERE "detalle_compras"."id_lote" IS NOT NULL
    AND "compras"."sucursal_id" IS NOT NULL
  GROUP BY "detalle_compras"."id_lote"
  HAVING COUNT(DISTINCT "compras"."sucursal_id") = 1
)
UPDATE "lotes"
SET "sucursal_id" = "lote_sucursal"."sucursal_id"
FROM "lote_sucursal"
WHERE "lotes"."id" = "lote_sucursal"."id_lote";

WITH "lote_proveedor" AS (
  SELECT
    "detalle_compras"."id_lote",
    MIN("compras"."id_proveedor") AS "id_proveedor"
  FROM "detalle_compras"
  INNER JOIN "compras" ON "compras"."id" = "detalle_compras"."id_compra"
  WHERE "detalle_compras"."id_lote" IS NOT NULL
    AND "compras"."id_proveedor" IS NOT NULL
  GROUP BY "detalle_compras"."id_lote"
  HAVING COUNT(DISTINCT "compras"."id_proveedor") = 1
)
UPDATE "lotes"
SET "id_proveedor" = "lote_proveedor"."id_proveedor"
FROM "lote_proveedor"
WHERE "lotes"."id" = "lote_proveedor"."id_lote";

CREATE INDEX "lotes_sucursal_id_idx" ON "lotes"("sucursal_id");

ALTER TABLE "lotes"
ADD CONSTRAINT "lotes_sucursal_id_fkey"
FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "lotes"
ADD CONSTRAINT "lotes_id_proveedor_fkey"
FOREIGN KEY ("id_proveedor") REFERENCES "proveedores"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
