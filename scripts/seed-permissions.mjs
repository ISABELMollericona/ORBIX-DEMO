import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const modules = [
  ["dashboard", "Resumen"],
  ["inicio", "Inicio"],
  ["configuraciones", "Configuraciones"],
  ["catalogo_productos", "Productos"],
  ["catalogo_marcas", "Marcas"],
  ["catalogo_categorias", "Categorías"],
  ["catalogo_subcategorias", "Subcategorías"],
  ["unidades_medida", "Unidades de medida"],
  ["laboratorios", "Laboratorios"],
  ["formas_farmaceuticas", "Formas farmacéuticas"],
  ["ventas", "Ventas"],
  ["ventas_cotizacion", "Cotizaciones"],
  ["ventas_facturacion", "Facturación"],
  ["ventas_historial", "Historial de ventas"],
  ["ventas_cajayarqueo", "Caja y arqueo"],
  ["ventas_notacredito_debito", "Notas crédito/débito"],
  ["ventas_clientes", "Clientes de ventas"],
  ["caja", "Caja"],
  ["facturas", "Facturas"],
  ["cotizaciones", "Cotizaciones"],
  ["devoluciones", "Devoluciones"],
  ["productos", "Productos"],
  ["inventario", "Inventario"],
  ["compras", "Compras"],
  ["proveedores", "Proveedores"],
  ["traspasos", "Traspasos"],
  ["compras_pedidos", "Pedidos de compra"],
  ["compras_registrodecompra", "Registro de compra"],
  ["compras_proveedores", "Proveedores"],
  ["compras_informes_reportes", "Informes de compras"],
  ["compras_sugerencias_reorden", "Sugerencias de reorden"],
  ["inventario_ingresos", "Ingresos de inventario"],
  ["inventario_salidas", "Salidas de inventario"],
  ["inventario_alertas", "Alertas de stock"],
  ["inventario_lotes", "Control de lotes"],
  ["inventario_informesreportes", "Informes de inventario"],
  ["inventario_traspasos", "Traspasos"],
  ["inventario_movimientos", "Movimientos de inventario"],
  ["ventas_cotizacion", "Cotizaciones"],
  ["ventas_facturacion", "Facturación"],
  ["ventas_historial", "Historial de ventas"],
  ["ventas_cajayarqueo", "Caja y arqueo"],
  ["ventas_notacredito_debito", "Notas crédito/débito"],
  ["ventas_clientes", "Clientes de ventas"],
  ["reportes_ventas", "Reportes de ventas"],
  ["reportes_inventario", "Reportes de inventario"],
  ["reportes_cuentasporcobrar", "Reportes avanzados"],
  ["contabilidad_plancuentas", "Plan de cuentas"],
  ["contabilidad_librodiario", "Libro diario"],
  ["contabilidad_libromayor", "Libro mayor"],
  ["finanzas_cobros_ingresos", "Cobros e ingresos"],
  ["finanzas_pagos_compras", "Pagos y compras"],
  ["finanzas_flujo_caja", "Flujo de caja"],
  ["finanzas_caja_chica", "Caja chica"],
  ["finanzas_conciliacion_bancaria", "Conciliación bancaria"],
  ["impuestos", "Impuestos"],
  ["siat_masiva", "Emisión masiva SIAT"],
  ["siat_numeracion", "Numeración SIAT"],
  ["siat_inspector", "Monitor SIAT"],
  ["siat_homologacion", "Homologación SIAT"],
  ["administracion_auditoria", "Auditoría"],
  ["seguridad_auditoria", "Seguridad"],
  ["clientes", "Clientes"],
  ["finanzas", "Finanzas"],
  ["reportes", "Reportes"],
  ["sucursales", "Sucursales"],
  ["usuarios", "Usuarios y roles"],
  ["siat", "Facturación SIAT"],
];
const actions = ["VER", "CREAR", "EDITAR", "ELIMINAR", "AUTORIZAR", "CERRAR", "EMITIR", "ANULAR"];

async function main() {
  for (let index = 0; index < modules.length; index += 1) {
    const [slug, name] = modules[index];
    const modulo = await prisma.modulo.upsert({
      where: { slug },
      update: { nombre: name, orden: index + 1, estado: 1 },
      create: { slug, nombre: name, orden: index + 1, estado: 1 },
      select: { id: true },
    });

    for (const action of actions) {
      const existing = await prisma.permiso.findFirst({
        where: { idModulo: modulo.id, accion: action },
        select: { id: true },
      });
      if (!existing) {
        await prisma.permiso.create({
          data: { idModulo: modulo.id, accion: action, estado: 1 },
        });
      }
    }
  }

  console.log("ORBIX module and permission catalog is ready.");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : "Permission seeding failed.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
