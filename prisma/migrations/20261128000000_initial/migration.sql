-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "usuarios" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "apellidos" TEXT,
    "ci" TEXT,
    "username" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "telefono" TEXT,
    "id_rol" INTEGER NOT NULL,
    "imagen" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT,
    "es_admin" BOOLEAN NOT NULL DEFAULT false,
    "estado" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modulos" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "icono" TEXT,
    "grupo" TEXT,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "estado" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "modulos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permisos" (
    "id" SERIAL NOT NULL,
    "id_modulo" INTEGER NOT NULL,
    "accion" TEXT NOT NULL,
    "estado" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "permisos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rol_permiso" (
    "id_rol" INTEGER NOT NULL,
    "id_permiso" INTEGER NOT NULL,

    CONSTRAINT "rol_permiso_pkey" PRIMARY KEY ("id_rol","id_permiso")
);

-- CreateTable
CREATE TABLE "sucursales" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'SUCURSAL',
    "codigo_sin" INTEGER,
    "direccion" TEXT,
    "telefono" TEXT,
    "municipio" TEXT,
    "estado" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sucursales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sucursal_usuario" (
    "sucursal_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sucursal_usuario_pkey" PRIMARY KEY ("sucursal_id","usuario_id")
);

-- CreateTable
CREATE TABLE "categorias" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT,
    "mostrar_en_tienda" BOOLEAN NOT NULL DEFAULT true,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',

    CONSTRAINT "categorias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subcategorias" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "id_categoria" INTEGER NOT NULL,
    "descripcion" TEXT,
    "mostrar_en_tienda" BOOLEAN NOT NULL DEFAULT true,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',

    CONSTRAINT "subcategorias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marcas" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT,
    "mostrar_en_tienda" BOOLEAN NOT NULL DEFAULT true,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',

    CONSTRAINT "marcas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unidades_medida" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "abreviatura" TEXT,
    "codigo_siat" INTEGER,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',

    CONSTRAINT "unidades_medida_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "productos" (
    "id" SERIAL NOT NULL,
    "codigo" TEXT,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT,
    "codigo_barras" TEXT,
    "precio_compra" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "precio_venta" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "margen_utilidad" DECIMAL(5,2),
    "codigo_producto_sin" INTEGER,
    "codigo_actividad_sin" TEXT,
    "cant_min_inventario" INTEGER,
    "cant_max_inventario" INTEGER,
    "cant_min_pedido" INTEGER,
    "alerta_caducidad_dias" INTEGER,
    "control_inventario" BOOLEAN NOT NULL DEFAULT true,
    "perecedero" BOOLEAN NOT NULL DEFAULT false,
    "granel" BOOLEAN NOT NULL DEFAULT false,
    "favorito" BOOLEAN NOT NULL DEFAULT false,
    "solo_compra" BOOLEAN NOT NULL DEFAULT false,
    "mostrar_en_tienda" BOOLEAN NOT NULL DEFAULT true,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
    "id_subcategoria" INTEGER,
    "id_marca" INTEGER,
    "id_unidad_medida" INTEGER,
    "peso" DECIMAL(10,3),
    "volumen" DECIMAL(10,3),
    "temperatura_minima" DECIMAL(5,2),
    "temperatura_maxima" DECIMAL(5,2),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "productos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "producto_precios_sucursal" (
    "id" SERIAL NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "sucursal_id" INTEGER NOT NULL,
    "precio_venta" DECIMAL(12,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "producto_precios_sucursal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "homologacion_productos" (
    "id" SERIAL NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "codigo_producto_sin" INTEGER NOT NULL,
    "codigo_actividad" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "homologacion_productos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lotes" (
    "id" SERIAL NOT NULL,
    "id_producto" INTEGER NOT NULL,
    "numero_lote" TEXT NOT NULL,
    "fecha_vencimiento" TIMESTAMP(3),
    "fecha_ingreso" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cantidad_inicial" INTEGER NOT NULL DEFAULT 0,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock" (
    "id" SERIAL NOT NULL,
    "id_producto" INTEGER NOT NULL,
    "sucursal_id" INTEGER,
    "stock_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cantidad_disponible" DECIMAL(12,2) NOT NULL DEFAULT 0,

    CONSTRAINT "stock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_lotes" (
    "id" SERIAL NOT NULL,
    "id_lote" INTEGER NOT NULL,
    "cantidad" DECIMAL(12,2) NOT NULL DEFAULT 0,

    CONSTRAINT "stock_lotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimientos_inventario" (
    "id" SERIAL NOT NULL,
    "tipo" TEXT NOT NULL,
    "subtipo" TEXT,
    "motivo" TEXT,
    "tipo_documento" TEXT,
    "id_producto" INTEGER NOT NULL,
    "cantidad" DECIMAL(12,2) NOT NULL,
    "stock_anterior" DECIMAL(12,2),
    "stock_posterior" DECIMAL(12,2),
    "costo_unitario" DECIMAL(12,2),
    "documento_referencia" TEXT,
    "observacion" TEXT,
    "id_usuario" INTEGER,
    "id_lote" INTEGER,
    "numero_lote" TEXT,
    "fecha_vencimiento_lote" TIMESTAMP(3),
    "sucursal_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "movimientos_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proveedores" (
    "id" SERIAL NOT NULL,
    "tipo_documento" TEXT,
    "numero_documento" TEXT,
    "nombre_fiscal" TEXT NOT NULL,
    "telefono" TEXT,
    "direccion" TEXT,
    "email" TEXT,
    "contacto" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "proveedores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "producto_proveedor" (
    "id" SERIAL NOT NULL,
    "id_producto" INTEGER NOT NULL,
    "id_proveedor" INTEGER NOT NULL,
    "precio_compra" DECIMAL(12,2),

    CONSTRAINT "producto_proveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compras" (
    "id" SERIAL NOT NULL,
    "id_proveedor" INTEGER,
    "nit_proveedor" TEXT,
    "razon_social" TEXT,
    "nro_factura" TEXT,
    "fecha_factura" TIMESTAMP(3),
    "codigo_autorizacion" TEXT,
    "nro_dui_dim" TEXT,
    "glosa" TEXT,
    "codigo_control" TEXT,
    "importe_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "descuento" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "gift_card" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_pagar" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_pagado" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_saldo" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "importe_ice" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "importe_iehd" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "importe_ipj" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "tasas" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "otro_no_sujeto_cf" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "importes_exentos" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "importe_tasa_cero" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "sub_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVA',
    "forma_pago" TEXT,
    "fecha_vencimiento" TIMESTAMP(3),
    "observacion_mora" TEXT,
    "estado_envio" TEXT,
    "sucursal_id" INTEGER,
    "id_usuario" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compras_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalle_compras" (
    "id" SERIAL NOT NULL,
    "id_compra" INTEGER NOT NULL,
    "id_producto" INTEGER NOT NULL,
    "id_lote" INTEGER,
    "cantidad" INTEGER NOT NULL,
    "precio_unitario" DECIMAL(12,2) NOT NULL,
    "precio_total" DECIMAL(12,2) NOT NULL,
    "precio_venta" DECIMAL(12,2),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "detalle_compras_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clientes" (
    "id" SERIAL NOT NULL,
    "tipo_documento" TEXT NOT NULL DEFAULT 'CI',
    "nit_ci" TEXT,
    "complemento" TEXT,
    "nombre" TEXT NOT NULL,
    "correo" TEXT,
    "telefono" TEXT,
    "direccion" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
    "nit_verificado" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "clientes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "facturas" (
    "id" SERIAL NOT NULL,
    "numero_factura" TEXT,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "id_cliente" INTEGER,
    "nit_ci" TEXT,
    "nombre_cliente" TEXT,
    "tipo_documento" TEXT,
    "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "descuento" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "monto_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "monto_pago" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cambio" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "metodo_pago" TEXT NOT NULL DEFAULT 'EFECTIVO',
    "monto_efectivo" DECIMAL(12,2),
    "monto_tarjeta" DECIMAL(12,2),
    "monto_transferencia" DECIMAL(12,2),
    "monto_deposito" DECIMAL(12,2),
    "moneda" TEXT NOT NULL DEFAULT 'BOB',
    "estado" TEXT NOT NULL DEFAULT 'EMITIDA',
    "tipo_venta" TEXT NOT NULL DEFAULT 'FACTURA',
    "id_usuario" INTEGER NOT NULL,
    "id_caja_sesion" INTEGER,
    "sucursal_id" INTEGER,
    "codigo_emision_siat" INTEGER,
    "leyenda" TEXT,
    "codigo_excepcion" INTEGER,
    "nit_invalido" BOOLEAN NOT NULL DEFAULT false,
    "cafc" TEXT,
    "numero_factura_cafc" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "facturas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalle_factura" (
    "id" SERIAL NOT NULL,
    "id_factura" INTEGER NOT NULL,
    "id_producto" INTEGER NOT NULL,
    "id_lote" INTEGER,
    "id_stock_lote" INTEGER,
    "cantidad" DECIMAL(12,2) NOT NULL,
    "precio_unitario" DECIMAL(12,2) NOT NULL,
    "descuento_tipo" TEXT,
    "descuento_valor" DECIMAL(12,2),
    "es_bonificacion" BOOLEAN NOT NULL DEFAULT false,
    "subtotal" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "detalle_factura_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devoluciones_ventas" (
    "id" SERIAL NOT NULL,
    "id_factura" INTEGER NOT NULL,
    "id_producto" INTEGER NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "motivo" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "cantidad_aprobada" INTEGER,
    "observacion" TEXT,
    "id_usuario_registra" INTEGER,
    "id_usuario_autoriza" INTEGER,
    "fecha_devolucion" TIMESTAMP(3),
    "fecha_autorizacion" TIMESTAMP(3),
    "fecha_completacion" TIMESTAMP(3),
    "id_nota_credito" INTEGER,
    "sucursal_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "devoluciones_ventas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notas_credito_debito" (
    "id" SERIAL NOT NULL,
    "tipo" TEXT NOT NULL,
    "nro_nota" TEXT,
    "nit_ci_cex" TEXT,
    "nombre_razon_social" TEXT,
    "fecha_factura" TIMESTAMP(3),
    "factura_no" TEXT,
    "fecha_nota" TIMESTAMP(3),
    "nota_no" TEXT,
    "glosa_observacion" TEXT,
    "importe_factura" DECIMAL(12,2),
    "descuento_general" DECIMAL(12,2),
    "total_factura" DECIMAL(12,2),
    "importe_devolucion" DECIMAL(12,2),
    "descuento_devolucion" DECIMAL(12,2),
    "total_devolucion" DECIMAL(12,2),
    "estado" TEXT NOT NULL DEFAULT 'ACTIVA',
    "id_factura" INTEGER,
    "id_usuario" INTEGER,
    "cuf" TEXT,
    "cufd" TEXT,
    "estado_siat" TEXT,
    "cuf_factura_original" TEXT,
    "xml_generado" TEXT,
    "respuesta_siat" TEXT,
    "sucursal_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notas_credito_debito_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalle_notas_credito_debito" (
    "id" SERIAL NOT NULL,
    "id_nota" INTEGER NOT NULL,
    "seccion" TEXT NOT NULL,
    "id_producto" INTEGER,
    "descripcion" TEXT,
    "cantidad" DECIMAL(12,2) NOT NULL,
    "precio_unitario" DECIMAL(12,2) NOT NULL,
    "subtotal" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "detalle_notas_credito_debito_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cotizaciones" (
    "id" SERIAL NOT NULL,
    "nro_cotizacion" TEXT,
    "id_cliente" INTEGER,
    "nit_ci" TEXT,
    "nombre_cliente" TEXT,
    "glosa" TEXT,
    "importe" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "descuento" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "tipo_cambio" DECIMAL(10,2) NOT NULL DEFAULT 1,
    "forma_pago" TEXT,
    "oferta_valida" TEXT,
    "disposicion_entrega" TEXT,
    "lugar_entrega" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVA',
    "id_usuario" INTEGER,
    "sucursal_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cotizaciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalle_cotizaciones" (
    "id" SERIAL NOT NULL,
    "id_cotizacion" INTEGER NOT NULL,
    "id_producto" INTEGER NOT NULL,
    "cantidad" DECIMAL(12,2) NOT NULL,
    "precio_unitario" DECIMAL(12,2) NOT NULL,
    "subtotal" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "detalle_cotizaciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "traspasos" (
    "id" SERIAL NOT NULL,
    "codigo" TEXT,
    "sucursal_origen_id" INTEGER NOT NULL,
    "sucursal_destino_id" INTEGER NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "observacion" TEXT,
    "id_usuario" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "traspasos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalle_traspasos" (
    "id" SERIAL NOT NULL,
    "id_traspaso" INTEGER NOT NULL,
    "id_producto" INTEGER NOT NULL,
    "cantidad" DECIMAL(12,2) NOT NULL,
    "observacion" TEXT,

    CONSTRAINT "detalle_traspasos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "caja_sesiones" (
    "id" SERIAL NOT NULL,
    "id_usuario" INTEGER NOT NULL,
    "monto_apertura" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "efectivo_apertura" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "banco_qr_apertura" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_ventas" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_descuentos" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cantidad_ventas" INTEGER NOT NULL DEFAULT 0,
    "total_ingresos" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_egresos" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "monto_cierre" DECIMAL(12,2),
    "efectivo_cierre" DECIMAL(12,2),
    "banco_qr_cierre" DECIMAL(12,2),
    "diferencia" DECIMAL(12,2),
    "estado" TEXT NOT NULL DEFAULT 'ABIERTA',
    "observacion_cierre" TEXT,
    "fecha_apertura" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fecha_cierre" TIMESTAMP(3),
    "sucursal_id" INTEGER,

    CONSTRAINT "caja_sesiones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flujo_caja" (
    "id" SERIAL NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL,
    "dia_semana" TEXT,
    "saldo_inicial" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "ingresos_operacionales" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "egresos_operacionales" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "ingresos_no_operacionales" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "egresos_no_operacionales" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "saldo_final" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "proyectado" BOOLEAN NOT NULL DEFAULT false,
    "observaciones" TEXT,
    "sucursal_id" INTEGER,

    CONSTRAINT "flujo_caja_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flujo_caja_movimientos" (
    "id" SERIAL NOT NULL,
    "flujo_caja_id" INTEGER,
    "tipo" TEXT NOT NULL,
    "concepto" TEXT NOT NULL,
    "monto" DECIMAL(12,2) NOT NULL,
    "metodo_pago" TEXT,
    "referencia" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "flujo_caja_movimientos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cobros_ingresos" (
    "id" SERIAL NOT NULL,
    "concepto" TEXT NOT NULL,
    "monto" DECIMAL(12,2) NOT NULL,
    "tipo" TEXT NOT NULL,
    "metodo_pago" TEXT,
    "referencia" TEXT,
    "id_usuario" INTEGER,
    "sucursal_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cobros_ingresos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cuentas_por_cobrar" (
    "id" SERIAL NOT NULL,
    "id_cliente" INTEGER,
    "id_factura" INTEGER,
    "monto" DECIMAL(12,2) NOT NULL,
    "monto_pagado" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "saldo" DECIMAL(12,2) NOT NULL,
    "fecha_vencimiento" TIMESTAMP(3),
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cuentas_por_cobrar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cuentas_por_pagar" (
    "id" SERIAL NOT NULL,
    "id_proveedor" INTEGER,
    "id_compra" INTEGER,
    "monto" DECIMAL(12,2) NOT NULL,
    "monto_pagado" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "saldo" DECIMAL(12,2) NOT NULL,
    "fecha_vencimiento" TIMESTAMP(3),
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cuentas_por_pagar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_cuentas" (
    "id" SERIAL NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "naturaleza" TEXT NOT NULL,
    "nivel" INTEGER NOT NULL DEFAULT 1,
    "id_padre" INTEGER,
    "es_detalle" BOOLEAN NOT NULL DEFAULT false,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',

    CONSTRAINT "plan_cuentas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "libro_diario" (
    "id" SERIAL NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL,
    "nro_asiento" TEXT,
    "glosa" TEXT,
    "tipo_asiento" TEXT,
    "referencia" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "libro_diario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalle_libro_diario" (
    "id" SERIAL NOT NULL,
    "id_asiento" INTEGER NOT NULL,
    "id_cuenta" INTEGER NOT NULL,
    "debe" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "haber" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "glosa" TEXT,

    CONSTRAINT "detalle_libro_diario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimientos_bancarios" (
    "id" SERIAL NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL,
    "referencia" TEXT,
    "concepto" TEXT,
    "monto" DECIMAL(12,2) NOT NULL,
    "tipo" TEXT NOT NULL,
    "conciliado" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimientos_bancarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auditoria_system" (
    "id" SERIAL NOT NULL,
    "tabla" TEXT NOT NULL,
    "accion" TEXT NOT NULL,
    "registro_id" INTEGER,
    "datos_antes" JSONB,
    "datos_despues" JSONB,
    "id_usuario" INTEGER,
    "ip" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auditoria_system_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "configuraciones" (
    "id" SERIAL NOT NULL,
    "clave" TEXT NOT NULL,
    "valor" TEXT NOT NULL,
    "grupo" TEXT,
    "tipo" TEXT NOT NULL DEFAULT 'text',

    CONSTRAINT "configuraciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "siat_config" (
    "id" SERIAL NOT NULL,
    "cuis" TEXT,
    "id_cuis" INTEGER,
    "cufd" TEXT,
    "id_cufd" INTEGER,
    "codigo_control" TEXT,
    "codigo_sistema" TEXT,
    "fecha_vigencia_cuis" TIMESTAMP(3),
    "fecha_vigencia_cufd" TIMESTAMP(3),
    "nit" TEXT,
    "codigo_ambiente" INTEGER NOT NULL DEFAULT 2,
    "codigo_modalidad" INTEGER NOT NULL DEFAULT 2,
    "codigo_sucursal" TEXT NOT NULL DEFAULT '0',
    "codigo_punto_venta" TEXT NOT NULL DEFAULT '0',
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "usuario_id" INTEGER,
    "notas" TEXT,
    "cufd_anterior" TEXT,
    "razon_social" TEXT,
    "nombre_empresa" TEXT,
    "municipio" TEXT,
    "direccion" TEXT,
    "telefono" TEXT,
    "actividad_economica" TEXT,
    "leyenda" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "siat_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "siat_facturas" (
    "id" SERIAL NOT NULL,
    "id_factura" INTEGER NOT NULL,
    "cuf" TEXT,
    "cufd" TEXT,
    "codigo_control" TEXT,
    "xml_generado" TEXT,
    "hash_archivo" TEXT,
    "respuesta_siat" JSONB,
    "codigo_recepcion" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "codigo_emision" INTEGER,
    "sector" INTEGER,
    "tipo_punto_venta" INTEGER,
    "id_evento" INTEGER,
    "cafc" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "siat_facturas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "siat_paquetes" (
    "id" SERIAL NOT NULL,
    "codigo_emision" INTEGER NOT NULL,
    "archivo_paquete" TEXT,
    "hash_archivo" TEXT,
    "cantidad_facturas" INTEGER NOT NULL DEFAULT 0,
    "cantidad_procesadas" INTEGER NOT NULL DEFAULT 0,
    "cantidad_exitosas" INTEGER NOT NULL DEFAULT 0,
    "cantidad_rechazadas" INTEGER NOT NULL DEFAULT 0,
    "respuesta_siat" JSONB,
    "codigo_recepcion" TEXT,
    "estado_paquete" TEXT NOT NULL DEFAULT 'pendiente',
    "estado_envio" TEXT NOT NULL DEFAULT 'pendiente',
    "intentos_envio" INTEGER NOT NULL DEFAULT 0,
    "numero_intento" INTEGER NOT NULL DEFAULT 0,
    "proximo_reintento" TIMESTAMP(3),
    "max_reintentos_verificacion" INTEGER,
    "sector" INTEGER,
    "cafc" TEXT,
    "id_evento" INTEGER,
    "usuario_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "siat_paquetes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "siat_eventos" (
    "id" SERIAL NOT NULL,
    "codigo_evento" INTEGER NOT NULL,
    "descripcion" TEXT,
    "fecha_inicio_evento" TIMESTAMP(3),
    "fecha_fin_evento" TIMESTAMP(3),
    "cufd_evento" TEXT,
    "cuis_evento" TEXT,
    "codigo_recepcion" TEXT,
    "estado_evento" TEXT,
    "respuesta_siat" JSONB,
    "mensaje_error" TEXT,
    "fecha_registro_siat" TIMESTAMP(3),
    "fecha_cierre_siat" TIMESTAMP(3),
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "usuario_id" INTEGER,
    "notas" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "siat_eventos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "siat_anulaciones" (
    "id" SERIAL NOT NULL,
    "id_siat_factura" INTEGER,
    "cuf" TEXT,
    "codigo_motivo" INTEGER NOT NULL,
    "respuesta_siat" JSONB,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "siat_anulaciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "siat_compras" (
    "id" SERIAL NOT NULL,
    "id_compra" INTEGER,
    "respuesta_siat" JSONB,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "siat_compras_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "siat_reversiones" (
    "id" SERIAL NOT NULL,
    "cuf" TEXT,
    "respuesta_siat" JSONB,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "siat_reversiones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "siat_actividades" (
    "id" SERIAL NOT NULL,
    "codigo_caeb" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "tipo_actividad" TEXT NOT NULL,

    CONSTRAINT "siat_actividades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "siat_productos_servicios" (
    "id" SERIAL NOT NULL,
    "codigo_actividad" TEXT NOT NULL,
    "codigo_producto" INTEGER NOT NULL,
    "descripcion" TEXT NOT NULL,

    CONSTRAINT "siat_productos_servicios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "siat_cufd_renovaciones" (
    "id" SERIAL NOT NULL,
    "cufd" TEXT NOT NULL,
    "codigo_control" TEXT,
    "fecha_vigencia" TIMESTAMP(3),
    "codigo_sucursal" TEXT,
    "codigo_punto_venta" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "siat_cufd_renovaciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "siat_configuracion_eventos" (
    "id" SERIAL NOT NULL,
    "codigo_sucursal" TEXT NOT NULL,
    "sector" INTEGER NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "descripcion" TEXT,

    CONSTRAINT "siat_configuracion_eventos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sin_catalogos" (
    "id" SERIAL NOT NULL,
    "tipo" TEXT NOT NULL,
    "codigo" INTEGER NOT NULL,
    "descripcion" TEXT NOT NULL,

    CONSTRAINT "sin_catalogos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alertas_stock_bajo" (
    "id" SERIAL NOT NULL,
    "id_producto" INTEGER NOT NULL,
    "stock_actual" DECIMAL(12,2) NOT NULL,
    "stock_minimo" INTEGER NOT NULL,
    "leida" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alertas_stock_bajo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sugerencias_reorden" (
    "id" SERIAL NOT NULL,
    "id_producto" INTEGER NOT NULL,
    "cantidad_sugerida" INTEGER NOT NULL,
    "motivo" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sugerencias_reorden_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clasificacion_abc" (
    "id" SERIAL NOT NULL,
    "id_producto" INTEGER NOT NULL,
    "clasificacion" TEXT NOT NULL,
    "ventas_total" DECIMAL(12,2) NOT NULL,
    "porcentaje" DECIMAL(5,2) NOT NULL,
    "periodo" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clasificacion_abc_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pedidos" (
    "id" SERIAL NOT NULL,
    "nro_pedido" TEXT,
    "id_proveedor" INTEGER,
    "fecha_pedido" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fecha_entrega" TIMESTAMP(3),
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "observacion" TEXT,
    "id_usuario" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pedidos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalle_pedidos" (
    "id" SERIAL NOT NULL,
    "id_pedido" INTEGER NOT NULL,
    "id_producto" INTEGER NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "precio_unitario" DECIMAL(12,2) NOT NULL,
    "subtotal" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "detalle_pedidos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_username_key" ON "usuarios"("username");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_email_key" ON "usuarios"("email");

-- CreateIndex
CREATE UNIQUE INDEX "modulos_slug_key" ON "modulos"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "productos_codigo_key" ON "productos"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "producto_precios_sucursal_producto_id_sucursal_id_key" ON "producto_precios_sucursal"("producto_id", "sucursal_id");

-- CreateIndex
CREATE UNIQUE INDEX "homologacion_productos_producto_id_key" ON "homologacion_productos"("producto_id");

-- CreateIndex
CREATE UNIQUE INDEX "plan_cuentas_codigo_key" ON "plan_cuentas"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "configuraciones_clave_key" ON "configuraciones"("clave");

-- CreateIndex
CREATE UNIQUE INDEX "siat_facturas_id_factura_key" ON "siat_facturas"("id_factura");

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_id_rol_fkey" FOREIGN KEY ("id_rol") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permisos" ADD CONSTRAINT "permisos_id_modulo_fkey" FOREIGN KEY ("id_modulo") REFERENCES "modulos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rol_permiso" ADD CONSTRAINT "rol_permiso_id_rol_fkey" FOREIGN KEY ("id_rol") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rol_permiso" ADD CONSTRAINT "rol_permiso_id_permiso_fkey" FOREIGN KEY ("id_permiso") REFERENCES "permisos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sucursal_usuario" ADD CONSTRAINT "sucursal_usuario_sucursal_id_fkey" FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sucursal_usuario" ADD CONSTRAINT "sucursal_usuario_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subcategorias" ADD CONSTRAINT "subcategorias_id_categoria_fkey" FOREIGN KEY ("id_categoria") REFERENCES "categorias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_id_subcategoria_fkey" FOREIGN KEY ("id_subcategoria") REFERENCES "subcategorias"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_id_marca_fkey" FOREIGN KEY ("id_marca") REFERENCES "marcas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_id_unidad_medida_fkey" FOREIGN KEY ("id_unidad_medida") REFERENCES "unidades_medida"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "producto_precios_sucursal" ADD CONSTRAINT "producto_precios_sucursal_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homologacion_productos" ADD CONSTRAINT "homologacion_productos_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_id_producto_fkey" FOREIGN KEY ("id_producto") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock" ADD CONSTRAINT "stock_id_producto_fkey" FOREIGN KEY ("id_producto") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock" ADD CONSTRAINT "stock_sucursal_id_fkey" FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_lotes" ADD CONSTRAINT "stock_lotes_id_lote_fkey" FOREIGN KEY ("id_lote") REFERENCES "lotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_id_producto_fkey" FOREIGN KEY ("id_producto") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_id_lote_fkey" FOREIGN KEY ("id_lote") REFERENCES "lotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "producto_proveedor" ADD CONSTRAINT "producto_proveedor_id_proveedor_fkey" FOREIGN KEY ("id_proveedor") REFERENCES "proveedores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compras" ADD CONSTRAINT "compras_id_proveedor_fkey" FOREIGN KEY ("id_proveedor") REFERENCES "proveedores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compras" ADD CONSTRAINT "compras_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compras" ADD CONSTRAINT "compras_sucursal_id_fkey" FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_compras" ADD CONSTRAINT "detalle_compras_id_compra_fkey" FOREIGN KEY ("id_compra") REFERENCES "compras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_compras" ADD CONSTRAINT "detalle_compras_id_producto_fkey" FOREIGN KEY ("id_producto") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_compras" ADD CONSTRAINT "detalle_compras_id_lote_fkey" FOREIGN KEY ("id_lote") REFERENCES "lotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_id_cliente_fkey" FOREIGN KEY ("id_cliente") REFERENCES "clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_id_caja_sesion_fkey" FOREIGN KEY ("id_caja_sesion") REFERENCES "caja_sesiones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_sucursal_id_fkey" FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_factura" ADD CONSTRAINT "detalle_factura_id_factura_fkey" FOREIGN KEY ("id_factura") REFERENCES "facturas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_factura" ADD CONSTRAINT "detalle_factura_id_producto_fkey" FOREIGN KEY ("id_producto") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_factura" ADD CONSTRAINT "detalle_factura_id_lote_fkey" FOREIGN KEY ("id_lote") REFERENCES "lotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devoluciones_ventas" ADD CONSTRAINT "devoluciones_ventas_id_factura_fkey" FOREIGN KEY ("id_factura") REFERENCES "facturas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devoluciones_ventas" ADD CONSTRAINT "devoluciones_ventas_id_producto_fkey" FOREIGN KEY ("id_producto") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devoluciones_ventas" ADD CONSTRAINT "devoluciones_ventas_id_usuario_registra_fkey" FOREIGN KEY ("id_usuario_registra") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devoluciones_ventas" ADD CONSTRAINT "devoluciones_ventas_id_usuario_autoriza_fkey" FOREIGN KEY ("id_usuario_autoriza") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notas_credito_debito" ADD CONSTRAINT "notas_credito_debito_id_factura_fkey" FOREIGN KEY ("id_factura") REFERENCES "facturas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_notas_credito_debito" ADD CONSTRAINT "detalle_notas_credito_debito_id_nota_fkey" FOREIGN KEY ("id_nota") REFERENCES "notas_credito_debito"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_id_cliente_fkey" FOREIGN KEY ("id_cliente") REFERENCES "clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_cotizaciones" ADD CONSTRAINT "detalle_cotizaciones_id_cotizacion_fkey" FOREIGN KEY ("id_cotizacion") REFERENCES "cotizaciones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_cotizaciones" ADD CONSTRAINT "detalle_cotizaciones_id_producto_fkey" FOREIGN KEY ("id_producto") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traspasos" ADD CONSTRAINT "traspasos_sucursal_origen_id_fkey" FOREIGN KEY ("sucursal_origen_id") REFERENCES "sucursales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traspasos" ADD CONSTRAINT "traspasos_sucursal_destino_id_fkey" FOREIGN KEY ("sucursal_destino_id") REFERENCES "sucursales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_traspasos" ADD CONSTRAINT "detalle_traspasos_id_traspaso_fkey" FOREIGN KEY ("id_traspaso") REFERENCES "traspasos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_traspasos" ADD CONSTRAINT "detalle_traspasos_id_producto_fkey" FOREIGN KEY ("id_producto") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "caja_sesiones" ADD CONSTRAINT "caja_sesiones_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "caja_sesiones" ADD CONSTRAINT "caja_sesiones_sucursal_id_fkey" FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flujo_caja" ADD CONSTRAINT "flujo_caja_sucursal_id_fkey" FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_cuentas" ADD CONSTRAINT "plan_cuentas_id_padre_fkey" FOREIGN KEY ("id_padre") REFERENCES "plan_cuentas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_libro_diario" ADD CONSTRAINT "detalle_libro_diario_id_asiento_fkey" FOREIGN KEY ("id_asiento") REFERENCES "libro_diario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_libro_diario" ADD CONSTRAINT "detalle_libro_diario_id_cuenta_fkey" FOREIGN KEY ("id_cuenta") REFERENCES "plan_cuentas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "siat_facturas" ADD CONSTRAINT "siat_facturas_id_factura_fkey" FOREIGN KEY ("id_factura") REFERENCES "facturas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "siat_eventos" ADD CONSTRAINT "siat_eventos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_pedidos" ADD CONSTRAINT "detalle_pedidos_id_pedido_fkey" FOREIGN KEY ("id_pedido") REFERENCES "pedidos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
