"use client";

import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";

export type ProductColumnKey =
  | "nombre"
  | "nombreGenerico"
  | "presentacion"
  | "registroSanitario"
  | "alertaCaducidadDias"
  | "ubicacion"
  | "categoria"
  | "codigo"
  | "codigoBarras"
  | "disponible"
  | "precioVenta";

type Subcategory = {
  id: number;
  nombre: string;
  estado: string;
  categoria: { nombre: string; estado: string };
};
type CatalogOption = {
  id: number;
  nombre: string;
  estado: string;
  abreviatura?: string | null;
};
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

export function ProductRow({
  product,
  subcategories,
  brands,
  units,
  visibleColumns,
  canEdit,
  selected,
  editing,
  onSelect,
  onCancelEdit,
}: {
  product: Product;
  subcategories: Subcategory[];
  brands: CatalogOption[];
  units: CatalogOption[];
  visibleColumns: ProductColumnKey[];
  canEdit: boolean;
  selected: boolean;
  editing: boolean;
  onSelect: () => void;
  onCancelEdit: () => void;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState(product.nombre);
  const [genericName, setGenericName] = useState(product.nombreGenerico ?? "");
  const [presentation, setPresentation] = useState(product.presentacion ?? "");
  const [registration, setRegistration] = useState(product.registroSanitario ?? "");
  const [expiryAlertDays, setExpiryAlertDays] = useState(
    product.alertaCaducidadDias === null ? "" : String(product.alertaCaducidadDias),
  );
  const [location, setLocation] = useState(product.ubicacion ?? "");
  const [code, setCode] = useState(product.codigo ?? "");
  const [barcode, setBarcode] = useState(product.codigoBarras ?? "");
  const [purchasePrice, setPurchasePrice] = useState(String(product.precioCompra));
  const [salePrice, setSalePrice] = useState(String(product.precioVenta));
  const [subcategoryId, setSubcategoryId] = useState(String(product.idSubcategoria ?? ""));
  const [brandId, setBrandId] = useState(String(product.idMarca ?? ""));
  const [unitId, setUnitId] = useState(String(product.idUnidadMedida ?? ""));
  const [granel, setGranel] = useState(product.granel);
  const [perecedero, setPerecedero] = useState(product.perecedero);
  const [controlInventario, setControlInventario] = useState(product.controlInventario);

  function renderCell(column: ProductColumnKey) {
    switch (column) {
      case "nombre":
        return (
          <td className="px-5 py-3.5" key={column}>
            <span className="block font-medium text-slate-800">{product.nombre}</span>
            {(product.marca || product.unidadMedida) && (
              <span className="mt-1 block text-xs text-slate-500">
                {[product.marca?.nombre, product.unidadMedida?.abreviatura || product.unidadMedida?.nombre].filter(Boolean).join(" · ")}
              </span>
            )}
            <span className="mt-1 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">{product.estado}</span>
          </td>
        );
      case "nombreGenerico":
        return <td className="px-5 py-3.5 text-slate-600" key={column}>{product.nombreGenerico || "—"}</td>;
      case "presentacion":
        return <td className="px-5 py-3.5 text-slate-600" key={column}>{product.presentacion || "—"}</td>;
      case "registroSanitario":
        return <td className="px-5 py-3.5 text-slate-600" key={column}>{product.registroSanitario || "—"}</td>;
      case "alertaCaducidadDias":
        return <td className="px-5 py-3.5 text-right tabular-nums text-slate-600" key={column}>{product.alertaCaducidadDias ?? "—"}</td>;
      case "ubicacion":
        return <td className="px-5 py-3.5 text-slate-600" key={column}>{product.ubicacion || "—"}</td>;
      case "categoria":
        return <td className="px-5 py-3.5 text-slate-600" key={column}>{product.subcategoria ? `${product.subcategoria.categoria.nombre} / ${product.subcategoria.nombre}` : "Sin categoría"}</td>;
      case "codigo":
        return <td className="px-5 py-3.5 text-slate-500" key={column}>{product.codigo || "—"}</td>;
      case "codigoBarras":
        return <td className="px-5 py-3.5 text-slate-500" key={column}>{product.codigoBarras || "—"}</td>;
      case "disponible":
        return <td className="px-5 py-3.5 text-right tabular-nums text-slate-700" key={column}>{product.controlInventario ? product.disponible.toLocaleString("es-BO") : "—"}</td>;
      case "precioVenta":
        return <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-slate-900" key={column}>{new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" }).format(product.precioVenta)}</td>;
    }
  }

  async function save() {
    setError("");
    setSaving(true);
    try {
      const response = await fetch("/api/productos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          nombre: name,
          nombreGenerico: genericName,
          presentacion: presentation,
          registroSanitario: registration,
          alertaCaducidadDias: expiryAlertDays ? Number(expiryAlertDays) : null,
          ubicacion: location,
          codigo: code,
          codigoBarras: barcode,
          precioCompra: Number(purchasePrice),
          precioVenta: Number(salePrice),
          idSubcategoria: subcategoryId ? Number(subcategoryId) : null,
          idMarca: brandId ? Number(brandId) : null,
          idUnidadMedida: unitId ? Number(unitId) : null,
          granel,
          perecedero,
          controlInventario,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo actualizar el producto.");
      onCancelEdit();
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo actualizar el producto.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Fragment>
      <tr aria-selected={selected} className={selected ? "bg-[var(--orbix-brand-soft)]" : "bg-white hover:bg-slate-50"}>
        <td className="w-8 px-2 py-2">
          <button
            type="button"
            onClick={onSelect}
            aria-label={`Seleccionar ${product.nombre}`}
            aria-pressed={selected}
            className={`grid size-4 place-items-center rounded-full border ${
              selected ? "border-[var(--orbix-brand)] bg-[var(--orbix-brand)]" : "border-slate-400 bg-white"
            }`}
          >
            {selected && <span className="size-1.5 rounded-full bg-white" />}
          </button>
        </td>
        {visibleColumns.map(renderCell)}
      </tr>
      {editing && canEdit && (
        <tr>
          <td colSpan={visibleColumns.length + 1} className="p-0">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-product-title"
              onKeyDown={(event) => {
                if (event.key === "Escape") onCancelEdit();
              }}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) onCancelEdit();
              }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px]"
            >
              <section className="flex max-h-[88vh] w-full max-w-[720px] flex-col overflow-hidden rounded-[14px] bg-white shadow-2xl">
                <header className="flex shrink-0 items-center justify-between bg-emerald-700 px-5 py-4 text-white">
                  <h2 id="edit-product-title" className="flex items-center gap-2 text-base font-bold">
                    <Check size={18} /> Editar Producto
                  </h2>
                  <button
                    type="button"
                    aria-label="Cerrar"
                    onClick={onCancelEdit}
                    className="rounded-md p-1 text-white/90 hover:bg-white/15 hover:text-white"
                  >
                    <X size={20} />
                  </button>
                </header>
                {error && (
                  <p role="alert" className="mx-5 mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
                    {error}
                  </p>
                )}
                <div className="grid gap-3 overflow-y-auto p-5 md:grid-cols-2">
                  <label className="space-y-1 text-xs font-medium text-slate-600">Nombre<input value={name} onChange={(event) => setName(event.target.value)} maxLength={180} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none" /></label>
                  <label className="space-y-1 text-xs font-medium text-slate-600">Nombre genérico<input value={genericName} onChange={(event) => setGenericName(event.target.value)} maxLength={255} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none" /></label>
                  <label className="space-y-1 text-xs font-medium text-slate-600">Presentación<input value={presentation} onChange={(event) => setPresentation(event.target.value)} maxLength={255} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none" /></label>
                  <label className="space-y-1 text-xs font-medium text-slate-600">Registro sanitario<input value={registration} onChange={(event) => setRegistration(event.target.value)} maxLength={255} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none" /></label>
                  <label className="space-y-1 text-xs font-medium text-slate-600">Alerta de caducidad (días)<input type="number" min="0" max="2147483647" step="1" value={expiryAlertDays} onChange={(event) => setExpiryAlertDays(event.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none" /></label>
                  <label className="space-y-1 text-xs font-medium text-slate-600">Ubicación (pasillo, estante, etc.)<input value={location} onChange={(event) => setLocation(event.target.value)} maxLength={255} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none" /></label>
                  <label className="space-y-1 text-xs font-medium text-slate-600">Código interno<input value={code} onChange={(event) => setCode(event.target.value)} maxLength={60} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none" /></label>
                  <label className="space-y-1 text-xs font-medium text-slate-600">Código de barras<input value={barcode} onChange={(event) => setBarcode(event.target.value)} maxLength={80} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none" /></label>
                  <label className="space-y-1 text-xs font-medium text-slate-600">Categoría<select value={subcategoryId} onChange={(event) => setSubcategoryId(event.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none"><option value="">Sin categoría</option>{subcategories.map((subcategory) => {const inactive = subcategory.estado !== "ACTIVO" || subcategory.categoria.estado !== "ACTIVO"; return <option key={subcategory.id} value={subcategory.id} disabled={inactive && String(subcategory.id) !== subcategoryId}>{subcategory.categoria.nombre} / {subcategory.nombre}{inactive ? " (inactiva)" : ""}</option>;})}</select></label>
                  <label className="space-y-1 text-xs font-medium text-slate-600">Marca<select value={brandId} onChange={(event) => setBrandId(event.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none"><option value="">Sin marca</option>{brands.map((brand) => <option key={brand.id} value={brand.id} disabled={brand.estado !== "ACTIVO" && String(brand.id) !== brandId}>{brand.nombre}{brand.estado !== "ACTIVO" ? " (inactiva)" : ""}</option>)}</select></label>
                  <label className="space-y-1 text-xs font-medium text-slate-600">Unidad de medida<select value={unitId} onChange={(event) => setUnitId(event.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none"><option value="">Sin unidad</option>{units.map((unit) => <option key={unit.id} value={unit.id} disabled={unit.estado !== "ACTIVO" && String(unit.id) !== unitId}>{unit.abreviatura ? `${unit.nombre} (${unit.abreviatura})` : unit.nombre}{unit.estado !== "ACTIVO" ? " (inactiva)" : ""}</option>)}</select></label>
                  <label className="space-y-1 text-xs font-medium text-slate-600">Costo (BOB)<input type="number" min="0" max="1000000" step="0.01" value={purchasePrice} onChange={(event) => setPurchasePrice(event.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none" /></label>
                  <label className="space-y-1 text-xs font-medium text-slate-600">Precio de venta (BOB)<input type="number" min="0.01" max="1000000" step="0.01" value={salePrice} onChange={(event) => setSalePrice(event.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none" /></label>
                </div>
                <div className="flex shrink-0 flex-wrap gap-4 border-t border-slate-100 px-5 py-3 text-xs text-slate-700">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={granel} onChange={(event) => setGranel(event.target.checked)} className="size-4 accent-[var(--orbix-brand)]" />A granel</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={perecedero} onChange={(event) => setPerecedero(event.target.checked)} className="size-4 accent-[var(--orbix-brand)]" />Perecedero</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={controlInventario} onChange={(event) => setControlInventario(event.target.checked)} className="size-4 accent-[var(--orbix-brand)]" />Controla inventario</label>
                </div>
                <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 px-5 py-3">
                  <button type="button" disabled={saving} onClick={onCancelEdit} className="h-9 rounded-md border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancelar</button>
                  <button type="button" disabled={saving} onClick={() => void save()} className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"><Check size={14} />{saving ? "Guardando…" : "Guardar cambios"}</button>
                </div>
              </section>
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  );
}
