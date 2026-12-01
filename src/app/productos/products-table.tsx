"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Columns3, Pencil, Search, ToggleLeft } from "lucide-react";
import { ProductCreator } from "./product-creator";
import { ProductRow, type ProductColumnKey } from "./product-row";

type Subcategory = {
  id: number;
  nombre: string;
  estado: string;
  categoria: { id: number; nombre: string; estado: string };
};
type CatalogOption = { id: number; nombre: string; estado: string; abreviatura?: string | null };
type CategoryOption = { id: number; nombre: string; estado: string };
type Product = {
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

const columnOptions: Array<{ key: ProductColumnKey; label: string }> = [
  { key: "nombre", label: "Producto" },
  { key: "nombreGenerico", label: "Nombre genérico" },
  { key: "presentacion", label: "Presentación" },
  { key: "registroSanitario", label: "Registro sanitario" },
  { key: "alertaCaducidadDias", label: "Alerta de caducidad (días)" },
  { key: "ubicacion", label: "Ubicación" },
  { key: "categoria", label: "Categoría" },
  { key: "codigo", label: "Código" },
  { key: "codigoBarras", label: "Código de barras" },
  { key: "disponible", label: "Disponible" },
  { key: "precioVenta", label: "Precio" },
];

const columnStorageKey = "orbix_product_columns_v1";
const allColumnKeys = columnOptions.map((column) => column.key);

function isProductColumnKey(value: unknown): value is ProductColumnKey {
  return columnOptions.some((column) => column.key === value);
}

function getColumnValue(product: Product, column: ProductColumnKey): string | number | null {
  switch (column) {
    case "nombre":
      return product.nombre;
    case "nombreGenerico":
      return product.nombreGenerico;
    case "presentacion":
      return product.presentacion;
    case "registroSanitario":
      return product.registroSanitario;
    case "alertaCaducidadDias":
      return product.alertaCaducidadDias;
    case "ubicacion":
      return product.ubicacion;
    case "categoria":
      return product.subcategoria
        ? `${product.subcategoria.categoria.nombre} / ${product.subcategoria.nombre}`
        : "";
    case "codigo":
      return product.codigo;
    case "codigoBarras":
      return product.codigoBarras;
    case "disponible":
      return product.controlInventario ? product.disponible : null;
    case "precioVenta":
      return product.precioVenta;
  }
}

export function ProductsTable({
  products,
  categories,
  subcategories,
  brands,
  units,
  canCreate,
  canEdit,
  canDeactivate,
}: {
  products: Product[];
  categories: CategoryOption[];
  subcategories: Subcategory[];
  brands: CatalogOption[];
  units: CatalogOption[];
  canCreate: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [secondQuery, setSecondQuery] = useState("");
  const [searchColumn, setSearchColumn] = useState<"all" | ProductColumnKey>("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [subcategoryFilter, setSubcategoryFilter] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [unitFilter, setUnitFilter] = useState("");
  const [granelOnly, setGranelOnly] = useState(false);
  const [perecederoOnly, setPerecederoOnly] = useState(false);
  const [inventoryOnly, setInventoryOnly] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<ProductColumnKey[]>(allColumnKeys);
  const [draftColumns, setDraftColumns] = useState<ProductColumnKey[]>(allColumnKeys);
  const [storageError, setStorageError] = useState("");
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [deactivating, setDeactivating] = useState(false);
  const [actionError, setActionError] = useState("");
  const [sort, setSort] = useState<{
    column: ProductColumnKey;
    direction: "asc" | "desc";
  } | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(columnStorageKey);
      if (saved === null) return;
      const parsed: unknown = JSON.parse(saved);
      if (!Array.isArray(parsed)) throw new Error("Formato de columnas inválido.");
      const savedColumns = parsed.filter(isProductColumnKey);
      if (parsed.length > 0) {
        // Restore browser-only preferences after server rendering.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setVisibleColumns(savedColumns);
        setDraftColumns(savedColumns);
      }
    } catch {
      setStorageError("No se pudieron cargar las columnas guardadas en este navegador.");
    }
  }, []);

  const effectiveColumns = visibleColumns.length ? visibleColumns : [columnOptions[0].key];

  const filteredProducts = useMemo(() => {
    const firstQuery = query.trim().toLocaleLowerCase("es");
    const normalizedSecondQuery = secondQuery.trim().toLocaleLowerCase("es");
    const filtered = products.filter((product) => {
      if (
        categoryFilter &&
        product.subcategoria?.categoria.nombre !== categoryFilter
      ) {
        return false;
      }
      if (subcategoryFilter && String(product.idSubcategoria ?? "") !== subcategoryFilter) {
        return false;
      }
      if (brandFilter && String(product.idMarca ?? "") !== brandFilter) {
        return false;
      }
      if (unitFilter && String(product.idUnidadMedida ?? "") !== unitFilter) {
        return false;
      }
      if (granelOnly && !product.granel) return false;
      if (perecederoOnly && !product.perecedero) return false;
      if (inventoryOnly && !product.controlInventario) return false;

      const matchesQuery = (value: string) => {
        if (!value) return true;
        const values =
          searchColumn === "all"
            ? columnOptions.map((column) => getColumnValue(product, column.key))
            : [getColumnValue(product, searchColumn)];
        return values.some((candidate) =>
          String(candidate ?? "").toLocaleLowerCase("es").includes(value),
        );
      };

      return matchesQuery(firstQuery) && matchesQuery(normalizedSecondQuery);
    });

    if (!sort) return filtered;
    return filtered.sort((left, right) => {
      const leftValue = getColumnValue(left, sort.column);
      const rightValue = getColumnValue(right, sort.column);
      const comparison =
        typeof leftValue === "number" && typeof rightValue === "number"
          ? leftValue - rightValue
          : String(leftValue ?? "").localeCompare(String(rightValue ?? ""), "es", {
              numeric: true,
              sensitivity: "base",
            });
      return sort.direction === "asc" ? comparison : -comparison;
    });
  }, [
    products,
    query,
    secondQuery,
    searchColumn,
    categoryFilter,
    subcategoryFilter,
    brandFilter,
    unitFilter,
    granelOnly,
    perecederoOnly,
    inventoryOnly,
    sort,
  ]);

  const selectedProduct =
    filteredProducts.find((product) => product.id === selectedProductId) ?? null;
  function applyColumns() {
    setVisibleColumns(draftColumns);
    setStorageError("");
    try {
      localStorage.setItem(columnStorageKey, JSON.stringify(draftColumns));
    } catch {
      setStorageError("No se pudieron guardar las columnas en este navegador.");
    }
  }

  function toggleSort(column: ProductColumnKey) {
    setSort((current) =>
      current?.column === column
        ? { column, direction: current.direction === "asc" ? "desc" : "asc" }
        : { column, direction: "asc" },
    );
  }

  async function deactivateSelectedProduct() {
    if (!selectedProduct || !canDeactivate) return;
    if (!window.confirm(`¿Desactivar ${selectedProduct.nombre}? No aparecerá en nuevas ventas.`)) return;

    setActionError("");
    setDeactivating(true);
    try {
      const response = await fetch(`/api/productos?productId=${selectedProduct.id}`, {
        method: "DELETE",
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo desactivar el producto.");
      setSelectedProductId(null);
      router.refresh();
    } catch (deactivateError) {
      setActionError(
        deactivateError instanceof Error
          ? deactivateError.message
          : "No se pudo desactivar el producto.",
      );
    } finally {
      setDeactivating(false);
    }
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
      <div className="shrink-0 space-y-2 border-b border-slate-200 bg-white px-3.5 py-2.5">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <Filter label="Marca">
            <select value={brandFilter} onChange={(event) => setBrandFilter(event.target.value)}>
              <option value="">Todos</option>
              {brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.nombre}</option>)}
            </select>
          </Filter>
          <Filter label="Categoría">
            <select
              value={categoryFilter}
              onChange={(event) => {
                setCategoryFilter(event.target.value);
                setSubcategoryFilter("");
              }}
            >
              <option value="">Todas</option>
              {categories
                .filter((category) => category.estado === "ACTIVO")
                .map((category) => <option key={category.id} value={category.nombre}>{category.nombre}</option>)}
            </select>
          </Filter>
          <Filter label="Sub categoría">
            <select
              value={subcategoryFilter}
              onChange={(event) => setSubcategoryFilter(event.target.value)}
            >
              <option value="">Todas</option>
              {subcategories
                .filter((subcategory) => !categoryFilter || subcategory.categoria.nombre === categoryFilter)
                .map((subcategory) => (
                  <option key={subcategory.id} value={subcategory.id}>{subcategory.nombre}</option>
                ))}
            </select>
          </Filter>
          <Filter label="Unidad de medida">
            <select value={unitFilter} onChange={(event) => setUnitFilter(event.target.value)}>
              <option value="">Todas</option>
              {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.nombre}</option>)}
            </select>
          </Filter>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Mostrar productos:
          </span>
          <CheckboxFilter label="A granel" checked={granelOnly} onChange={setGranelOnly} />
          <CheckboxFilter label="Perecederos" checked={perecederoOnly} onChange={setPerecederoOnly} />
          <CheckboxFilter label="Control de inventario" checked={inventoryOnly} onChange={setInventoryOnly} />
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
          <span className="text-[11px] font-semibold text-slate-500">
            Selecciona la columna que deseas buscar
          </span>
          <select
            aria-label="Columna para buscar"
            value={searchColumn}
            onChange={(event) => {
              const value = event.target.value;
              setSearchColumn(value === "all" ? "all" : isProductColumnKey(value) ? value : "all");
            }}
            className="h-8 max-w-[190px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-[var(--orbix-brand)] focus:outline-none"
          >
            <option value="all">— Todas —</option>
            {columnOptions.map((column) => <option key={column.key} value={column.key}>{column.label}</option>)}
          </select>
          <div className="flex h-8 min-w-[180px] flex-1 items-center gap-2 rounded-lg border border-slate-200 px-2.5 focus-within:border-[var(--orbix-brand)]">
            <Search size={14} className="shrink-0 text-slate-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar..."
              aria-label="Buscar productos"
              className="min-w-0 flex-1 text-xs text-slate-700 outline-none placeholder:text-slate-400"
            />
          </div>
          <input
            value={secondQuery}
            onChange={(event) => setSecondQuery(event.target.value)}
            placeholder="Buscar otro..."
            aria-label="Buscar otro término"
            className="h-8 min-w-[140px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-700 outline-none placeholder:text-slate-400 focus:border-[var(--orbix-brand)]"
          />
          <details className="relative">
            <summary className="flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <Columns3 size={14} /> Columnas
            </summary>
            <div className="absolute right-0 z-30 mt-1 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
              <p className="mb-2 border-b border-slate-100 pb-2 text-xs font-bold text-slate-700">Seleccionar columnas</p>
              <div className="max-h-64 space-y-1 overflow-y-auto">
                {columnOptions.map((column) => (
                  <label key={column.key} className="flex items-center gap-2 rounded px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={draftColumns.includes(column.key)}
                      onChange={(event) =>
                        setDraftColumns((current) =>
                          event.target.checked
                            ? [...current, column.key]
                            : current.filter((key) => key !== column.key),
                        )
                      }
                      className="size-4 accent-[var(--orbix-brand)]"
                    />
                    {column.label}
                  </label>
                ))}
              </div>
              <div className="mt-2 flex justify-between gap-2 border-t border-slate-100 pt-2">
                <div className="flex gap-2">
                  <button type="button" onClick={() => setDraftColumns(allColumnKeys)} className="text-[11px] font-semibold text-slate-600 hover:text-slate-900">Todas</button>
                  <button type="button" onClick={() => setDraftColumns([])} className="text-[11px] font-semibold text-slate-600 hover:text-slate-900">Ninguna</button>
                </div>
                <button type="button" onClick={applyColumns} className="rounded-md bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800">Aplicar</button>
              </div>
            </div>
          </details>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setSecondQuery("");
              setSearchColumn("all");
              setBrandFilter("");
              setCategoryFilter("");
              setSubcategoryFilter("");
              setUnitFilter("");
              setGranelOnly(false);
              setPerecederoOnly(false);
              setInventoryOnly(false);
            }}
            className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Limpiar
          </button>
          <span className="ml-auto whitespace-nowrap text-[11px] text-slate-500">
            {filteredProducts.length} de {products.length} productos
          </span>
        </div>
        {storageError && <p role="alert" className="text-xs text-rose-700">{storageError}</p>}
      </div>

      <div className="min-h-0 flex-1 overflow-auto bg-white p-3">
        <table className="w-full min-w-[900px] border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 uppercase tracking-wide text-white">
            <tr>
              <th aria-label="Seleccionar producto" className="w-8 px-2 py-2.5" />
              {effectiveColumns.map((key) => {
                const column = columnOptions.find((option) => option.key === key);
                if (!column) return null;
                return (
                  <th key={key} className="px-3 py-2.5 font-bold">
                    <button type="button" onClick={() => toggleSort(key)} className="inline-flex items-center gap-1 text-left hover:text-white/80">
                      {column.label}
                      {sort?.column === key ? (sort.direction === "asc" ? "↑" : "↓") : null}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filteredProducts.map((product) => (
              <ProductRow
                key={product.id}
                product={product}
                subcategories={subcategories}
                brands={brands}
                units={units}
                visibleColumns={effectiveColumns}
                canEdit={canEdit}
                selected={selectedProductId === product.id}
                editing={editingProductId === product.id}
                onSelect={() => setSelectedProductId(product.id)}
                onCancelEdit={() => setEditingProductId(null)}
              />
            ))}
            {!filteredProducts.length && (
              <tr>
                <td colSpan={effectiveColumns.length + 1} className="px-4 py-10 text-center text-sm text-slate-500">
                  {products.length ? "No hay productos que coincidan con los filtros o la búsqueda." : "No hay productos registrados en esta sucursal."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="z-20 flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-3.5 py-2.5">
        {canCreate && (
          <ProductCreator
            categories={categories}
            subcategories={subcategories.filter(
              (subcategory) =>
                subcategory.estado === "ACTIVO" && subcategory.categoria.estado === "ACTIVO",
            )}
            brands={brands.filter((brand) => brand.estado === "ACTIVO")}
            units={units.filter((unit) => unit.estado === "ACTIVO")}
          />
        )}
        {canEdit && (
          <button
            type="button"
            disabled={!selectedProduct}
            onClick={() => {
              if (selectedProduct) setEditingProductId(selectedProduct.id);
            }}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Pencil size={14} /> Editar
          </button>
        )}
        {canDeactivate && (
          <button
            type="button"
            disabled={!selectedProduct || deactivating}
            onClick={() => void deactivateSelectedProduct()}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-[#e67700] px-4 text-xs font-semibold text-white transition hover:bg-[#c96200] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ToggleLeft size={15} /> {deactivating ? "Guardando…" : "Inactivar"}
          </button>
        )}
        {selectedProduct && (
          <span className="ml-auto max-w-[35%] truncate text-xs text-slate-500">
            Seleccionado: {selectedProduct.nombre}
          </span>
        )}
        {actionError && <p role="alert" className="basis-full text-xs text-rose-700">{actionError}</p>}
      </div>
    </section>
  );
}

function Filter({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="min-w-0">
      <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-[0.3px] text-slate-500">
        {label}:
      </span>
      <span className="block [&>select]:h-[31px] [&>select]:w-full [&>select]:rounded-lg [&>select]:border [&>select]:border-slate-200 [&>select]:bg-white [&>select]:px-2.5 [&>select]:text-xs [&>select]:text-slate-700 [&>select]:focus:border-[var(--orbix-brand)] [&>select]:focus:outline-none">
        {children}
      </span>
    </label>
  );
}

function CheckboxFilter({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-3.5 accent-[var(--orbix-brand)]"
      />
      {label}
    </label>
  );
}
