ALTER TABLE "devoluciones_ventas"
ADD COLUMN "id_detalle_factura" INTEGER;

WITH "linea_unica" AS (
  SELECT
    "id_factura",
    "id_producto",
    MIN("id") AS "id_detalle_factura"
  FROM "detalle_factura"
  GROUP BY "id_factura", "id_producto"
  HAVING COUNT(*) = 1
)
UPDATE "devoluciones_ventas"
SET "id_detalle_factura" = "linea_unica"."id_detalle_factura"
FROM "linea_unica"
WHERE "devoluciones_ventas"."id_detalle_factura" IS NULL
  AND "devoluciones_ventas"."id_factura" = "linea_unica"."id_factura"
  AND "devoluciones_ventas"."id_producto" = "linea_unica"."id_producto";

CREATE INDEX "devoluciones_ventas_id_detalle_factura_idx"
ON "devoluciones_ventas"("id_detalle_factura");

ALTER TABLE "devoluciones_ventas"
ADD CONSTRAINT "devoluciones_ventas_id_detalle_factura_fkey"
FOREIGN KEY ("id_detalle_factura") REFERENCES "detalle_factura"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
