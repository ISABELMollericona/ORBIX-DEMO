import catalogData from "./permission-catalog.json";

export type PermissionActionDefinition = {
  label: string;
  nav?: boolean;
  sensitive?: boolean;
  description?: string;
};

type PermissionModule = {
  slug: string;
  name: string;
  description: string;
  actions: Record<string, PermissionActionDefinition>;
};

type PermissionCategory = {
  key: string;
  name: string;
  icon: string;
  description: string;
  modules: string[];
};

const catalog = catalogData as unknown as {
  categories: PermissionCategory[];
  modules: PermissionModule[];
};

export const permissionCategories = catalog.categories;
export const permissionCatalog = catalog.modules;
export const permissionCatalogBySlug = new Map(
  permissionCatalog.map((module) => [module.slug, module]),
);
export const permissionTotal = permissionCatalog.reduce(
  (total, module) => total + Object.keys(module.actions).length,
  0,
);

export type PermissionPair = readonly [slug: string, action: string];

const catalogViews: PermissionPair[] = [
  ["catalogo_productos", "VER"],
  ["catalogo_marcas", "VER"],
  ["catalogo_categorias", "VER"],
  ["catalogo_subcategorias", "VER"],
  ["sistema_unidades_medida", "VER"],
];
const inventoryViews: PermissionPair[] = [
  ["inventario_ingresos", "VER"],
  ["inventario_salidas", "VER"],
  ["inventario_movimientos", "VER"],
  ["inventario_lotes", "VER"],
  ["reportes_inventario", "VER"],
];

// Claves que usan las pantallas y rutas existentes -> permisos del catálogo (igual al de CHAVIX).
const aliases: Record<string, PermissionPair[]> = {
  "usuarios:VER": [["usuariosyroles", "VER"]],
  "productos:VER": catalogViews,
  "productos:CREAR": [["catalogo_productos", "CREAR"]],
  "productos:EDITAR": [["catalogo_productos", "EDITAR"]],
  "productos:ELIMINAR": [["catalogo_productos", "ESTADO"]],
  "clientes:VER": [["ventas_clientes", "VER"]],
  "clientes:CREAR": [["ventas_clientes", "CREAR"]],
  "clientes:EDITAR": [["ventas_clientes", "EDITAR"]],
  "clientes:ELIMINAR": [["ventas_clientes", "ESTADO"]],
  "proveedores:VER": [["compras_proveedores", "VER"]],
  "proveedores:CREAR": [["compras_proveedores", "CREAR"]],
  "proveedores:EDITAR": [["compras_proveedores", "EDITAR"]],
  "proveedores:ELIMINAR": [["compras_proveedores", "ESTADO"]],
  "ventas:VER": [["ventas_facturacion", "VER"]],
  "ventas:CREAR": [["ventas_facturacion", "CREAR"]],
  "facturas:VER": [["ventas_facturacion", "VER"]],
  "ventas_historial:VER": [["ventas_facturacion", "VER"]],
  "cotizaciones:VER": [["ventas_cotizacion", "VER"]],
  "cotizaciones:CREAR": [["ventas_cotizacion", "CREAR"]],
  "cotizaciones:EDITAR": [["ventas_cotizacion", "CREAR"]],
  "devoluciones:VER": [["ventas_devoluciones", "VER"]],
  "devoluciones:CREAR": [["ventas_devoluciones", "CREAR"]],
  "devoluciones:AUTORIZAR": [["ventas_devoluciones", "AUTORIZAR"]],
  "compras:VER": [["compras_registrodecompra", "VER"]],
  "compras:CREAR": [["compras_registrodecompra", "CREAR"]],
  "compras:EDITAR": [["compras_registrodecompra", "EDITAR"]],
  "compras:ELIMINAR": [["compras_registrodecompra", "EDITAR"]],
  "inventario:VER": inventoryViews,
  "inventario:CREAR": [["inventario_lotes", "AJUSTAR"]],
  "traspasos:VER": [["inventario_traspasos", "VER"]],
  "traspasos:CREAR": [["inventario_traspasos", "CREAR"]],
  "traspasos:AUTORIZAR": [["inventario_traspasos", "EDITAR"]],
  "traspasos:ANULAR": [["inventario_traspasos", "EDITAR"]],
  "caja:VER": [["ventas_cajayarqueo", "VER"]],
  "caja:CREAR": [["ventas_cajayarqueo", "CREAR"]],
  "caja:CERRAR": [["ventas_cajayarqueo", "EDITAR"]],
  "finanzas:CERRAR": [["finanzas", "EDITAR"]],
  "reportes:VER": [["reportes_ventas", "VER"], ["reportes_cuentasporcobrar", "VER"]],
  "siat:VER": [["impuestos", "VER"]],
  "siat:EDITAR": [["impuestos", "EDITAR"]],
};

export function isCatalogPermission(moduleSlug: string, action: string): boolean {
  return Boolean(permissionCatalogBySlug.get(moduleSlug)?.actions[action]);
}

export function resolvePermission(moduleSlug: string, action: string): PermissionPair[] {
  const alias = aliases[`${moduleSlug}:${action}`];
  if (alias) return alias;
  return isCatalogPermission(moduleSlug, action) ? [[moduleSlug, action]] : [];
}
