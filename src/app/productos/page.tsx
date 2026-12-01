import type { Metadata } from "next";
import { redirect } from "next/navigation";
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
  registroSanitario: string | null;
  alertaCaducidadDias: number | null;
  ubicacion: string | null;
  precioCompra: number;
  precioVenta: number;
  idSubcategoria: number | null;
  idMarca: number | null;
  idUnidadMedida: number | null;
  estado: string;
  granel: boolean;
  perecedero: boolean;
  controlInventario: boolean;
  disponible: number;
  subcategoria: { nombre: string; categoria: { nombre: string } } | null;
  marca: { nombre: string } | null;
  unidadMedida: { nombre: string; abreviatura: string | null } | null;
};

export default async function ProductosPage() {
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
      const [membership, availableCategories, availableSubcategories, availableBrands, availableUnits, createAccess, editAccess, deleteAccess] = await Promise.all([
        prisma.sucursalUsuario.findFirst({
          where: { usuarioId: access.userId, sucursal: { estado: 1 } },
          orderBy: { sucursal: { nombre: "asc" } },
          select: { sucursal: { select: { id: true, nombre: true } } },
        }),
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
      branchName = membership?.sucursal.nombre ?? null;
      const availableProducts = await loadProducts(membership?.sucursal.id ?? null);
      products = availableProducts.map((product) => ({
        ...product,
        precioCompra: Number(product.precioCompra),
        precioVenta: Number(product.precioVenta),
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
          />
        </>
      )}
    </div>
  );
}

function loadProducts(branchId: number | null) {
  return prisma.producto.findMany({
    where: { estado: "ACTIVO" },
    orderBy: { nombre: "asc" },
    select: {
      id: true,
      codigo: true,
      codigoBarras: true,
      nombre: true,
      nombreGenerico: true,
      presentacion: true,
      registroSanitario: true,
      alertaCaducidadDias: true,
      ubicacion: true,
      precioVenta: true,
      precioCompra: true,
      idSubcategoria: true,
      idMarca: true,
      idUnidadMedida: true,
      estado: true,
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
