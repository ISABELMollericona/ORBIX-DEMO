"use client";

import { useEffect, useState, type FormEvent, type ReactNode, useRef } from "react";
import { createPortal } from "react-dom";
import { Check, Package, X, ChevronLeft, ChevronRight } from "lucide-react";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { SearchSelect, type SelectOption } from "@/components/search-select";
import { toast } from "@/lib/notify";
import { BranchPrices } from "./branch-prices";

type Item = { id: number; nombre: string; estado: string };
type FormData = {
  categories: Item[];
  subcategories: Array<Item & { idCategoria: number }>;
  brands: Item[];
  units: Item[];
  sinCodes: Array<{ codigo: number; descripcion: string }>;
  branchPricesEnabled: boolean;
  product: null | {
    codigo: string | null;
    codigoBarras: string | null;
    nombre: string;
    nombreGenerico: string | null;
    presentacion: string | null;
    codigoProductoSin: number | null;
    idMarca: number | null;
    idSubcategoria: number | null;
    idCategoria: number | null;
    idUnidadMedida: number | null;
    controlInventario: boolean;
    favorito: boolean;
    soloCompra: boolean;
    mostrarEnTienda: boolean;
    precioCompra: number;
    precioVenta: number;
    updatedAt: string;
    margenUtilidad: number | null;
    cantMinInventario: number | null;
    cantMaxInventario: number | null;
    tiempoSinMovimiento: number | null;
    alertaCaducidadDias: number | null;
  };
};
type Quick = "marca" | "categoria" | "subcategoria";
type Tab = "general" | "precios" | "reglas";

const empty = {
  codigo: "", codigoBarras: "", nombre: "", nombreGenerico: "", presentacion: "", codigoProductoSin: "",
  idMarca: "", idCategoria: "", idSubcategoria: "", idUnidadMedida: "",
  controlInventario: false, favorito: false, soloCompra: false, mostrarEnTienda: true,
  precioCompra: "", margenUtilidad: "", precioVenta: "",
  cantMinInventario: "", cantMaxInventario: "", tiempoSinMovimiento: "", alertaCaducidadDias: "",
};
type Values = typeof empty;

const quickTexts: Record<Quick, [string, string]> = {
  marca: ["Agregar Marca", "Nombre de la Marca:"],
  categoria: ["Agregar Categoría", "Nombre de la Categoría:"],
  subcategoria: ["Agregar Subcategoría", "Nombre de la Subcategoría:"],
};
const tabs: Array<[Tab, string]> = [["general", "Información General"], ["precios", "Precios y Costos"], ["reglas", "Reglas y Parámetros"]];

const text = (value: string | number | null) => (value === null ? "" : String(value));
const number = (value: string) => (value.trim() === "" ? null : Number(value));

function toValues(data: FormData): Values {
  const product = data.product;
  if (!product) return empty;
  return {
    codigo: text(product.codigo),
    codigoBarras: text(product.codigoBarras),
    nombre: product.nombre,
    nombreGenerico: text(product.nombreGenerico),
    presentacion: text(product.presentacion),
    codigoProductoSin: text(product.codigoProductoSin),
    idMarca: text(product.idMarca),
    idCategoria: text(data.subcategories.find((item) => item.id === product.idSubcategoria)?.idCategoria ?? product.idCategoria),
    idSubcategoria: text(product.idSubcategoria),
    idUnidadMedida: text(product.idUnidadMedida),
    controlInventario: product.controlInventario,
    favorito: product.favorito,
    soloCompra: product.soloCompra,
    mostrarEnTienda: product.mostrarEnTienda,
    precioCompra: product.precioCompra.toFixed(2),
    margenUtilidad: product.margenUtilidad !== null
      ? product.margenUtilidad.toFixed(2)
      : product.precioCompra > 0 ? (((product.precioVenta - product.precioCompra) / product.precioCompra) * 100).toFixed(2) : "",
    precioVenta: product.precioVenta.toFixed(2),
    cantMinInventario: text(product.cantMinInventario),
    cantMaxInventario: text(product.cantMaxInventario),
    tiempoSinMovimiento: text(product.tiempoSinMovimiento),
    alertaCaducidadDias: text(product.alertaCaducidadDias),
  };
}

