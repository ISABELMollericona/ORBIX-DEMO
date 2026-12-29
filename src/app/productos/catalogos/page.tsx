import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { CatalogManager } from "./catalog-manager";
import { UnitsView } from "./units-view";

const catalogModules = {
  categoria: "catalogo_categorias",
  subcategoria: "catalogo_subcategorias",
  marca: "catalogo_marcas",
  unidad: "sistema_unidades_medida",
} as const;

export const dynamic = "force-dynamic";

const catalogTitles = {
  categoria: "Categoría",
  subcategoria: "Subcategoría",
  marca: "Marca",
  unidad: "Unidad de medida",
} as const;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}): Promise<Metadata> {
  const { tab } = await searchParams;
  const entity = isCatalogEntity(tab) ? tab : "categoria";
  return { title: `Catálogo — ${catalogTitles[entity]}` };
}

export default async function CatalogsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const initialEntity = isCatalogEntity(tab) ? tab : "categoria";
  const access = await requirePermission(catalogModules[initialEntity], "VER");
  if ("error" in access) {
    if (access.status === 401) redirect("/login");
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
        {access.error}
      </div>
    );
  }

  const [categories, subcategories, brands, units, createAccess, editAccess, deleteAccess] =
    await Promise.all([
      prisma.categoria.findMany({
        orderBy: { nombre: "asc" },
        select: { id: true, nombre: true, descripcion: true, mostrarEnTienda: true, estado: true },
      }),
      prisma.subcategoria.findMany({
        orderBy: [{ categoria: { nombre: "asc" } }, { nombre: "asc" }],
        select: {
          id: true,
          nombre: true,
          descripcion: true,
          mostrarEnTienda: true,
          estado: true,
          idCategoria: true,
          categoria: { select: { id: true, nombre: true } },
        },
      }),
      prisma.marca.findMany({
        orderBy: { nombre: "asc" },
        select: { id: true, nombre: true, descripcion: true, mostrarEnTienda: true, estado: true },
      }),
      prisma.unidadMedida.findMany({
        orderBy: { nombre: "asc" },
        select: { id: true, nombre: true, abreviatura: true, codigoSiat: true, estado: true },
      }),
      requirePermission(catalogModules[initialEntity], "CREAR"),
      requirePermission(catalogModules[initialEntity], "EDITAR"),
      requirePermission(catalogModules[initialEntity], initialEntity === "marca" || initialEntity === "categoria" ? "ELIMINAR" : "ESTADO"),
    ]);

  if (initialEntity === "unidad") {
    return (
      <div className="products-screen flex min-h-0 flex-1 flex-col overflow-hidden">
        <UnitsView
          units={units
            .map((unit) => ({ ...unit, estado: normalizeCatalogStatus(unit.estado) }))
            .sort((left, right) => (left.codigoSiat ?? 0) - (right.codigoSiat ?? 0))}
        />
      </div>
    );
  }

  return (
    <div className="products-screen flex min-h-0 flex-1 flex-col overflow-hidden">
      <CatalogManager
        key={initialEntity}
        initialEntity={initialEntity}
        categories={categories.map((category) => ({
          ...category,
          estado: normalizeCatalogStatus(category.estado),
        }))}
        subcategories={subcategories.map((subcategory) => ({
          ...subcategory,
          estado: normalizeCatalogStatus(subcategory.estado),
        }))}
        brands={brands.map((brand) => ({
          ...brand,
          estado: normalizeCatalogStatus(brand.estado),
        }))}
        canCreate={!("error" in createAccess)}
        canEdit={!("error" in editAccess)}
        canDeactivate={!("error" in deleteAccess)}
      />
    </div>
  );
}

function normalizeCatalogStatus(status: string): string {
  if (status === "1") return "ACTIVO";
  if (status === "0") return "INACTIVO";
  return status;
}

function isCatalogEntity(value: string | undefined): value is keyof typeof catalogTitles {
  return value === "marca" || value === "subcategoria" || value === "unidad" || value === "categoria";
}
