import catalogData from "./permission-catalog.json";

export type PermissionAction =
  | "VER"
  | "CREAR"
  | "EDITAR"
  | "ELIMINAR"
  | "AUTORIZAR"
  | "CERRAR"
  | "EMITIR"
  | "ANULAR";

type PermissionModule = {
  slug: string;
  name: string;
  area: string;
  description: string;
  actions: PermissionAction[];
  actionLabels?: Partial<Record<PermissionAction, string>>;
};

const catalog = catalogData as {
  actions: { slug: PermissionAction; name: string }[];
  modules: PermissionModule[];
};

export const permissionCatalog = catalog.modules;
export const permissionActions = catalog.actions;
export const permissionCatalogBySlug = new Map(
  permissionCatalog.map((module) => [module.slug, module]),
);

export function isPermissionActionAllowed(moduleSlug: string, action: string): boolean {
  return permissionCatalogBySlug.get(moduleSlug)?.actions.includes(action as PermissionAction) ?? false;
}
