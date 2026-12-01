"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { CirclePlus, X } from "lucide-react";

type Subcategory = {
  id: number;
  nombre: string;
  estado: string;
  categoria: { id: number; nombre: string; estado: string };
};

type CatalogOption = {
  id: number;
  nombre: string;
  estado: string;
  abreviatura?: string | null;
};
type CategoryOption = { id: number; nombre: string; estado: string };
type CatalogEntity = "categoria" | "subcategoria" | "marca" | "unidad";

export function ProductCreator({
  categories: initialCategories,
  subcategories: initialSubcategories,
  brands: initialBrands,
  units: initialUnits,
}: {
  categories: CategoryOption[];
  subcategories: Subcategory[];
  brands: CatalogOption[];
  units: CatalogOption[];
}) {
  const router = useRouter();
  const [categories, setCategories] = useState(initialCategories);
  const [subcategories, setSubcategories] = useState(initialSubcategories);
  const [brands, setBrands] = useState(initialBrands);
  const [units, setUnits] = useState(initialUnits);
  const [name, setName] = useState("");
  const [genericName, setGenericName] = useState("");
  const [presentation, setPresentation] = useState("");
  const [registration, setRegistration] = useState("");
  const [expiryAlertDays, setExpiryAlertDays] = useState("");
  const [location, setLocation] = useState("");
  const [code, setCode] = useState("");
  const [barcode, setBarcode] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("0.00");
  const [profitMargin, setProfitMargin] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [sinProductCode, setSinProductCode] = useState("");
  const [sinActivityCode, setSinActivityCode] = useState("4772100");
  const [minimumStock, setMinimumStock] = useState("");
  const [maximumStock, setMaximumStock] = useState("");
  const [minimumOrder, setMinimumOrder] = useState("");
  const [weight, setWeight] = useState("");
  const [volume, setVolume] = useState("");
  const [minimumTemperature, setMinimumTemperature] = useState("");
  const [maximumTemperature, setMaximumTemperature] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [granel, setGranel] = useState(false);
  const [perecedero, setPerecedero] = useState(false);
  const [controlInventario, setControlInventario] = useState(true);
  const [favorito, setFavorito] = useState(false);
  const [soloCompra, setSoloCompra] = useState(false);
  const [mostrarEnTienda, setMostrarEnTienda] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"general" | "prices" | "rules">("general");
  const [quickCreateEntity, setQuickCreateEntity] = useState<CatalogEntity | null>(null);
  const [quickCreateName, setQuickCreateName] = useState("");
  const [quickCreateAbbreviation, setQuickCreateAbbreviation] = useState("");
  const [quickCreateError, setQuickCreateError] = useState("");
  const [quickCreateSaving, setQuickCreateSaving] = useState(false);
  const activeSubcategories = subcategories.filter(
    (subcategory) =>
      subcategory.estado === "ACTIVO" &&
      subcategory.categoria.estado === "ACTIVO" &&
      String(subcategory.categoria.id) === categoryId,
  );
  const activeCategories = categories
    .filter((category) => category.estado === "ACTIVO")
    .sort((left, right) => left.nombre.localeCompare(right.nombre, "es"));

  function beginCatalogCreate(entity: CatalogEntity) {
    if (entity === "subcategoria" && !categoryId) {
      setError("Selecciona una categoría antes de crear una subcategoría.");
      return;
    }
    setError("");
    setQuickCreateError("");
    setQuickCreateName("");
    setQuickCreateAbbreviation("");
    setQuickCreateEntity(entity);
  }

  async function createCatalogItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quickCreateEntity) return;
    const selectedCategory = categories.find((candidate) => candidate.id === Number(categoryId));
    if (quickCreateEntity === "subcategoria" && !selectedCategory) {
      setQuickCreateError("Selecciona una categoría válida.");
      return;
    }
    setQuickCreateError("");
    setQuickCreateSaving(true);
    try {
      const response = await fetch("/api/catalogos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: quickCreateEntity,
          nombre: quickCreateName,
          ...(quickCreateEntity === "subcategoria" ? { categoriaId: Number(categoryId) } : {}),
          ...(quickCreateEntity === "unidad" ? { abreviatura: quickCreateAbbreviation } : {}),
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        item?: { id: number; nombre: string; estado?: string; abreviatura?: string | null };
      };
      if (!response.ok || !result.item) {
        throw new Error(result.error || "No se pudo crear el elemento del catálogo.");
      }

      const item = result.item;
      const estado = item.estado ?? "ACTIVO";
      if (quickCreateEntity === "categoria") {
        setCategories((current) => [...current, { id: item.id, nombre: item.nombre, estado }]);
        setCategoryId(String(item.id));
        setSubcategoryId("");
      } else if (quickCreateEntity === "subcategoria") {
        setSubcategories((current) => [
          ...current,
          {
            id: item.id,
            nombre: item.nombre,
            estado,
            categoria: {
              id: selectedCategory!.id,
              nombre: selectedCategory!.nombre,
              estado: selectedCategory!.estado,
            },
          },
        ]);
        setSubcategoryId(String(item.id));
      } else if (quickCreateEntity === "marca") {
        setBrands((current) => [...current, { id: item.id, nombre: item.nombre, estado }]);
        setBrandId(String(item.id));
      } else {
        setUnits((current) => [
          ...current,
          {
            id: item.id,
            nombre: item.nombre,
            estado,
            abreviatura: item.abreviatura ?? (quickCreateAbbreviation.trim() || null),
          },
        ]);
        setUnitId(String(item.id));
      }
      setQuickCreateEntity(null);
    } catch (catalogError) {
      setQuickCreateError(
        catalogError instanceof Error
          ? catalogError.message
          : "No se pudo crear el elemento del catálogo.",
      );
    } finally {
      setQuickCreateSaving(false);
    }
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

  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!name.trim() || !code.trim()) {
      setActiveTab("general");
      setError("Completa el código interno y el nombre comercial.");
      return;
    }
    if (!profitMargin || !salePrice) {
      setActiveTab("prices");
      setError("Completa el precio de compra, el margen y el precio de venta.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/productos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre: name,
          nombreGenerico: genericName,
          presentacion: presentation,
          registroSanitario: registration,
          alertaCaducidadDias: expiryAlertDays ? Number(expiryAlertDays) : null,
          ubicacion: location,
          codigo: code,
          codigoBarras: barcode,
          precioCompra: Number(purchasePrice),
          margenUtilidad: Number(profitMargin),
          precioVenta: Number(salePrice),
          codigoProductoSin: sinProductCode ? Number(sinProductCode) : null,
          codigoActividadSin: sinActivityCode,
          cantMinInventario: minimumStock ? Number(minimumStock) : null,
          cantMaxInventario: maximumStock ? Number(maximumStock) : null,
          cantMinPedido: minimumOrder ? Number(minimumOrder) : null,
          peso: weight ? Number(weight) : null,
          volumen: volume ? Number(volume) : null,
          temperaturaMinima: minimumTemperature ? Number(minimumTemperature) : null,
          temperaturaMaxima: maximumTemperature ? Number(maximumTemperature) : null,
          idSubcategoria: subcategoryId ? Number(subcategoryId) : null,
          idMarca: brandId ? Number(brandId) : null,
          idUnidadMedida: unitId ? Number(unitId) : null,
          granel,
          perecedero,
          controlInventario,
          favorito,
          soloCompra,
          mostrarEnTienda,
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        product?: { nombre: string };
      };
      if (!response.ok || !result.product) {
        throw new Error(result.error || "No se pudo crear el producto.");
      }

      setName("");
      setGenericName("");
      setPresentation("");
      setRegistration("");
      setExpiryAlertDays("");
      setLocation("");
      setCode("");
      setBarcode("");
      setPurchasePrice("0.00");
      setProfitMargin("");
      setSalePrice("");
      setSinProductCode("");
      setSinActivityCode("4772100");
      setMinimumStock("");
      setMaximumStock("");
      setMinimumOrder("");
      setWeight("");
      setVolume("");
      setMinimumTemperature("");
      setMaximumTemperature("");
      setCategoryId("");
      setSubcategoryId("");
      setBrandId("");
      setUnitId("");
      setGranel(false);
      setPerecedero(false);
      setControlInventario(true);
      setFavorito(false);
      setSoloCompra(false);
      setMostrarEnTienda(true);
      setActiveTab("general");
      setSuccess(`${result.product.nombre} fue agregado al catálogo.`);
      setOpen(false);
      router.refresh();
    } catch (createError) {
      setError(
        createError instanceof Error ? createError.message : "No se pudo crear el producto.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {success && (
        <p role="status" className="text-xs text-emerald-800">
          {success}
        </p>
      )}
      <button
        type="button"
        onClick={() => {
          setError("");
          setOpen(true);
        }}
        className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white transition hover:bg-emerald-800"
      >
        <CirclePlus size={15} /> Agregar nuevo
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-product-title"
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
          }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px]"
        >
          <section
            className="flex max-h-[88vh] w-full max-w-[720px] flex-col overflow-hidden rounded-[14px] bg-white shadow-2xl"
          >
            <header className="flex shrink-0 items-center justify-between bg-emerald-700 px-5 py-4 text-white">
              <h2 id="create-product-title" className="flex items-center gap-2 text-base font-bold">
                <CirclePlus size={18} /> Crear Producto
              </h2>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setOpen(false)}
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
            <form onSubmit={createProduct} className="flex min-h-0 flex-col overflow-y-auto">
              <nav aria-label="Secciones del producto" className="flex shrink-0 gap-1 border-b border-slate-200 px-5 pt-3">
                {([
                  ["general", "Información general"],
                  ["prices", "Precios y costos"],
                  ["rules", "Reglas y parámetros"],
                ] as const).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    aria-current={activeTab === tab ? "page" : undefined}
                    onClick={() => setActiveTab(tab)}
                    className={`border-b-2 px-3 py-2 text-xs font-semibold ${
                      activeTab === tab
                        ? "border-emerald-700 text-emerald-800"
                        : "border-transparent text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </nav>
              <div className="grid gap-4 p-5 sm:grid-cols-2">
                {activeTab === "general" && (
                  <>
                    <Field label="Código interno" value={code} onChange={setCode} required maxLength={60} />
                    <Field label="Código de barras" value={barcode} onChange={setBarcode} maxLength={80} />
                    <Field label="Nombre comercial" value={name} onChange={setName} required maxLength={180} />
                    <Field label="Nombre genérico" value={genericName} onChange={setGenericName} maxLength={255} />
                    <Field label="Presentación" value={presentation} onChange={setPresentation} maxLength={255} />
                    <Field label="Registro sanitario" value={registration} onChange={setRegistration} maxLength={255} />
                    <Field label="Código de producto SIN" type="number" value={sinProductCode} onChange={setSinProductCode} min="1" max="2147483647" step="1" />
                    <Field label="Código de actividad SIN" value={sinActivityCode} onChange={setSinActivityCode} maxLength={60} />
                    <QuickCatalogField
                      label="Categoría"
                      createLabel="Crear categoría"
                      onCreate={() => beginCatalogCreate("categoria")}
                    >
                      <select
                        value={categoryId}
                        onChange={(event) => {
                          setCategoryId(event.target.value);
                          setSubcategoryId("");
                        }}
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
                      >
                        <option value="">Seleccione una categoría</option>
                        {activeCategories.map((category) => (
                          <option key={category.id} value={category.id}>{category.nombre}</option>
                        ))}
                      </select>
                    </QuickCatalogField>
                    <QuickCatalogField
                      label="Subcategoría"
                      createLabel="Crear subcategoría"
                      onCreate={() => beginCatalogCreate("subcategoria")}
                    >
                      <select
                        value={subcategoryId}
                        disabled={!categoryId}
                        onChange={(event) => setSubcategoryId(event.target.value)}
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm disabled:bg-slate-50"
                      >
                        <option value="">{categoryId ? "Seleccione una subcategoría" : "Seleccione primero una categoría"}</option>
                        {activeSubcategories.map((subcategory) => (
                          <option key={subcategory.id} value={subcategory.id}>{subcategory.nombre}</option>
                        ))}
                      </select>
                    </QuickCatalogField>
                    <QuickCatalogField
                      label="Marca"
                      createLabel="Crear marca"
                      onCreate={() => beginCatalogCreate("marca")}
                    >
                      <select
                        value={brandId}
                        onChange={(event) => setBrandId(event.target.value)}
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
                      >
                        <option value="">Sin marca</option>
                        {brands.filter((brand) => brand.estado === "ACTIVO").map((brand) => (
                          <option key={brand.id} value={brand.id}>{brand.nombre}</option>
                        ))}
                      </select>
                    </QuickCatalogField>
                    <QuickCatalogField
                      label="Unidad de medida"
                      createLabel="Crear unidad"
                      onCreate={() => beginCatalogCreate("unidad")}
                    >
                      <select
                        value={unitId}
                        onChange={(event) => setUnitId(event.target.value)}
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
                      >
                        <option value="">Sin unidad</option>
                        {units.filter((unit) => unit.estado === "ACTIVO").map((unit) => (
                          <option key={unit.id} value={unit.id}>
                            {unit.abreviatura ? `${unit.nombre} (${unit.abreviatura})` : unit.nombre}
                          </option>
                        ))}
                      </select>
                    </QuickCatalogField>
                    <Field label="Ubicación (pasillo, estante, etc.)" value={location} onChange={setLocation} maxLength={255} />
                    <div className="flex flex-wrap gap-x-5 gap-y-3 sm:col-span-2">
                      <Checkbox label="Control inventario" checked={controlInventario} onChange={setControlInventario} />
                      <Checkbox label="Producto a granel" checked={granel} onChange={setGranel} />
                      <Checkbox label="Producto perecedero" checked={perecedero} onChange={setPerecedero} />
                      <Checkbox label="Favorito" checked={favorito} onChange={setFavorito} />
                      <Checkbox label="Solo compra" checked={soloCompra} onChange={setSoloCompra} />
                      <Checkbox label="Mostrar en tienda" checked={mostrarEnTienda} onChange={setMostrarEnTienda} />
                    </div>
                  </>
                )}
                {activeTab === "prices" && (
                  <>
                    <Field
                      label="Precio de compra (BOB)"
                      type="number"
                      value={purchasePrice}
                      onChange={(value) => updatePrice("purchase", value)}
                      min="0"
                      max="1000000"
                      step="0.01"
                      required
                    />
                    <Field
                      label="Margen de utilidad (%)"
                      type="number"
                      value={profitMargin}
                      onChange={(value) => updatePrice("margin", value)}
                      min="0"
                      max="999.99"
                      step="0.01"
                      required
                    />
                    <Field
                      label="Precio de venta final (BOB)"
                      type="number"
                      value={salePrice}
                      onChange={(value) => updatePrice("sale", value)}
                      min="0.01"
                      max="1000000"
                      step="0.01"
                      required
                    />
                    <p className="text-xs leading-5 text-slate-500 sm:col-span-2">
                      Al cambiar el costo o el margen se calcula el precio de venta; si cambias el precio, se recalcula el margen.
                    </p>
                  </>
                )}
                {activeTab === "rules" && (
                  <>
                    <Field label="Stock mínimo" type="number" value={minimumStock} onChange={setMinimumStock} min="0" max="2147483647" step="1" />
                    <Field label="Stock máximo" type="number" value={maximumStock} onChange={setMaximumStock} min="0" max="2147483647" step="1" />
                    <Field label="Cantidad mínima de pedido" type="number" value={minimumOrder} onChange={setMinimumOrder} min="0" max="2147483647" step="1" />
                    <Field label="Alerta de caducidad (días)" type="number" value={expiryAlertDays} onChange={setExpiryAlertDays} min="0" max="2147483647" step="1" />
                    <Field label="Peso" type="number" value={weight} onChange={setWeight} min="0" max="9999999.999" step="0.001" />
                    <Field label="Volumen" type="number" value={volume} onChange={setVolume} min="0" max="9999999.999" step="0.001" />
                    <Field label="Temperatura mínima" type="number" value={minimumTemperature} onChange={setMinimumTemperature} min="-999.99" max="999.99" step="0.01" />
                    <Field label="Temperatura máxima" type="number" value={maximumTemperature} onChange={setMaximumTemperature} min="-999.99" max="999.99" step="0.01" />
                  </>
                )}
              </div>
              <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 p-4">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setOpen(false)}
                  className="h-9 rounded-md border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  disabled={saving}
                  type="submit"
                  className="h-9 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {saving ? "Guardando…" : "Crear producto"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {open && quickCreateEntity && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-catalog-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !quickCreateSaving) {
              setQuickCreateEntity(null);
            }
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px]"
        >
          <form
            onSubmit={createCatalogItem}
            className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl"
          >
            <h3 id="quick-catalog-title" className="text-base font-bold text-slate-900">
              Crear {quickCreateEntity === "unidad" ? "unidad de medida" : quickCreateEntity}
            </h3>
            {quickCreateEntity === "subcategoria" && (
              <p className="mt-1 text-xs text-slate-500">
                Categoría: {categories.find((category) => category.id === Number(categoryId))?.nombre}
              </p>
            )}
            {quickCreateError && (
              <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
                {quickCreateError}
              </p>
            )}
            <label className="mt-4 block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Nombre</span>
              <input
                autoFocus
                required
                minLength={2}
                maxLength={120}
                value={quickCreateName}
                onChange={(event) => setQuickCreateName(event.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-[var(--orbix-brand)]"
              />
            </label>
            {quickCreateEntity === "unidad" && (
              <label className="mt-3 block">
                <span className="mb-1.5 block text-xs font-medium text-slate-600">Abreviatura (opcional)</span>
                <input
                  maxLength={12}
                  value={quickCreateAbbreviation}
                  onChange={(event) => setQuickCreateAbbreviation(event.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-[var(--orbix-brand)]"
                />
              </label>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={quickCreateSaving}
                onClick={() => setQuickCreateEntity(null)}
                className="h-9 rounded-md border border-slate-300 px-4 text-xs font-semibold text-slate-700 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={quickCreateSaving}
                className="h-9 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white disabled:opacity-50"
              >
                {quickCreateSaving ? "Guardando…" : "Crear"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

function QuickCatalogField({
  label,
  createLabel,
  onCreate,
  children,
}: {
  label: string;
  createLabel: string;
  onCreate: () => void;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-600">{label}</span>
        <button
          type="button"
          onClick={onCreate}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-900"
        >
          <CirclePlus size={13} /> {createLabel}
        </button>
      </div>
      {children}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  as = "input",
  children,
  ...props
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  as?: "input" | "select";
  children?: ReactNode;
  required?: boolean;
  maxLength?: number;
  min?: string;
  max?: string;
  step?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-slate-600">{label}</span>
      {as === "select" ? (
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
        >
          {children}
        </select>
      ) : (
        <input
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-[var(--orbix-brand)]"
          {...props}
        />
      )}
    </label>
  );
}

function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 accent-[var(--orbix-brand)]"
      />
      {label}
    </label>
  );
}
