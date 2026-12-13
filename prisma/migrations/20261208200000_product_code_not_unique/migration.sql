-- Como CHAVIX, dos productos pueden tener el mismo codigo.
DROP INDEX "productos_codigo_key";
CREATE INDEX "productos_codigo_idx" ON "productos"("codigo");
