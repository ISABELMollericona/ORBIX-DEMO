import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { ProductsTable } from "./products-table";

export const metadata: Metadata = { title: "Productos" };
export const dynamic = "force-dynamic";

type Subcategory = {
  id: number;
  nombre: string;
  estado: string;
  categoria: { id: number; nombre: string; estado: string };
};
type CategoryOption = { id: number; nombre: string; estado: string };
type ProductCatalogOption = { id: number; nombre: string; estado: string };
type UnitCatalogOption = ProductCatalogOption & { abreviatura: string | null };
type ProductRowData = {
  id: number;
  codigo: string | null;
  codigoBarras: string | null;
  nombre: string;
  nombreGenerico: string | null;
  presentacion: string | null;
  alertaCaducidadDias: number | null;
  ubicacion: string | null;
  precioCompra: number;
  precioVenta: number;
  margenUtilidad: number | null;
  codigoProductoSin: number | null;
  codigoActividadSin: string | null;
  cantMinInventario: number | null;
  cantMaxInventario: number | null;
  cantMinPedido: number | null;
  idSubcategoria: number | null;
  idMarca: number | null;
  idUnidadMedida: number | null;
  estado: string;
  createdAt: string;
  updatedAt: string;
  granel: boolean;
  perecedero: boolean;
  controlInventario: boolean;
  disponible: number;
  subcategoria: { nombre: string; categoria: { nombre: string } } | null;
  marca: { nombre: string } | null;
  unidadMedida: { nombre: string; abreviatura: string | null } | null;
};

export default async function ProductosPage({
  searchParams,
}: {
  searchParams: Promise<{ editarProducto?: string }>;
}) {
  const { editarProducto } = await searchParams;
  const parsedEditProductId =
    editarProducto && /^\d+$/.test(editarProducto) ? Number(editarProducto) : undefined;
  const initialEditProductId =
    parsedEditProductId && Number.isSafeInteger(parsedEditProductId) && parsedEditProductId > 0
      ? parsedEditProductId
      : undefined;
  const databaseConfigured = Boolean(process.env.DATABASE_URL);
  let branchName: string | null = null;
  let products: ProductRowData[] = [];
  let categories: CategoryOption[] = [];
  let subcategories: Subcategory[] = [];
  let brands: ProductCatalogOption[] = [];
  let units: UnitCatalogOption[] = [];
  let canCreate = false;
  let canEdit = false;
  let canDeactivate = false;
  let permissionError: string | null = null;

  if (databaseConfigured) {
    const access = await requirePermission("productos", "VER");
    if ("error" in access) {
      if (access.status === 401) redirect("/login");
      permissionError = access.error ?? "No tienes permiso para consultar el catálogo.";
    } else {
      const [branchAccess, availableCategories, availableSubcategories, availableBrands, availableUnits, createAccess, editAccess, deleteAccess] = await Promise.all([
        getBranchAccess(access.userId),
        prisma.categoria.findMany({
          orderBy: { nombre: "asc" },
          select: { id: true, nombre: true, estado: true },
        }),
        loadSubcategories(),
        prisma.marca.findMany({
          orderBy: { nombre: "asc" },
          select: { id: true, nombre: true, estado: true },
        }),
        prisma.unidadMedida.findMany({
          orderBy: { nombre: "asc" },
          select: { id: true, nombre: true, abreviatura: true, estado: true },
        }),
        requirePermission("productos", "CREAR"),
        requirePermission("productos", "EDITAR"),
        requirePermission("productos", "ELIMINAR"),
      ]);
      if (!branchAccess) redirect("/login");
      const selectedBranch = branchAccess.branches.find(({ id }) => id === branchAccess.selectedBranchId);
      branchName = selectedBranch?.nombre ?? null;
      const availableProducts = await loadProducts(selectedBranch?.id ?? null);
      products = availableProducts.map((product) => ({
        ...product,
        precioCompra: Number(product.precioCompra),
        precioVenta: Number(product.precioVenta),
        margenUtilidad: product.margenUtilidad === null ? null : Number(product.margenUtilidad),
        estado: product.estado === "1" ? "ACTIVO" : product.estado,
        createdAt: product.createdAt.toISOString(),
        updatedAt: product.updatedAt.toISOString(),
        disponible:
          "stock" in product
            ? product.stock.reduce((total, stock) => total + Number(stock.cantidadDisponible), 0)
            : 0,
      }));
      categories = availableCategories;
      subcategories = availableSubcategories;
      brands = availableBrands;
      units = availableUnits;
      canCreate = !("error" in createAccess);
      canEdit = !("error" in editAccess);
      canDeactivate = !("error" in deleteAccess);
    }
  }

  return (
    <div className="products-screen flex min-h-0 flex-1 flex-col overflow-hidden bg-[#f5f7f8]">
      {permissionError ? (
        <div role="alert" className="m-4 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {permissionError}
        </div>
      ) : !databaseConfigured ? (
        <div className="m-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <p className="font-semibold text-amber-950">Catálogo listo para conectar</p>
          <p className="mt-1 text-sm leading-6 text-amber-900">
            Configura las URLs de PostgreSQL en <code>.env</code> y ejecuta{" "}
            <code>npm run db:deploy</code> para preparar las tablas de Neon.
          </p>
        </div>
      ) : (
        <>
          {!branchName && (
            <p role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
              No tienes una sucursal asignada; el catálogo se muestra sin existencias por sucursal.
            </p>
          )}
          <ProductsTable
            products={products}
            categories={categories}
            subcategories={subcategories}
            brands={brands}
            units={units}
            canCreate={canCreate}
            canEdit={canEdit}
            canDeactivate={canDeactivate}
            initialEditProductId={initialEditProductId}
          />
        </>
      )}
    </div>
  );
}

function loadProducts(branchId: number | null) {
  return prisma.producto.findMany({
    orderBy: { nombre: "asc" },
    select: {
      id: true,
      codigo: true,
      codigoBarras: true,
      nombre: true,
      nombreGenerico: true,
      presentacion: true,
      alertaCaducidadDias: true,
      ubicacion: true,
      precioVenta: true,
      precioCompra: true,
      margenUtilidad: true,
      codigoProductoSin: true,
      codigoActividadSin: true,
      cantMinInventario: true,
      cantMaxInventario: true,
      cantMinPedido: true,
      idSubcategoria: true,
      idMarca: true,
      idUnidadMedida: true,
      estado: true,
      createdAt: true,
      updatedAt: true,
      controlInventario: true,
      granel: true,
      perecedero: true,
      stock: branchId === null
        ? false
        : {
            where: { sucursalId: branchId },
            select: { cantidadDisponible: true },
          },
      subcategoria: {
        select: { nombre: true, categoria: { select: { nombre: true } } },
      },
      marca: { select: { nombre: true } },
      unidadMedida: { select: { nombre: true, abreviatura: true } },
    },
  });
}

function loadSubcategories() {
  return prisma.subcategoria.findMany({
    orderBy: [{ categoria: { nombre: "asc" } }, { nombre: "asc" }],
    select: {
      id: true,
      nombre: true,
      estado: true,
      categoria: { select: { id: true, nombre: true, estado: true } },
    },
  });
}
