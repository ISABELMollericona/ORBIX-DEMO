"use client";

import { Fragment, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";

export type ProductColumnKey =
  | "codigo"
  | "nombre"
  | "nombreGenerico"
  | "presentacion"
  | "marca"
  | "categoria"
  | "subcategoria"
  | "unidadMedida"
  | "codigoBarras"
  | "codigoProductoSin"
  | "codigoActividadSin"
  | "precioCompra"
  | "margenUtilidad"
  | "precioVenta"
  | "disponible"
  | "cantMinInventario"
  | "cantMaxInventario"
  | "cantMinPedido"
  | "controlInventario"
  | "estado"
  | "createdAt"
  | "updatedAt"
  | "alertaCaducidadDias"
  | "ubicacion"
  | "granel"
  | "perecedero";

const editTabs = [
  { id: "general", label: "General", description: "Identificación y datos principales del producto." },
  { id: "classification", label: "Clasificación", description: "Categoría, marca y unidad de medida." },
  { id: "pricing", label: "Precios", description: "Costos, margen de utilidad y precio de venta." },
  { id: "inventory", label: "Inventario", description: "Existencias mínimas, pedidos y control de caducidad." },
  { id: "siat", label: "SIAT", description: "Códigos oficiales requeridos para la homologación." },
] as const;
type EditTab = (typeof editTabs)[number]["id"];

export type Subcategory = {
  id: number;
  nombre: string;
  estado: string;
  categoria: { nombre: string; estado: string };
};
export type CatalogOption = {
  id: number;
  nombre: string;
  estado: string;
  abreviatura?: string | null;
};
export type Product = {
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
  onContextMenu,
  onCancelEdit,
  dialogOnly = false,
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
  onContextMenu: (event: MouseEvent<HTMLTableRowElement>) => void;
  onCancelEdit: () => void;
  dialogOnly?: boolean;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState(product.nombre);
  const [genericName, setGenericName] = useState(product.nombreGenerico ?? "");
  const [presentation, setPresentation] = useState(product.presentacion ?? "");
  const [expiryAlertDays, setExpiryAlertDays] = useState(
    product.alertaCaducidadDias === null ? "" : String(product.alertaCaducidadDias),
  );
  const [location, setLocation] = useState(product.ubicacion ?? "");
  const [code, setCode] = useState(product.codigo ?? "");
  const [barcode, setBarcode] = useState(product.codigoBarras ?? "");
  const [purchasePrice, setPurchasePrice] = useState(String(product.precioCompra));
  const [salePrice, setSalePrice] = useState(String(product.precioVenta));
  const [profitMargin, setProfitMargin] = useState(
    product.margenUtilidad === null
      ? product.precioCompra > 0
        ? (((product.precioVenta - product.precioCompra) / product.precioCompra) * 100).toFixed(2)
        : ""
      : String(product.margenUtilidad),
  );
  const [sinProductCode, setSinProductCode] = useState(
    product.codigoProductoSin === null ? "" : String(product.codigoProductoSin),
  );
  const [sinActivityCode, setSinActivityCode] = useState(product.codigoActividadSin ?? "");
  const [minimumStock, setMinimumStock] = useState(
    product.cantMinInventario === null ? "" : String(product.cantMinInventario),
  );
  const [maximumStock, setMaximumStock] = useState(
    product.cantMaxInventario === null ? "" : String(product.cantMaxInventario),
  );
  const [minimumOrder, setMinimumOrder] = useState(
    product.cantMinPedido === null ? "" : String(product.cantMinPedido),
  );
  const [subcategoryId, setSubcategoryId] = useState(String(product.idSubcategoria ?? ""));
  const [brandId, setBrandId] = useState(String(product.idMarca ?? ""));
  const [unitId, setUnitId] = useState(String(product.idUnidadMedida ?? ""));
  const [granel, setGranel] = useState(product.granel);
  const [perecedero, setPerecedero] = useState(product.perecedero);
  const [controlInventario, setControlInventario] = useState(product.controlInventario);
  const [activeEditTab, setActiveEditTab] = useState<EditTab>("general");
  const editTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function discardEdit() {
    setName(product.nombre);
    setGenericName(product.nombreGenerico ?? "");
    setPresentation(product.presentacion ?? "");
    setExpiryAlertDays(product.alertaCaducidadDias === null ? "" : String(product.alertaCaducidadDias));
    setLocation(product.ubicacion ?? "");
    setCode(product.codigo ?? "");
    setBarcode(product.codigoBarras ?? "");
    setPurchasePrice(String(product.precioCompra));
    setSalePrice(String(product.precioVenta));
    setProfitMargin(
      product.margenUtilidad === null
        ? product.precioCompra > 0
          ? (((product.precioVenta - product.precioCompra) / product.precioCompra) * 100).toFixed(2)
          : ""
        : String(product.margenUtilidad),
    );
    setSinProductCode(product.codigoProductoSin === null ? "" : String(product.codigoProductoSin));
    setSinActivityCode(product.codigoActividadSin ?? "");
    setMinimumStock(product.cantMinInventario === null ? "" : String(product.cantMinInventario));
    setMaximumStock(product.cantMaxInventario === null ? "" : String(product.cantMaxInventario));
    setMinimumOrder(product.cantMinPedido === null ? "" : String(product.cantMinPedido));
    setSubcategoryId(String(product.idSubcategoria ?? ""));
    setBrandId(String(product.idMarca ?? ""));
    setUnitId(String(product.idUnidadMedida ?? ""));
    setGranel(product.granel);
    setPerecedero(product.perecedero);
    setControlInventario(product.controlInventario);
    setActiveEditTab("general");
    setError("");
    onCancelEdit();
  }

  function updatePrice(source: "purchase" | "margin" | "sale", value: string) {
    if (source === "purchase") setPurchasePrice(value);
    if (source === "margin") setProfitMargin(value);
    if (source === "sale") setSalePrice(value);

    const purchase = Number(source === "purchase" ? value : purchasePrice);
    const margin = Number(source === "margin" ? value : profitMargin);
    const sale = Number(source === "sale" ? value : salePrice);
    const hasMargin = (source === "margin" ? value : profitMargin) !== "";
    const hasSale = (source === "sale" ? value : salePrice) !== "";

    if (source === "margin" || (source === "purchase" && hasMargin)) {
      if (Number.isFinite(purchase) && Number.isFinite(margin)) {
        setSalePrice((purchase * (1 + margin / 100)).toFixed(2));
      }
    } else if (source === "sale" || (source === "purchase" && hasSale)) {
      if (purchase > 0 && Number.isFinite(sale)) {
        setProfitMargin((((sale - purchase) / purchase) * 100).toFixed(2));
      } else {
        setProfitMargin("");
      }
    }
  }

  function renderCell(column: ProductColumnKey) {
    switch (column) {
      case "codigo":
        return <td className="px-3 py-2.5 text-slate-600" key={column}>{product.codigo || "—"}</td>;
      case "nombre":
        return (
          <td className="px-5 py-3.5" key={column}>
            <span className="block font-medium text-slate-800">{product.nombre}</span>
            {(product.marca || product.unidadMedida) && (
              <span className="mt-1 block text-xs text-slate-500">
                {[product.marca?.nombre, product.unidadMedida?.abreviatura || product.unidadMedida?.nombre].filter(Boolean).join(" · ")}
              </span>
            )}
          </td>
        );
      case "nombreGenerico":
        return <td className="px-5 py-3.5 text-slate-600" key={column}>{product.nombreGenerico || "—"}</td>;
      case "presentacion":
        return <td className="px-5 py-3.5 text-slate-600" key={column}>{product.presentacion || "—"}</td>;
      case "marca":
        return <td className="px-3 py-2.5 text-slate-600" key={column}>{product.marca?.nombre || "—"}</td>;
      case "alertaCaducidadDias":
        return <td className="px-5 py-3.5 text-right tabular-nums text-slate-600" key={column}>{product.alertaCaducidadDias ?? "—"}</td>;
      case "ubicacion":
        return <td className="px-5 py-3.5 text-slate-600" key={column}>{product.ubicacion || "—"}</td>;
      case "categoria":
        return <td className="px-3 py-2.5 text-slate-600" key={column}>{product.subcategoria?.categoria.nombre || "Sin categoría"}</td>;
      case "subcategoria":
        return <td className="px-3 py-2.5 text-slate-600" key={column}>{product.subcategoria?.nombre || "—"}</td>;
      case "unidadMedida":
        return <td className="px-3 py-2.5 text-slate-600" key={column}>{product.unidadMedida?.abreviatura || product.unidadMedida?.nombre || "—"}</td>;
      case "codigoBarras":
        return <td className="px-3 py-2.5 text-slate-600" key={column}>{product.codigoBarras || "—"}</td>;
      case "codigoProductoSin":
        return <td className="px-3 py-2.5 text-slate-600" key={column}>{product.codigoProductoSin ?? "—"}</td>;
      case "codigoActividadSin":
        return <td className="px-3 py-2.5 text-slate-600" key={column}>{product.codigoActividadSin || "—"}</td>;
      case "precioCompra":
        return <td className="px-3 py-2.5 text-right tabular-nums text-slate-700" key={column}>{formatCurrency(product.precioCompra)}</td>;
      case "margenUtilidad":
        return <td className="px-3 py-2.5 text-right tabular-nums text-slate-700" key={column}>{product.margenUtilidad?.toFixed(2) ?? (product.precioCompra > 0 ? (((product.precioVenta - product.precioCompra) / product.precioCompra) * 100).toFixed(2) : "—")}</td>;
      case "precioVenta":
        return <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900" key={column}>{formatCurrency(product.precioVenta)}</td>;
      case "disponible":
        return <td className="px-3 py-2.5 text-right tabular-nums text-slate-700" key={column}>{product.controlInventario ? product.disponible.toLocaleString("es-BO") : "—"}</td>;
      case "cantMinInventario":
        return <td className="px-3 py-2.5 text-right tabular-nums text-slate-700" key={column}>{product.cantMinInventario ?? "—"}</td>;
      case "cantMaxInventario":
        return <td className="px-3 py-2.5 text-right tabular-nums text-slate-700" key={column}>{product.cantMaxInventario ?? "—"}</td>;
      case "cantMinPedido":
        return <td className="px-3 py-2.5 text-right tabular-nums text-slate-700" key={column}>{product.cantMinPedido ?? "—"}</td>;
      case "controlInventario":
        return <td className="px-3 py-2.5 text-center text-slate-600" key={column}>{product.controlInventario ? "Sí" : "No"}</td>;
      case "estado":
        return <td className="px-3 py-2.5 text-center" key={column}><span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${product.estado === "ACTIVO" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{product.estado}</span></td>;
      case "createdAt":
        return <td className="px-3 py-2.5 text-slate-600" key={column}>{new Date(product.createdAt).toLocaleDateString("es-BO")}</td>;
      case "updatedAt":
        return <td className="px-3 py-2.5 text-slate-600" key={column}>{new Date(product.updatedAt).toLocaleDateString("es-BO")}</td>;
      case "granel":
        return <td className="px-3 py-2.5 text-center text-slate-600" key={column}>{product.granel ? "Sí" : "No"}</td>;
      case "perecedero":
        return <td className="px-3 py-2.5 text-center text-slate-600" key={column}>{product.perecedero ? "Sí" : "No"}</td>;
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
          alertaCaducidadDias: expiryAlertDays ? Number(expiryAlertDays) : null,
          ubicacion: location,
          codigo: code,
          codigoBarras: barcode,
          precioCompra: Number(purchasePrice),
          precioVenta: Number(salePrice),
          margenUtilidad: profitMargin ? Number(profitMargin) : null,
          codigoProductoSin: sinProductCode ? Number(sinProductCode) : null,
          codigoActividadSin: sinActivityCode.trim() || null,
          cantMinInventario: minimumStock ? Number(minimumStock) : null,
          cantMaxInventario: maximumStock ? Number(maximumStock) : null,
          cantMinPedido: minimumOrder ? Number(minimumOrder) : null,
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
      setActiveEditTab("general");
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
      {!dialogOnly && <tr
        aria-selected={selected}
        tabIndex={0}
        onClick={onSelect}
        onContextMenu={onContextMenu}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onSelect();
          }
        }}
        className={`cursor-pointer ${selected ? "bg-[var(--orbix-brand-soft)]" : "bg-white hover:bg-slate-50"}`}
      >
        {visibleColumns.map(renderCell)}
      </tr>}
      {editing && canEdit && typeof document !== "undefined" && createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-product-title"
              onKeyDown={(event) => {
                if (event.key === "Escape") discardEdit();
              }}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) discardEdit();
              }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px]"
            >
              <section className="flex max-h-[88vh] w-full max-w-[1120px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
                <header className="flex shrink-0 items-center justify-between bg-[var(--orbix-brand)] px-8 py-5 text-white">
                  <h2 id="edit-product-title" className="flex items-center gap-3 text-lg font-bold">
                    <Check size={18} /> Editar Producto
                  </h2>
                  <button
                    type="button"
                    aria-label="Cerrar"
                    onClick={discardEdit}
                    className="rounded-md p-1 text-white/90 hover:bg-white/15 hover:text-white"
                  >
                    <X size={20} />
                  </button>
                </header>
                <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 px-3" role="tablist" aria-label="Secciones de edición del producto">
                  {editTabs.map((tab, index) => (
                    <button
                      key={tab.id}
                      id={`edit-product-tab-${tab.id}`}
                      type="button"
                      role="tab"
                      aria-selected={activeEditTab === tab.id}
                      aria-controls="edit-product-panel"
                      tabIndex={activeEditTab === tab.id ? 0 : -1}
                      onClick={() => setActiveEditTab(tab.id)}
                      onKeyDown={(event) => {
                        const nextIndex =
                          event.key === "ArrowRight" ? (index + 1) % editTabs.length
                            : event.key === "ArrowLeft" ? (index - 1 + editTabs.length) % editTabs.length
                              : event.key === "Home" ? 0
                                : event.key === "End" ? editTabs.length - 1
                                  : -1;
                        if (nextIndex >= 0) {
                          event.preventDefault();
                          setActiveEditTab(editTabs[nextIndex].id);
                          editTabRefs.current[nextIndex]?.focus();
                        }
                      }}
                      ref={(element) => { editTabRefs.current[index] = element; }}
                      className={`shrink-0 border-b-2 px-5 py-4 text-sm font-semibold transition-colors ${
                        activeEditTab === tab.id
                          ? "border-l border-r border-t border-[var(--orbix-brand)] bg-white text-[var(--orbix-brand)]"
                          : "border-transparent text-slate-600 hover:bg-white/70 hover:text-slate-900"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                {error && (
                  <p role="alert" className="mx-5 mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
                    {error}
                  </p>
                )}
                <div
                  id="edit-product-panel"
                  role="tabpanel"
                  aria-labelledby={`edit-product-tab-${activeEditTab}`}
                  className="min-h-0 flex-1 overflow-y-auto px-8 py-7 sm:px-10"
                >
                  <p className="mb-8 text-center text-sm text-slate-500">
                    {editTabs.find((tab) => tab.id === activeEditTab)?.description}
                  </p>
                  {activeEditTab === "general" && (
                    <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                      <EditTextField label="Código interno" value={code} onChange={setCode} maxLength={60} />
                      <EditTextField label="Código de barras" value={barcode} onChange={setBarcode} maxLength={80} />
                      <EditTextField label="Nombre comercial" value={name} onChange={setName} maxLength={180} />
                      <EditTextField label="Nombre genérico" value={genericName} onChange={setGenericName} maxLength={255} />
                      <EditTextField label="Presentación" value={presentation} onChange={setPresentation} maxLength={255} />
                      <EditTextField label="Ubicación" value={location} onChange={setLocation} maxLength={255} />
                    </div>
                  )}
                  {activeEditTab === "classification" && (
                    <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                      <label className="block space-y-1 text-xs font-medium text-slate-600">Categoría / subcategoría<select value={subcategoryId} onChange={(event) => setSubcategoryId(event.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none"><option value="">Sin categoría</option>{subcategories.map((subcategory) => {const inactive = subcategory.estado !== "ACTIVO" || subcategory.categoria.estado !== "ACTIVO"; return <option key={subcategory.id} value={subcategory.id} disabled={inactive && String(subcategory.id) !== subcategoryId}>{subcategory.categoria.nombre} / {subcategory.nombre}{inactive ? " (inactiva)" : ""}</option>;})}</select></label>
                      <label className="block space-y-1 text-xs font-medium text-slate-600">Marca<select value={brandId} onChange={(event) => setBrandId(event.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none"><option value="">Sin marca</option>{brands.map((brand) => <option key={brand.id} value={brand.id} disabled={brand.estado !== "ACTIVO" && String(brand.id) !== brandId}>{brand.nombre}{brand.estado !== "ACTIVO" ? " (inactiva)" : ""}</option>)}</select></label>
                      <label className="block space-y-1 text-xs font-medium text-slate-600">Unidad de medida<select value={unitId} onChange={(event) => setUnitId(event.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-[var(--orbix-brand)] focus:outline-none"><option value="">Sin unidad</option>{units.map((unit) => <option key={unit.id} value={unit.id} disabled={unit.estado !== "ACTIVO" && String(unit.id) !== unitId}>{unit.abreviatura ? `${unit.nombre} (${unit.abreviatura})` : unit.nombre}{unit.estado !== "ACTIVO" ? " (inactiva)" : ""}</option>)}</select></label>
                    </div>
                  )}
                  {activeEditTab === "pricing" && (
                    <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                      <EditTextField label="Precio de compra (BOB)" type="number" value={purchasePrice} onChange={(value) => updatePrice("purchase", value)} min="0" max="1000000" step="0.01" />
                      <EditTextField label="Margen de utilidad (%)" type="number" value={profitMargin} onChange={(value) => updatePrice("margin", value)} min="0" max="999.99" step="0.01" />
                      <EditTextField label="Precio de venta (BOB)" type="number" value={salePrice} onChange={(value) => updatePrice("sale", value)} min="0.01" max="1000000" step="0.01" />
                    </div>
                  )}
                  {activeEditTab === "inventory" && (
                    <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                      <EditTextField label="Stock mínimo" type="number" value={minimumStock} onChange={setMinimumStock} min="0" max="2147483647" step="1" />
                      <EditTextField label="Stock máximo" type="number" value={maximumStock} onChange={setMaximumStock} min="0" max="2147483647" step="1" />
                      <EditTextField label="Cantidad mínima de pedido" type="number" value={minimumOrder} onChange={setMinimumOrder} min="0" max="2147483647" step="1" />
                      <EditTextField label="Alerta de caducidad (días)" type="number" value={expiryAlertDays} onChange={setExpiryAlertDays} min="0" max="2147483647" step="1" />
                      <div className="flex flex-wrap gap-x-6 gap-y-3 border-t border-slate-100 pt-4 text-xs text-slate-700 sm:col-span-2">
                        <label className="flex items-center gap-2"><input type="checkbox" checked={granel} onChange={(event) => setGranel(event.target.checked)} className="size-4 accent-[var(--orbix-brand)]" />A granel</label>
                        <label className="flex items-center gap-2"><input type="checkbox" checked={perecedero} onChange={(event) => setPerecedero(event.target.checked)} className="size-4 accent-[var(--orbix-brand)]" />Perecedero</label>
                        <label className="flex items-center gap-2"><input type="checkbox" checked={controlInventario} onChange={(event) => setControlInventario(event.target.checked)} className="size-4 accent-[var(--orbix-brand)]" />Controla inventario</label>
                      </div>
                    </div>
                  )}
                  {activeEditTab === "siat" && (
                    <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                      <EditTextField label="Código de producto SIN" type="number" value={sinProductCode} onChange={setSinProductCode} min="1" max="2147483647" step="1" />
                      <EditTextField label="Código de actividad SIN" value={sinActivityCode} onChange={setSinActivityCode} maxLength={60} />
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 justify-end gap-3 border-t border-slate-100 px-6 py-4">
                  <button type="button" disabled={saving} onClick={discardEdit} className="h-10 rounded-md border border-slate-300 px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancelar</button>
                  <button type="button" disabled={saving} onClick={() => void save()} className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--orbix-brand)] px-5 text-sm font-semibold text-white hover:bg-[var(--orbix-brand-dark)] disabled:opacity-50"><Check size={16} />{saving ? "Guardando…" : "Guardar cambios"}</button>
                </div>
              </section>
            </div>,
            document.body,
      )}
    </Fragment>
  );
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" }).format(value);
}

function EditTextField({
  label,
  value,
  onChange,
  type = "text",
  maxLength,
  min,
  max,
  step,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "number";
  maxLength?: number;
  min?: string;
  max?: string;
  step?: string;
}) {
  return (
    <label className="flex items-center gap-3 text-sm font-medium text-slate-600">
      <span className="w-[155px] shrink-0 text-right">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={maxLength}
        min={min}
        max={max}
        step={step}
        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus:border-[var(--orbix-brand)] focus:outline-none"
      />
    </label>
  );
}
