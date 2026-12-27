// Permiso «ver» que exige cada pantalla al abrirla, como ModuloController de CHAVIX.
// El inicio y las rutas que no figuran aquí solo requieren sesión.
// Gana el prefijo más específico, así que las rutas largas van antes que las cortas.
const pages: [prefix: string, modules: string[]][] = [
  ["/usuarios", ["usuariosyroles"]],
  ["/configuraciones", ["configuraciones"]],
  ["/sucursales", ["sucursales"]],
  ["/productos/catalogos", ["catalogo_marcas", "catalogo_categorias", "catalogo_subcategorias", "sistema_unidades_medida"]],
  ["/productos", ["catalogo_productos"]],
  ["/compras/pedidos", ["compras_pedidos"]],
  ["/compras/sugerencias-reorden", ["compras_pedidos"]],
  ["/compras/reportes", ["compras_informes_reportes"]],
  ["/compras/panel", ["compras_informes_reportes"]],
  ["/compras", ["compras_registrodecompra"]],
  ["/proveedores", ["compras_proveedores"]],
  ["/cotizaciones", ["ventas_cotizacion"]],
  ["/ventas/notas-credito-debito", ["ventas_notacredito_debito"]],
  ["/ventas/panel", ["reportes_ventas"]],
  ["/ventas", ["ventas_facturacion"]],
  ["/facturas", ["ventas_facturacion"]],
  ["/caja", ["ventas_cajayarqueo"]],
  ["/clientes", ["ventas_clientes"]],
  ["/devoluciones", ["ventas_devoluciones"]],
  ["/reportes/dashboard", ["reportes_cuentasporcobrar"]],
  ["/reportes", ["reportes_ventas"]],
  ["/inventario/ingresos", ["inventario_ingresos"]],
  ["/inventario/salidas", ["inventario_salidas"]],
  ["/inventario/reportes", ["reportes_inventario"]],
  ["/inventario/panel", ["reportes_inventario"]],
  ["/inventario", ["inventario_lotes"]],
  ["/traspasos", ["inventario_traspasos"]],
  ["/analisis/movimientos", ["inventario_movimientos", "inventario_ingresos", "inventario_salidas"]],
  ["/analisis/clasificacion-abc", ["reportes_inventario"]],
  ["/finanzas/contabilidad", ["contabilidad_plancuentas", "contabilidad_librodiario"]],
  ["/finanzas/libro-mayor", ["contabilidad_libromayor"]],
  ["/contabilidad/libro-mayor", ["contabilidad_libromayor"]],
  ["/contabilidad/plan-cuentas", ["contabilidad_plancuentas"]],
  ["/contabilidad/libro-diario", ["contabilidad_librodiario"]],
  ["/finanzas", ["finanzas"]],
  ["/siat", ["impuestos"]],
  ["/administracion/auditoria", ["usuariosyroles"]],
  ["/administracion/en-linea", ["usuariosyroles"]],
];

const catalogTabs: Record<string, string> = {
  marca: "catalogo_marcas",
  categoria: "catalogo_categorias",
  subcategoria: "catalogo_subcategorias",
  unidad: "sistema_unidades_medida",
};

export function pageModules(pathname: string, tab: string | null): string[] {
  if (pathname === "/productos/catalogos" && tab && Object.hasOwn(catalogTabs, tab)) return [catalogTabs[tab]];
  return pages.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.[1] ?? [];
}
