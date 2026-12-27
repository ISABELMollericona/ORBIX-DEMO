-- Usuarios en línea. Solo crea una tabla nueva.
CREATE TABLE IF NOT EXISTS "presencia_sesion" (
  "sesion_id" TEXT NOT NULL,
  "usuario_id" INTEGER NOT NULL,
  "sucursal_id" INTEGER,
  "pantalla" TEXT NOT NULL,
  "detalle" TEXT,
  "ultima_accion" TEXT,
  "ultima_accion_en" TIMESTAMP(3),
  "ultima_interaccion" TIMESTAMP(3) NOT NULL,
  "visto_en" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "presencia_sesion_pkey" PRIMARY KEY ("sesion_id")
);
CREATE INDEX IF NOT EXISTS "presencia_sesion_visto_en_idx" ON "presencia_sesion"("visto_en");