/** Formulario de producto de CHAVIX: el mismo para «Crear Producto» y «Editar Producto». */
export function ProductForm({ productId, onClose, onSaved }: { productId?: number; onClose: () => void; onSaved: () => void }) {
  const [data, setData] = useState<FormData | null>(null);
  const [values, setValues] = useState<Values>(empty);
  const [tab, setTab] = useState<Tab>("general");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [serverErrors, setServerErrors] = useState(false);
  const [invalid, setInvalid] = useState<string[]>([]);
  const [quick, setQuick] = useState<Quick | null>(null);
  // Teléfono y tablet: pasar de sección con botones o deslizando el dedo.
  const touch = useTouchLayout() !== "desktop";
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  // Precios por sucursal escritos y aún sin guardar: el «Guardar» del formulario también los guarda.
  const saveBranchPrices = useRef<(() => Promise<string>) | null>(null);
  const step = tabs.findIndex(([key]) => key === tab);
  const goStep = (offset: number) => setTab(tabs[Math.min(tabs.length - 1, Math.max(0, step + offset))][0]);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/productos/formulario${productId ? `?id=${productId}` : ""}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = (await response.json()) as FormData & { error?: string };
        if (!response.ok) throw new Error(result.error);
        setData(result);
        setValues(toValues(result));
      })
      .catch(() => {
        if (!controller.signal.aborted) setErrors(["Error al cargar los datos del producto."]);
      });
    return () => controller.abort();
  }, [productId]);

  function set<Key extends keyof Values>(key: Key, value: Values[Key]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  // Mismo cálculo que actualizarPreciosYMargen de CHAVIX.
  function setPrice(source: "precioCompra" | "margenUtilidad" | "precioVenta", value: string) {
    setValues((current) => {
      const next = { ...current, [source]: value };
      const purchase = Number(next.precioCompra) || 0;
      if (source === "margenUtilidad" || (source === "precioCompra" && next.margenUtilidad !== "")) {
        next.precioVenta = (purchase * (1 + (Number(next.margenUtilidad) || 0) / 100)).toFixed(2);
      } else if (next.precioVenta !== "") {
        next.margenUtilidad = purchase > 0 ? (((Number(next.precioVenta) - purchase) / purchase) * 100).toFixed(2) : "";
      }
      return next;
    });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!data || saving) return;
    const required: Array<[keyof Values, string]> = [
      ["codigo", "Código"],
      ["nombre", "Nombre Comercial"],
      ["precioCompra", "Precio de Compra"],
      ["margenUtilidad", "Margen de Utilidad"],
      ["precioVenta", "Precio de Venta"],
    ];
    // Con precio de compra 0 no hay margen que calcular: se guarda como 0.
    const noCost = values.precioCompra.trim() !== "" && Number(values.precioCompra) === 0;
    const missing = required.filter(([key]) => !String(values[key]).trim() && !(key === "margenUtilidad" && noCost));
    setServerErrors(false);
    if (missing.length) {
      setInvalid(missing.map(([key]) => key));
      setErrors(missing.map(([, label]) => `El campo '${label}' es obligatorio`));
      if (touch) setTab(missing[0][0] === "codigo" || missing[0][0] === "nombre" ? "general" : "precios");
      return;
    }
    if (!values.idMarca) {
      setInvalid(["idMarca"]);
      setErrors(["Debes seleccionar una Marca"]);
      if (touch) setTab("general");
      return;
    }
    setInvalid([]);
    setErrors([]);
    setSaving(true);
    try {
      const response = await fetch("/api/productos", {
        method: productId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(productId ? { productId, updatedAt: data.product?.updatedAt } : {}),
          codigo: values.codigo,
          codigoBarras: values.codigoBarras,
          nombre: values.nombre,
          nombreGenerico: values.nombreGenerico,
          presentacion: values.presentacion,
          codigoProductoSin: number(values.codigoProductoSin),
          idMarca: number(values.idMarca),
          idSubcategoria: number(values.idSubcategoria),
          idCategoria: number(values.idCategoria),
          idUnidadMedida: number(values.idUnidadMedida),
          controlInventario: values.controlInventario,
          favorito: values.favorito,
          soloCompra: values.soloCompra,
          mostrarEnTienda: values.mostrarEnTienda,
          precioCompra: number(values.precioCompra),
          margenUtilidad: number(values.margenUtilidad) ?? (noCost ? 0 : null),
          precioVenta: number(values.precioVenta),
          cantMinInventario: number(values.cantMinInventario),
          cantMaxInventario: number(values.cantMaxInventario),
          tiempoSinMovimiento: number(values.tiempoSinMovimiento),
          alertaCaducidadDias: number(values.alertaCaducidadDias),
        }),
      });
      const result = (await response.json()) as { error?: string; errors?: string[]; message?: string; offline?: boolean };
      if (!response.ok) {
        setServerErrors(Boolean(result.errors));
        setErrors(result.errors ?? [result.error || "Error al guardar el producto"]);
        return;
      }
      if (result.offline) {
        toast(result.message ?? "", "success");
        onClose();
        return;
      }
      const priceError = await saveBranchPrices.current?.();
      toast(productId ? "Producto actualizado correctamente" : "Producto guardado correctamente", "success");
      if (priceError) toast(`Los precios por sucursal no se guardaron: ${priceError}`, "error");
      onSaved();
      onClose();
    } catch {
      setErrors(["Error de conexión con el servidor. Inténtalo nuevamente."]);
    } finally {
      setSaving(false);
    }
  }

  function openQuick(entity: Quick) {
    if (entity === "subcategoria" && !values.idCategoria) {
      toast("Por favor, selecciona primero una categoría.", "warning");
      return;
    }
    setQuick(entity);
  }

  function quickCreated(entity: Quick, item: { id: number; nombre: string }) {
    const added = { id: item.id, nombre: item.nombre, estado: "ACTIVO" };
    setData((current) => {
      if (!current) return current;
      if (entity === "marca") return { ...current, brands: [...current.brands, added] };
      if (entity === "categoria") return { ...current, categories: [...current.categories, added] };
      return { ...current, subcategories: [...current.subcategories, { ...added, idCategoria: Number(values.idCategoria) }] };
    });
    if (entity === "marca") set("idMarca", String(item.id));
    else if (entity === "categoria") setValues((current) => ({ ...current, idCategoria: String(item.id), idSubcategoria: "" }));
    else set("idSubcategoria", String(item.id));
    setQuick(null);
  }

  // Solo registros activos, más el que el producto ya tiene aunque esté inactivo.
  const options = (items: Item[], current: string): SelectOption[] =>
    items
      .filter((item) => item.estado === "ACTIVO" || String(item.id) === current)
      .map((item) => ({ value: String(item.id), label: item.estado === "ACTIVO" ? item.nombre : `${item.nombre} (inactiva)` }));

  const input = (key: keyof Values) =>
    `h-10 w-full rounded-lg border px-3 text-sm outline-none focus:border-[var(--orbix-brand)] ${invalid.includes(key) ? "border-red-600" : "border-slate-300"}`;
  const required = <span className="text-red-600"> *</span>;

  const field = (key: keyof Values, label: string, props: { maxLength?: number; type?: "number"; min?: number; step?: string; mark?: boolean; full?: boolean } = {}) => {
    const { mark, full, ...rest } = props;
    return (
      <label className={`block ${full ? "sm:col-span-2" : ""}`}>
        <span className="mb-1 block text-xs font-semibold text-slate-700">{label}{mark && required}</span>
        <input {...rest} value={String(values[key])} onChange={(event) => set(key, event.target.value as never)} className={input(key)} />
      </label>
    );
  };

  const price = (key: "precioCompra" | "margenUtilidad" | "precioVenta", label: string, full = false) => (
    <label className={`block ${full ? "sm:col-span-2" : ""}`}>
      <span className="mb-1 block text-xs font-semibold text-slate-700">{label}{required}</span>
      <input type="number" step="any" min={0} value={values[key]} onChange={(event) => setPrice(key, event.target.value)} className={input(key)} />
    </label>
  );

  const check = (key: "controlInventario" | "favorito" | "soloCompra" | "mostrarEnTienda", label: string) => (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" checked={values[key]} onChange={(event) => set(key, event.target.checked)} className="size-4 accent-[var(--orbix-brand)]" />
      {label}
    </label>
  );

  const stepper = (key: "cantMinInventario" | "cantMaxInventario" | "tiempoSinMovimiento" | "alertaCaducidadDias", label: string, help: string) => {
    if (!touch) return field(key, label, { type: "number", min: 0 });
    const move = (offset: number) => set(key, String(Math.max(0, (Number(values[key]) || 0) + offset)));
    return (
      <div className="gb-stepper">
        <label htmlFor={`product-${key}`} className="block text-sm font-semibold text-slate-800">{label}</label>
        <p id={`product-${key}-help`} className="mb-1.5 text-xs text-slate-500">{help}</p>
        <div className="flex gap-2">
          <button type="button" aria-label={`Restar a ${label}`} onClick={() => move(-1)} className="gb-step">−</button>
          <input id={`product-${key}`} aria-describedby={`product-${key}-help`} type="number" inputMode="numeric" min={0} placeholder="0" value={String(values[key])} onFocus={(event) => event.target.select()} onChange={(event) => set(key, event.target.value as never)} className={`${input(key)} min-w-0 flex-1 text-center`} />
          <button type="button" aria-label={`Sumar a ${label}`} onClick={() => move(1)} className="gb-step">+</button>
        </div>
      </div>
    );
  };

  const picker = (label: ReactNode, control: ReactNode, quickEntity?: Quick) => (
    <div className="min-w-0">
      <span className="mb-1 block text-xs font-semibold text-slate-700">{label}</span>
      <div className="flex gap-1">
        {control}
        {quickEntity && (
          <button type="button" aria-label={quickTexts[quickEntity][0]} onClick={() => openQuick(quickEntity)} className="h-10 w-10 shrink-0 rounded-lg bg-[var(--orbix-brand)] text-lg font-bold text-white">+</button>
        )}
      </div>
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-form-title"
      onKeyDown={(event) => { if (event.key === "Escape" && !quick) onClose(); }}
      className="orbix-modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3"
    >
      <section className="orbix-modal gb-product-form flex max-h-[90vh] w-full max-w-[780px] flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <header className="flex shrink-0 items-center justify-between bg-[var(--orbix-brand)] px-5 py-3.5 text-white">
          <h2 id="product-form-title" className="flex items-center gap-2 text-base font-bold">
            <Package size={18} /> {productId ? "Editar Producto" : "Crear Producto"}
          </h2>
          <button type="button" aria-label="Cerrar" onClick={onClose} className="rounded-md p-1 hover:bg-white/15"><X size={20} /></button>
        </header>
        <div role="tablist" className="gb-tabs flex shrink-0 border-b-2 border-slate-200 bg-slate-50 px-3">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              data-step={tabs.findIndex(([item]) => item === key) + 1}
              className={`-mb-0.5 border-b-2 px-4 py-2.5 text-sm font-semibold ${tab === key ? "border-[var(--orbix-brand)] text-[var(--orbix-brand)]" : "border-transparent text-slate-500"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <form noValidate onSubmit={save} className="flex min-h-0 flex-1 flex-col">
          <div
            className="min-h-[340px] flex-1 overflow-y-auto px-5 py-4"
            onTouchStart={(event) => { swipeStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; }}
            onTouchEnd={(event) => {
              const start = swipeStart.current;
              swipeStart.current = null;
              if (!touch || !start) return;
              const x = event.changedTouches[0].clientX - start.x;
              const y = event.changedTouches[0].clientY - start.y;
              // Solo un gesto claramente horizontal, para no estorbar el desplazamiento.
              if (Math.abs(x) > 70 && Math.abs(x) > Math.abs(y) * 2) goStep(x < 0 ? 1 : -1);
            }}
          >
            {!data ? (
              !errors.length && <p className="text-sm text-slate-500">Cargando datos del producto...</p>
            ) : tab === "general" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {field("codigo", "Código", { maxLength: Math.max(25, data.product?.codigo?.length ?? 0), mark: true })}
                {field("codigoBarras", "Código de Barras", { maxLength: Math.max(45, data.product?.codigoBarras?.length ?? 0) })}
                {field("nombre", "Nombre Comercial", { maxLength: 255, mark: true, full: true })}
                {field("nombreGenerico", "Nombre Genérico", { maxLength: 255, full: true })}
                {field("presentacion", "Presentación", { maxLength: 255, full: true })}
                <div className="sm:col-span-2">
                  {data.sinCodes.length
                    ? picker("Código de Producto SIN (Impuestos)", (
                      <SearchSelect
                        label="Código de Producto SIN (Impuestos)"
                        placeholder="Seleccione... (escribe para buscar por nombre o código)"
                        value={values.codigoProductoSin}
                        onChange={(value) => set("codigoProductoSin", value)}
                        options={data.sinCodes.map((item) => ({ value: String(item.codigo), label: `${item.codigo} — ${item.descripcion.trim()}` }))}
                      />
                    ))
                    // Sin catálogo SIN sincronizado no habría nada que elegir: se escribe el número.
                    : field("codigoProductoSin", "Código de Producto SIN (Impuestos)", { type: "number", min: 1, step: "1" })}
                </div>
                {picker(<>Marca{required}</>, (
                  <SearchSelect label="Marca" invalid={invalid.includes("idMarca")} value={values.idMarca} onChange={(value) => set("idMarca", value)} options={options(data.brands, values.idMarca)} />
                ), "marca")}
                {picker("Categoría", (
                  <SearchSelect label="Categoría" value={values.idCategoria} onChange={(value) => setValues((current) => ({ ...current, idCategoria: value, idSubcategoria: "" }))} options={options(data.categories, values.idCategoria)} />
                ), "categoria")}
                {picker("Sub Categoría", (
                  <SearchSelect
                    label="Sub Categoría"
                    placeholder={values.idCategoria ? "Buscar..." : "Seleccione una categoría primero"}
                    value={values.idSubcategoria}
                    onChange={(value) => set("idSubcategoria", value)}
                    options={options(data.subcategories.filter((item) => String(item.idCategoria) === values.idCategoria), values.idSubcategoria)}
                  />
                ), "subcategoria")}
                {picker("Unidad de Medida", (
                  <SearchSelect label="Unidad de Medida" value={values.idUnidadMedida} onChange={(value) => set("idUnidadMedida", value)} options={options(data.units, values.idUnidadMedida)} />
                ))}
                <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1 sm:col-span-2">
                  {check("controlInventario", "Control Inventario")}
                  {check("favorito", "Favorito")}
                  {check("soloCompra", "Solo Compra")}
                  {check("mostrarEnTienda", "Mostrar en Tienda")}
                </div>
              </div>
            ) : tab === "precios" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {price("precioCompra", "Precio de Compra")}
                {price("margenUtilidad", "Margen de Utilidad (%)")}
                {price("precioVenta", "Precio de Venta Final", true)}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {stepper("cantMinInventario", "Stock Mínimo", "Avisa cuando quede poca cantidad.")}
                {stepper("cantMaxInventario", "Stock Máximo", "La cantidad más alta que conviene tener.")}
                {stepper("tiempoSinMovimiento", "Tiempo sin Movimiento (días)", "Avisa si no se vende en estos días.")}
                {stepper("alertaCaducidadDias", "Alerta Caducidad (días)", "Avisa estos días antes de vencer.")}
              </div>
            )}
            {/* Siempre montado: cambiar de pestaña no borra lo escrito. */}
            {data?.branchPricesEnabled && (
              <div hidden={tab !== "precios"}><BranchPrices productId={productId} pending={saveBranchPrices} /></div>
            )}
            {errors.length > 0 && (
              <div role="alert" className="mt-3 text-sm text-red-600">
                {serverErrors && <p>Revisa los datos:</p>}
                {errors.map((message) => <p key={message}>{message}</p>)}
              </div>
            )}
          </div>
          {touch && (
            <div className="gb-steps">
              <button type="button" disabled={step === 0} onClick={() => goStep(-1)}><ChevronLeft size={18} aria-hidden="true" /> Atrás</button>
              <span aria-live="polite">{step + 1} de {tabs.length}</span>
              <button type="button" disabled={step === tabs.length - 1} onClick={() => goStep(1)}>Siguiente <ChevronRight size={18} aria-hidden="true" /></button>
            </div>
          )}
          <footer className="orbix-modal-actions flex shrink-0 gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
            <button type="submit" disabled={!data || saving} className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-700 px-5 text-sm font-semibold text-white disabled:opacity-50">
              <Check size={15} /> {saving ? "Guardando..." : "Guardar"}
            </button>
            <button type="button" onClick={onClose} className="h-10 rounded-md bg-slate-500 px-5 text-sm font-semibold text-white">Cancelar</button>
          </footer>
        </form>
      </section>
      {quick && (
        <QuickAdd entity={quick} categoryId={Number(values.idCategoria)} onClose={() => setQuick(null)} onCreated={(item) => quickCreated(quick, item)} />
      )}
    </div>,
    document.body,
  );
}

function QuickAdd({
  entity,
  categoryId,
  onClose,
  onCreated,
}: {
  entity: Quick;
  categoryId: number;
  onClose: () => void;
  onCreated: (item: { id: number; nombre: string }) => void;
}) {
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setMessage("Por favor, ingresa un nombre.");
      return;
    }
    setSaving(true);
    setMessage("Guardando...");
    try {
      const response = await fetch("/api/catalogos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity, nombre: name.trim(), ...(entity === "subcategoria" ? { categoriaId: categoryId } : {}) }),
      });
      const result = (await response.json()) as { error?: string; item?: { id: number; nombre: string } };
      if (!response.ok || !result.item) throw new Error(result.error || "Error al guardar");
      toast("¡Elemento agregado exitosamente!", "success");
      onCreated(result.item);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Error de conexión con el servidor");
      setSaving(false);
    }
  }

  return (
    <div className="orbix-modal-overlay fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-3" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form onSubmit={submit} onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }} className="orbix-modal gb-quick orbix-modal-scroll w-full max-w-md rounded-xl bg-white p-5 shadow-2xl">
        <h3 className="mb-3 text-base font-bold text-slate-900">{quickTexts[entity][0]}</h3>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-slate-700">{quickTexts[entity][1]}</span>
          <input autoFocus maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="Ingrese el nombre" className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
        </label>
        {message && <p role="status" className="mt-2 text-sm text-slate-600">{message}</p>}
        <div className="orbix-modal-actions mt-4 flex justify-end gap-2">
          <button type="submit" disabled={saving} className="h-9 rounded-md bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white disabled:opacity-50">Guardar</button>
          <button type="button" onClick={onClose} className="h-9 rounded-md border border-slate-300 px-4 text-sm font-semibold text-slate-700">Cancelar</button>
        </div>
      </form>
    </div>
  );
}
