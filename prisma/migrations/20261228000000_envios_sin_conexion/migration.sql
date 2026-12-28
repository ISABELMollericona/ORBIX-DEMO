-- Modo sin internet. Solo crea una tabla nueva.
CREATE TABLE IF NOT EXISTS "envios_sin_conexion" (
  "id" TEXT NOT NULL,
  "usuario_id" INTEGER NOT NULL,
  "ruta" TEXT NOT NULL,
  "estado" INTEGER,
  "respuesta" TEXT,
  "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "envios_sin_conexion_pkey" PRIMARY KEY ("id")
);
