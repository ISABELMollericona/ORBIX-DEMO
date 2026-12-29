import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { availableStock } from "@/app/api/inventario/lookups";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { packProducts } from "./packed-products";
import { ProductsTable } from "./products-table";
import type { Product } from "./product-row";

export const metadata: Metadata = { title: "Productos" };
export const dynamic = "force-dynamic";

type Subcategory = {
  id: number;
  nombre: string;
  estado: string;
  categoria: { id: number; nombre: string; estado: string };
};
type CatalogOption = { id: number; nombre: string; estado: string };
type SinCode = { codigo: number; descripcion: string };

export default async function ProductosPage({
  searchParams,
}: {
  searchParams: Promise<{ editarProducto?: string; filtro_sucursal?: string }>;
}) {
  const { editarProducto, filtro_sucursal: branchFilter } = await searchParams;
  const parsedEditProductId =
    editarProducto && /^\d+$/.test(editarProducto) ? Number(editarProducto) : undefined;
  const initialEditProductId =
    parsedEditProductId && Number.isSafeInteger(parsedEditProductId) && parsedEditProductId > 0
      ? parsedEditProductId
      : undefined;
  const databaseConfigured = Boolean(process.env.DATABASE_URL);
  let branchName: string | null = null;
  let viewBar: { current: string; value: string; options: Array<{ value: string; label: string }> } | null = null;
  let products: Product[] = [];
  let categories: CatalogOption[] = [];
  let subcategories: Subcategory[] = [];
  let brands: CatalogOption[] = [];
  let sinCodes: SinCode[] = [];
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
      // La lista grande no depende de lo demás: se pide desde ya.
      const productsQuery = Promise.all([
        loadProducts(),
        prisma.unidadMedida.findMany({ select: { id: true, nombre: true, abreviatura: true } }),
      ]);
      // Las existencias esperan solo a saber la sucursal, no a los catálogos.
      const branchAccessQuery = getBranchAccess(access.userId);
      const stockQuery = branchAccessQuery.then((found) => {
        if (!found) return new Map<number, number>();
        return availableStock({ in: stockBranchIds(found, branchFilter) });
      });
      const [branchAccess, availableCategories, availableSubcategories, availableBrands, availableSinCodes, createAccess, editAccess, deleteAccess] = await Promise.all([
        branchAccessQuery,
        prisma.categoria.findMany({
          orderBy: { nombre: "asc" },
          select: { id: true, nombre: true, estado: true },
        }),
        loadSubcategories(),
        prisma.marca.findMany({
          orderBy: { nombre: "asc" },
          select: { id: true, nombre: true, estado: true },
        }),
        prisma.siatProductoServicio.findMany({
          orderBy: { descripcion: "asc" },
          select: { codigoProducto: true, descripcion: true },
        }),
        requirePermission("productos", "CREAR"),
        requirePermission("productos", "EDITAR"),
        requirePermission("productos", "ELIMINAR"),
      ]);
      if (!branchAccess) redirect("/login");
      const selectedBranch = branchAccess.branches.find(({ id }) => id === branchAccess.selectedBranchId);
      branchName = selectedBranch?.nombre ?? null;

      // «Ver datos de»: cambia las existencias que se muestran, no la sucursal donde se registra.
      const label = (branch: (typeof branchAccess.branches)[number]) =>
        `${branch.nombre}${branch.tipo === "ALMACEN" ? " (almacén)" : ` (Suc ${branch.codigoSin ?? 0})`}`;
      const otherBranches = branchAccess.branches.filter(({ id }) => id !== selectedBranch?.id);
      const filterValue = branchViewFilter(branchAccess, branchFilter);
      if (selectedBranch && otherBranches.length) {
        viewBar = {
          current: label(selectedBranch),
          value: filterValue === null ? "" : String(filterValue),
          options: [
            ...(branchAccess.isAdmin ? [{ value: "0", label: "Todas (sumadas)" }] : []),
            ...otherBranches.map((branch) => ({ value: String(branch.id), label: label(branch) })),
          ],
        };
      }
      if (viewBar && branchAccess.consolidated) viewBar.current = "Todas (consolidado)";
      const sinNames = new Map(availableSinCodes.map((item) => [item.codigoProducto, item.descripcion.trim()]));
      const [[availableProducts, units], stock] = await Promise.all([
        productsQuery,
        stockQuery,
      ]);
      // Un mismo objeto por marca, subcategoría y unidad: así viaja una sola vez al navegador.
      const brandById = new Map(availableBrands.map((brand) => [brand.id, { nombre: brand.nombre }]));
      const subcategoryById = new Map(availableSubcategories.map((item) => [
        item.id,
        { nombre: item.nombre, idCategoria: item.categoria.id, categoria: { nombre: item.categoria.nombre } },
      ]));
      // Productos con categoría y sin subcategoría.
      const categoryOnly = new Map(availableCategories.map((item) => [
        item.id,
        { nombre: null, idCategoria: item.id, categoria: { nombre: item.nombre } },
      ]));
      const unitById = new Map(units.map(({ id, ...unit }) => [id, unit]));
      products = availableProducts.map(({ idUnidadMedida, idCategoria, ...product }) => ({
        ...product,
        marca: (product.idMarca && brandById.get(product.idMarca)) || null,
        subcategoria: (product.idSubcategoria && subcategoryById.get(product.idSubcategoria))
          || (idCategoria && categoryOnly.get(idCategoria)) || null,
        unidadMedida: (idUnidadMedida && unitById.get(idUnidadMedida)) || null,
        precioCompra: Number(product.precioCompra),
        precioVenta: Number(product.precioVenta),
        margenUtilidad: product.margenUtilidad === null ? null : Number(product.margenUtilidad),
        productoSin: product.codigoProductoSin === null ? null : sinNames.get(product.codigoProductoSin) ?? null,
        estado: product.estado === "1" ? "ACTIVO" : product.estado === "0" ? "INACTIVO" : product.estado,
        createdAt: product.createdAt.toISOString(),
        updatedAt: product.updatedAt.toISOString(),
        disponible: stock.get(product.id) ?? 0,
      }));
      categories = availableCategories;
      subcategories = availableSubcategories;
      brands = availableBrands;
      sinCodes = [...new Map(availableSinCodes.map((item) => [item.codigoProducto, { codigo: item.codigoProducto, descripcion: item.descripcion.trim() }])).values()];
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
            products={packProducts(products)}
            categories={categories}
            subcategories={subcategories}
            brands={brands}
            sinCodes={sinCodes}
            viewBar={viewBar}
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

type Access = NonNullable<Awaited<ReturnType<typeof getBranchAccess>>>;

// «Ver datos de»: 0 es todas las sucursales (solo administradores); null, la sucursal elegida.
function branchViewFilter(access: Access, branchFilter: string | undefined) {
  const requested = branchFilter && /^\d+$/.test(branchFilter) ? Number(branchFilter) : null;
  if (requested === 0 && access.isAdmin) return 0;
  return requested !== access.selectedBranchId && access.branches.some(({ id }) => id === requested) ? requested : null;
}

function stockBranchIds(access: Access, branchFilter: string | undefined) {
  const filter = branchViewFilter(access, branchFilter);
  if (filter === 0 || (filter === null && access.consolidated)) return access.branchIds;
  if (filter !== null) return [filter];
  return access.selectedBranchId === null ? [] : [access.selectedBranchId];
}

async function loadProducts() {
  const [rows, actividad] = await Promise.all([findProducts(), prisma.configuracion.findUnique({ where: { clave: "actividad_economica" } })]);
  return rows.map((row) => ({ ...row, codigoActividadSin: row.codigoActividadSin || actividad?.valor || null }));
}

function findProducts() {
  return prisma.producto.findMany({
    orderBy: { nombre: "asc" },
    select: {
      id: true,
      codigo: true,
      codigoBarras: true,
      nombre: true,
      nombreGenerico: true,
      presentacion: true,
      precioVenta: true,
      precioCompra: true,
      margenUtilidad: true,
      codigoProductoSin: true,
      codigoActividadSin: true,
      cantMinInventario: true,
      cantMaxInventario: true,
      idSubcategoria: true,
      idCategoria: true,
      idMarca: true,
      estado: true,
      createdAt: true,
      updatedAt: true,
      controlInventario: true,
      granel: true,
      perecedero: true,
      idUnidadMedida: true,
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
