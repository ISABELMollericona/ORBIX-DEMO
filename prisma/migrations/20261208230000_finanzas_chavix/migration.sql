-- Finanzas como en CHAVIX: solo agrega columnas y tablas.
ALTER TABLE "flujo_caja_movimientos"
  ADD COLUMN "fecha" DATE,
  ADD COLUMN "nro_documento" TEXT,
  ADD COLUMN "nro_factura" TEXT,
  ADD COLUMN "deudor_acreedor" TEXT,
  ADD COLUMN "glosa" TEXT,
  ADD COLUMN "responsable" TEXT,
  ADD COLUMN "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
  ADD COLUMN "sucursal_id" INTEGER,
  ADD COLUMN "id_usuario" INTEGER;

CREATE INDEX "flujo_caja_movimientos_sucursal_id_fecha_idx" ON "flujo_caja_movimientos"("sucursal_id", "fecha");

CREATE TABLE "cobros_registrados" (
  "id" SERIAL NOT NULL,
  "numero_factura" TEXT NOT NULL,
  "cliente" TEXT NOT NULL,
  "monto" DECIMAL(12,2) NOT NULL,
  "medio_pago" TEXT NOT NULL,
  "referencia" TEXT,
  "observaciones" TEXT,
  "estado" TEXT NOT NULL DEFAULT 'REGISTRADO',
  "id_usuario" INTEGER NOT NULL,
  "sucursal_id" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cobros_registrados_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "cobros_registrados_sucursal_id_created_at_idx" ON "cobros_registrados"("sucursal_id", "created_at");

CREATE TABLE "conceptos_pago" (
  "id" SERIAL NOT NULL,
  "nombre" TEXT NOT NULL,
  "activo" BOOLEAN NOT NULL DEFAULT true,
  "id_usuario" INTEGER,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "conceptos_pago_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pagos_compras" (
  "id" SERIAL NOT NULL,
  "fecha" DATE NOT NULL,
  "nro_documento" TEXT,
  "pagar_a" TEXT NOT NULL,
  "id_concepto" INTEGER,
  "glosa" TEXT,
  "responsable" TEXT,
  "efectivo_referencia" TEXT,
  "efectivo_bs" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "efectivo_sus" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "tarjeta_referencia" TEXT,
  "tarjeta_bs" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "tarjeta_sus" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "total_bs" DECIMAL(12,2) NOT NULL,
  "total_sus" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "estado" TEXT NOT NULL DEFAULT 'REGISTRADO',
  "id_usuario" INTEGER NOT NULL,
  "sucursal_id" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pagos_compras_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "pagos_compras_sucursal_id_fecha_idx" ON "pagos_compras"("sucursal_id", "fecha");

ALTER TABLE "pagos_compras" ADD CONSTRAINT "pagos_compras_id_concepto_fkey"
  FOREIGN KEY ("id_concepto") REFERENCES "conceptos_pago"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "caja_chica_solicitudes" (
  "id" SERIAL NOT NULL,
  "numero_comprobante" TEXT,
  "beneficiario" TEXT NOT NULL,
  "concepto" TEXT NOT NULL,
  "monto_fondo" DECIMAL(12,2) NOT NULL,
  "monto_gasto" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
  "observaciones" TEXT,
  "id_usuario" INTEGER NOT NULL,
  "sucursal_id" INTEGER NOT NULL,
  "fecha_solicitud" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "fecha_pago" TIMESTAMP(3),
  CONSTRAINT "caja_chica_solicitudes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "caja_chica_solicitudes_sucursal_id_fecha_solicitud_idx" ON "caja_chica_solicitudes"("sucursal_id", "fecha_solicitud");
