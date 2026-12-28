"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Download, Package, Plus, Printer, Save, X } from "lucide-react";
import { BranchViewSelect } from "@/components/branch-view-select";
import { inventoryToolbarLinks, useInventoryProductMenu } from "@/components/inventory-product-menu";
import { ModuleToolbar } from "@/components/module-toolbar";
import { PrintPreview, tableReportHtml } from "@/components/print-preview";
import { toast } from "@/lib/notify";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { GeQty, GeTabs, type GeTab } from "../touch-lines";
import { BotonesExportar } from "@/components/exportar";
import { exportXlsxTables } from "@/lib/export-xlsx";

// Pantalla "Ingresos de Inventario", igual a inventario/ingresos de CHAVIX.

type LotOption = { id: number; numeroLote: string; vencimiento: string; cantidad: number };
type Product = {
  id: number;
  nombre: string;
  marca: string;
  codigoBarras: string;
  codigo: string;
  ubicacion: string;
  minimo: number;
  precioVenta: number;
  existencia: number;
  lotes: LotOption[];
};
type Line = {
  productId: number;
  nombre: string;
  cantidad: number;
  precio: number;
  lote: string;
  vencimiento: string;
  existencia: number;
  lotes: LotOption[];
};
type Movement = {
  id: number;
  motivo: string | null;
  cantidad: number;
  observacion: string | null;
  documentoReferencia: string | null;
  createdAt: string;
  fechaDocumento: string | null;
  tipoCambio: number | null;
  idProducto: number;
  numeroLote: string | null;
  fechaVencimientoLote: string | null;
  producto: { nombre: string; precioVenta: number };
};

const reasons = [
  ["ajuste", "Ajuste"],
  ["devolucion_proveedor", "Devolución"],
  ["donacion", "Donación"],
  ["merma", "Merma"],
] as const;

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());
const monthRange = () => {
  const [year, month] = today().split("-").map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prefix = `${year}-${String(month).padStart(2, "0")}`;
  return { from: `${prefix}-01`, to: `${prefix}-${last}` };
};
const shortDate = (value: string) => new Date(value).toLocaleDateString("es-BO", { timeZone: "America/La_Paz" });

const field = "h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800";
const th = "px-3 py-2 text-left text-xs font-semibold";
const td = "px-3 py-2 text-sm text-slate-700";

export function IncomeWorkspace() {
  const layout = useTouchLayout();
  const touch = layout !== "desktop";
  const mobile = layout === "mobile";
  const [mtab, setMtab] = useState<GeTab>("lineas");
  const [products, setProducts] = useState<Product[]>([]);
  const [branches, setBranches] = useState<{ id: number; nombre: string }[]>([]);
  const [view, setView] = useState("");
  const [company, setCompany] = useState("ORBIX");
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [error, setError] = useState("");

  const [reason, setReason] = useState("ajuste");
  const [date, setDate] = useState(today);
  // El de Configuraciones; al abrir un ingreso se muestra el que se guardó con él.
  const [configuredRate, setConfiguredRate] = useState(1);
  const [savedRate, setSavedRate] = useState<number | null>(null);
  const rate = savedRate ?? configuredRate;
  const [documentNumber, setDocumentNumber] = useState("");
  const [note, setNote] = useState("");
  const [barcode, setBarcode] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [viewingId, setViewingId] = useState<number | null>(null);
  const [nextNumber, setNextNumber] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  const [panel, setPanel] = useState(true);
  const [tab, setTab] = useState<"productos" | "ingresos">("productos");
  const [filter, setFilter] = useState(() => ({ reason: "", ...monthRange() }));
  const [column, setColumn] = useState("");
  const [search, setSearch] = useState("");
  const [history, setHistory] = useState<Movement[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const barcodeRef = useRef<HTMLInputElement>(null);
  const [collapsed, setCollapsed] = useState(false);

  const loadProducts = useCallback(async () => {
    try {
      const response = await fetch("/api/inventario/movimientos?tipo=INGRESO&vista=productos", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Error al cargar productos");
      setProducts(result.products ?? []);
      setBranches(result.branches ?? []);
      setCompany(result.company ?? "ORBIX");
      setConfiguredRate(Number(result.tipoCambio ?? 1));
      setNextNumber(result.nextNumber ?? null);
      setView((current) => current || String(result.selectedBranchId ?? ""));
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Error al cargar productos");
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    const query = new URLSearchParams({ tipo: "INGRESO", ver: view, desde: filter.from, hasta: filter.to, motivo: filter.reason });
    try {
      const response = await fetch(`/api/inventario/movimientos?${query}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Error al cargar ingresos");
      setHistory(result.movements ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Error al cargar ingresos");
    } finally {
      setLoadingHistory(false);
    }
  }, [filter, view]);

  const productMenu = useInventoryProductMenu(() => void loadProducts());

  useEffect(() => {
    const timer = window.setTimeout(() => void loadProducts(), 0);
    return () => window.clearTimeout(timer);
  }, [loadProducts]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadHistory(), 0);
    return () => window.clearTimeout(timer);
  }, [loadHistory]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "F9") {
        event.preventDefault();
        barcodeRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function reset() {
    setReason("ajuste");
    setDate(today());
    setSavedRate(null);
    setDocumentNumber("");
    setNote("");
    setBarcode("");
    setLines([]);
    setViewingId(null);
  }

  function addProduct(product: Product) {
    const base = viewingId ? [] : lines;
    if (viewingId) setViewingId(null);
    const existing = base.find((line) => line.productId === product.id);
    if (existing) {
      setLines(base.map((line) => (line === existing ? { ...line, cantidad: line.cantidad + 1 } : line)));
      toast("Producto actualizado. Cantidad incrementada en 1.", "info");
      return;
    }
    setLines([...base, {
      productId: product.id,
      nombre: product.nombre,
      cantidad: 1,
      precio: product.precioVenta,
      lote: "",
      vencimiento: "",
      existencia: product.existencia,
      lotes: product.lotes,
    }]);
  }

  function updateLine(index: number, changes: Partial<Line>) {
    setLines((current) => current.map((line, position) => (position === index ? { ...line, ...changes } : line)));
  }

  function scan() {
    const code = barcode.trim().toLowerCase();
    if (!code) return;
    const product = products.find((item) => item.codigoBarras.toLowerCase() === code);
    if (!product) return toast(`Producto no encontrado con código: ${barcode}`, "error");
    addProduct(product);
    setBarcode("");
  }

  async function save() {
    if (saving) return;
    if (viewingId) return toast("La edición de ingresos está temporalmente deshabilitada; registre un ajuste.", "warning");
    if (lines.length === 0) return toast("Agrega al menos un producto a la tabla", "warning");
    if (lines.some((line) => !(line.cantidad > 0))) return toast("Verifica que todos los productos tengan cantidad válida", "warning");
    const payload = lines.map((line) => ({
      productId: line.productId,
      cantidad: line.cantidad,
      vencimiento: line.vencimiento || null,
      numeroLote: line.lote || documentNumber.trim() || null,
    }));
    if (payload.some((line) => !line.vencimiento || !line.numeroLote)) {
      return toast('Todo ingreso requiere lote: elija un lote existente o indique el número de lote en "Nro. Documento", y ponga la fecha de vencimiento de cada producto.', "warning");
    }
    setSaving(true);
    try {
      const response = await fetch("/api/inventario/movimientos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo: "INGRESO", motivo: reason, documento: documentNumber, observacion: note, fecha: date || null, tipoCambio: rate, lineas: payload }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Error HTTP ${response.status}`);
      toast(result.offline ? result.message : `¡Éxito! Se guardaron los ${payload.length} productos correctamente`, "success");
      reset();
      if (!result.offline) await Promise.all([loadProducts(), loadHistory()]);
    } catch (saveError) {
      toast(`No se pudo guardar el ingreso.\n\n${saveError instanceof Error ? saveError.message : "Error desconocido"}`, "error");
    } finally {
      setSaving(false);
    }
  }

  async function openMovement(id: number) {
    const response = await fetch(`/api/inventario/movimientos?tipo=INGRESO&ver=${view}&id=${id}`, { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) return toast("Error al cargar los detalles del ingreso", "error");
    const movements = result.movements as Movement[];
    const first = movements[0];
    setViewingId(first.id);
    setReason(first.motivo ?? "ajuste");
    setDate(first.fechaDocumento ?? new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date(first.createdAt)));
    setSavedRate(first.tipoCambio);
    setNote(first.observacion ?? "");
    setDocumentNumber(first.documentoReferencia ?? "");
    setLines(movements.map((movement) => ({
      productId: movement.idProducto,
      nombre: movement.producto.nombre,
      cantidad: movement.cantidad,
      precio: movement.producto.precioVenta,
      lote: movement.numeroLote ?? "",
      vencimiento: movement.fechaVencimientoLote?.slice(0, 10) ?? "",
      existencia: products.find((product) => product.id === movement.idProducto)?.existencia ?? 0,
      lotes: [],
    })));
  }

  const totalQuantity = lines.reduce((sum, line) => sum + (line.cantidad || 0), 0);
  const totalPrice = lines.reduce((sum, line) => sum + (line.cantidad || 0) * line.precio, 0);
  const reasonLabel = (value: string | null) => reasons.find(([code]) => code === value)?.[1] ?? value ?? "Ingreso";

  function print() {
    if (lines.length === 0) return toast("No hay productos en el ingreso para imprimir.", "warning");
    setPreview(tableReportHtml({
      company,
      title: "Ingreso de Inventario",
      headers: ["Producto", "Cantidad", "Precio Venta", "Vencimiento", "Existencia"],
      rows: lines.map((line) => [line.nombre, line.cantidad, line.precio.toFixed(2), line.vencimiento || "-", line.existencia]),
      summary: [
        ["Motivo", reasonLabel(reason)],
        ["Nro. Documento", documentNumber || "-"],
        ["Fecha", date],
        ["Observación", note || "-"],
        ["Total Cantidad", String(totalQuantity)],
        ["Total Precio Venta", `Bs ${totalPrice.toFixed(2)}`],
      ],
    }));
  }

  function exportDocument() {
    if (lines.length === 0) return toast("No hay productos en el ingreso para exportar.", "warning");
    void exportXlsxTables([{ headers: ["Producto", "Cantidad", "Precio Venta", "Vencimiento", "Existencia"], rows: lines.map((line) => [line.nombre, line.cantidad, line.precio.toFixed(2), line.vencimiento || "-", line.existencia]) }], "ingreso-de-inventario", "Ingreso", [["Motivo", reasonLabel(reason)], ["Nro. Documento", documentNumber || "-"], ["Fecha", date], ["Observación", note || "-"], ["Total Cantidad", totalQuantity.toFixed(2)], ["Total Precio Venta", totalPrice.toFixed(2)]]);
  }

  const term = search.trim().toLowerCase();
  const matches = (values: Record<string, string>) =>
    !term || (column && !mobile ? [values[column] ?? ""] : Object.values(values)).some((value) => value.toLowerCase().includes(term));
  const shownProducts = products.filter((product) =>
    matches({ nombre: product.nombre, marca: product.marca, codigo: product.codigoBarras }));
  const shownHistory = history.filter((movement) =>
    matches({ motivo: reasonLabel(movement.motivo), fecha: shortDate(movement.fechaDocumento ? `${movement.fechaDocumento}T12:00:00Z` : movement.createdAt), glosa: movement.observacion ?? "" }));

  return (
    <div className={`space-y-3 ${touch ? "ge-ws" : ""}`} {...(mobile ? { "data-ge-mtab": mtab } : {})}>
      <div className={`flex flex-wrap items-center gap-3 ${touch ? "justify-between" : "justify-end"}`}>
        {touch && <h1 className="text-2xl font-semibold text-slate-950">Ingresos de Inventario</h1>}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {!collapsed && branches.length > 1 && <BranchViewSelect branches={branches} value={view} onChange={setView} />}
          <ModuleToolbar links={inventoryToolbarLinks} collapsed={collapsed} onToggleCollapse={() => setCollapsed((value) => !value)} collapseLabel="filtros de inventario" />
        </div>
      </div>
      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}

      {mobile && (
        <GeTabs
          value={mtab}
          count={lines.length}
          onChange={(next) => {
            setMtab(next);
            if (next === "buscar") { setTab("productos"); setColumn(""); setSearch(""); }
            if (next === "historial") { setTab("ingresos"); setColumn(""); setSearch(""); }
          }}
        />
      )}
      <div className={`flex flex-col gap-3 xl:h-[calc(100vh-210px)] xl:min-h-[540px] xl:flex-row ${touch ? "ge-main" : ""}`}>
        <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-3 py-2">
            <span className="rounded bg-emerald-700 px-2 py-1 text-xs font-bold text-white">IN{viewingId ?? nextNumber ?? ""}</span>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              Motivo Ingreso: *
              <select value={reason} onChange={(event) => setReason(event.target.value)} className={field}>
                {reasons.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              Fecha:
              <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className={field} />
            </label>
            <label className="ml-auto flex items-center gap-2 text-xs font-medium text-slate-600">
              T.C.:
              <input value={rate.toFixed(2)} readOnly className={`${field} w-20 bg-slate-100`} />
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              Ocultar panel
              <input type="checkbox" role="switch" checked={panel} onChange={(event) => setPanel(event.target.checked)} />
            </label>
          </div>
          <div className="flex flex-wrap gap-3 border-b border-slate-200 px-3 py-2">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              Nro. Documento
              <input value={documentNumber} onChange={(event) => setDocumentNumber(event.target.value)} maxLength={100} className={`${field} w-32`} />
            </label>
            <label className="flex min-w-60 flex-1 items-center gap-2 text-xs font-medium text-slate-600">
              Glosa / Observación:
              <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} placeholder="Observación del ingreso" className={`${field} flex-1`} />
            </label>
          </div>
          <div className="border-b border-slate-200 px-3 py-2">
            <input
              ref={barcodeRef}
              value={barcode}
              onChange={(event) => setBarcode(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") scan(); }}
              placeholder="Código de barras... (F9)"
              aria-label="Código de barras"
              autoComplete="off"
              className={`${field} w-full`}
            />
          </div>
          <div className={`min-h-[220px] flex-1 overflow-auto ${touch ? "ge-lines-table" : ""}`}>
            <table className="w-full min-w-[720px]">
              <thead className="sticky top-0 bg-emerald-700 text-white">
                <tr>
                  <th className={th} />
                  <th className={th}>Nombre Comercial</th>
                  <th className={th}>Cantidad *</th>
                  <th className={th}>Precio T.Venta</th>
                  <th className={th}>Lote</th>
                  <th className={th}>Vencimiento</th>
                  <th className={th}>Existencia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.map((line, index) => (
                  <tr key={line.productId} onContextMenu={(event) => productMenu.open(event, products.find((product) => product.id === line.productId))}>
                    <td className={td}>
                      <button type="button" title="Clic para remover" aria-label={`Quitar ${line.nombre}`} onClick={() => setLines(lines.filter((_, position) => position !== index))} className="text-rose-600">
                        <X size={15} />
                      </button>
                    </td>
                    <td className={`${td} font-semibold`}>{line.nombre}</td>
                    <td className={td}>
                      <input type="number" min={1} step={1} value={line.cantidad || ""} aria-label={`Cantidad de ${line.nombre}`} onChange={(event) => updateLine(index, { cantidad: Math.trunc(Number(event.target.value)) })} className={`${field} w-20`} />
                    </td>
                    <td className={td}>{line.precio ? `Bs. ${line.precio.toFixed(2)}` : "-"}</td>
                    <td className={td}>
                      <select
                        value={line.lotes.some((lot) => lot.numeroLote === line.lote) ? line.lote : ""}
                        aria-label={`Lote de ${line.nombre}`}
                        onChange={(event) => {
                          const lot = line.lotes.find((item) => item.numeroLote === event.target.value);
                          updateLine(index, { lote: lot?.numeroLote ?? "", vencimiento: lot?.vencimiento ?? "" });
                        }}
                        className={`${field} max-w-48 text-xs`}
                      >
                        <option value="">{viewingId && line.lote ? line.lote : "Nuevo (Nro. Documento)"}</option>
                        {line.lotes.map((lot) => (
                          <option key={lot.id} value={lot.numeroLote}>{`${lot.numeroLote} · vence ${lot.vencimiento || "-"} · ${lot.cantidad} uds`}</option>
                        ))}
                      </select>
                    </td>
                    <td className={td}>
                      <input type="date" value={line.vencimiento} readOnly={!!line.lote} aria-label={`Vencimiento de ${line.nombre}`} onChange={(event) => updateLine(index, { vencimiento: event.target.value })} className={`${field} ${line.lote ? "bg-slate-100" : ""}`} />
                    </td>
                    <td className={td}>{line.existencia}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {touch && (
            <div className="ge-cards">
              {lines.length === 0 && <p className="ge-empty">{mobile ? "Aún no hay productos. Toca «Buscar producto» para agregarlos." : "Aún no hay productos. Elígelos en la lista de la derecha."}</p>}
              {lines.map((line, index) => (
                <article key={line.productId} className="ge-card" onContextMenu={(event) => productMenu.open(event, products.find((product) => product.id === line.productId))}>
                  <header>
                    <strong>{line.nombre}</strong>
                    <button type="button" aria-label={`Quitar ${line.nombre}`} onClick={() => setLines(lines.filter((_, position) => position !== index))}><X size={18} /></button>
                  </header>
                  <div className="ge-card-grid">
                    <div><span>Cantidad *</span><GeQty value={line.cantidad} label={`Cantidad de ${line.nombre}`} onChange={(next) => updateLine(index, { cantidad: next })} /></div>
                    <div><span>Precio T.Venta</span><b>{line.precio ? `Bs. ${line.precio.toFixed(2)}` : "-"}</b></div>
                    <div className="ge-wide">
                      <span>Lote</span>
                      <select
                        value={line.lotes.some((lot) => lot.numeroLote === line.lote) ? line.lote : ""}
                        aria-label={`Lote de ${line.nombre}`}
                        onChange={(event) => {
                          const lot = line.lotes.find((item) => item.numeroLote === event.target.value);
                          updateLine(index, { lote: lot?.numeroLote ?? "", vencimiento: lot?.vencimiento ?? "" });
                        }}
                      >
                        <option value="">{viewingId && line.lote ? line.lote : "Nuevo (Nro. Documento)"}</option>
                        {line.lotes.map((lot) => (
                          <option key={lot.id} value={lot.numeroLote}>{`${lot.numeroLote} · vence ${lot.vencimiento || "-"} · ${lot.cantidad} uds`}</option>
                        ))}
                      </select>
                    </div>
                    <div className="ge-wide"><span>Vencimiento</span><input type="date" value={line.vencimiento} readOnly={!!line.lote} aria-label={`Vencimiento de ${line.nombre}`} onChange={(event) => updateLine(index, { vencimiento: event.target.value })} /></div>
                    <div><span>Existencia</span><b>{line.existencia}</b></div>
                  </div>
                </article>
              ))}
            </div>
          )}
          <div className={`flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-3 py-2 ${touch ? "ge-foot" : ""}`}>
            <div className="flex gap-5 text-sm text-slate-700">
              <span><strong>Cantidad:</strong> {totalQuantity.toFixed(2)}</span>
              <span><strong>Precio Venta:</strong> {totalPrice.toFixed(2)}</span>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={reset} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-600 px-4 text-sm font-semibold text-white"><Plus size={15} /> Nuevo</button>
              <button type="button" onClick={print} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-sm font-semibold text-white"><Printer size={15} /> Imprimir</button>
              <button type="button" onClick={exportDocument} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700"><Download size={15} /> Excel</button>
              <button type="button" onClick={() => void save()} disabled={saving} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50"><Save size={15} /> {saving ? "Guardando..." : "Guardar"}</button>
            </div>
          </div>
        </section>

        {(panel || mobile) && (
          <aside className="flex min-h-[320px] min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white xl:w-[38%] xl:flex-none">
            <div className="grid grid-cols-2 border-b border-slate-200">
              {([["productos", "Productos", Package], ["ingresos", "Ingresos", Download]] as const).map(([key, label, Icon]) => (
                <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setTab(key); setColumn(""); setSearch(""); }} className={`inline-flex h-10 items-center justify-center gap-1.5 text-sm font-semibold ${tab === key ? "bg-emerald-700 text-white" : "text-slate-600"}`}>
                  <Icon size={15} /> {label}
                </button>
              ))}
            </div>
            <div className="space-y-2 border-b border-slate-200 p-2">
              {tab === "ingresos" && (
                <div className="grid grid-cols-3 gap-2">
                  <label className="text-xs font-medium text-slate-600">
                    Motivo Ingreso:
                    <select value={filter.reason} onChange={(event) => setFilter({ ...filter, reason: event.target.value })} className={`${field} w-full text-xs`}>
                      <option value="">Todos los motivos</option>
                      {["donacion", "ajuste", "merma", "devolucion_proveedor"].map((code) => <option key={code} value={code}>{reasonLabel(code)}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-medium text-slate-600">
                    Fecha inicial:
                    <input type="date" value={filter.from} onChange={(event) => setFilter({ ...filter, from: event.target.value })} className={`${field} w-full text-xs`} />
                  </label>
                  <label className="text-xs font-medium text-slate-600">
                    Fecha final:
                    <input type="date" value={filter.to} onChange={(event) => setFilter({ ...filter, to: event.target.value })} className={`${field} w-full text-xs`} />
                  </label>
                </div>
              )}
              {tab === "ingresos" && (
                <BotonesExportar className="justify-end" informe={() => ({
                  title: "Historial de ingresos",
                  tables: [{ headers: ["Motivo", "Fecha", "Observación", "Cantidad"], rows: shownHistory.map((movement) => [reasonLabel(movement.motivo), shortDate(movement.fechaDocumento ? `${movement.fechaDocumento}T12:00:00Z` : movement.createdAt), movement.observacion ?? "", movement.cantidad]) }],
                  summary: [["Motivo", filter.reason ? reasonLabel(filter.reason) : "Todos"], ["Desde", filter.from || "-"], ["Hasta", filter.to || "-"], ...(term ? [["Búsqueda", search.trim()] as [string, string]] : [])],
                })} />
              )}
              <div className="flex gap-2">
                {!mobile && (
                  <select value={column} onChange={(event) => setColumn(event.target.value)} aria-label="Columna de búsqueda" className={`${field} max-w-52 text-xs`}>
                    <option value="">Selecciona la columna que deseas buscar</option>
                    {(tab === "productos"
                      ? [["nombre", "Nombre Comercial"], ["marca", "Marca"], ["codigo", "Código de Barras"]]
                      : [["motivo", "Motivo"], ["fecha", "Fecha"], ["glosa", "Glosa"]]
                    ).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                )}
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={mobile ? (tab === "productos" ? "Buscar por nombre, marca o código" : "Buscar por motivo, fecha o glosa") : "Buscar"} className={`${field} min-w-0 flex-1`} />
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              {tab === "productos" ? (
                <table className="w-full">
                  <thead className="sticky top-0 bg-slate-100 text-slate-600">
                    <tr><th className={th}>Nombre Comercial</th><th className={th}>Marca</th><th className={th}>Código de Barras</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {shownProducts.slice(0, 300).map((product) => (
                      <tr key={product.id} tabIndex={0} onContextMenu={(event) => productMenu.open(event, product)} onClick={() => addProduct(product)} onKeyDown={(event) => { if (event.key === "Enter") addProduct(product); }} className="cursor-pointer hover:bg-emerald-50">
                        <td className={td}>{product.nombre}</td>
                        <td className={td}>{product.marca || "-"}</td>
                        <td className={td}>{product.codigoBarras || "-"}</td>
                      </tr>
                    ))}
                    {shownProducts.length === 0 && (
                      <tr><td colSpan={3} className="px-3 py-6 text-center text-sm text-slate-400">{loadingProducts ? "Cargando productos..." : products.length ? "Sin resultados" : "Sin productos registrados"}</td></tr>
                    )}
                  </tbody>
                </table>
              ) : (
                <table className="w-full">
                  <thead className="sticky top-0 bg-slate-100 text-slate-600">
                    <tr><th className={th}>Motivo</th><th className={th}>Fecha</th><th className={th}>Observación</th><th className={th}>Cantidad</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {shownHistory.map((movement) => (
                      <tr key={movement.id} tabIndex={0} {...(mobile ? { onClick: () => { void openMovement(movement.id); setMtab("lineas"); } } : {})} onContextMenu={(event) => productMenu.open(event, products.find((product) => product.id === movement.idProducto))} title="Doble clic para ver el detalle" onDoubleClick={() => void openMovement(movement.id)} onKeyDown={(event) => { if (event.key === "Enter") void openMovement(movement.id); }} className="cursor-pointer hover:bg-emerald-50">
                        <td className={td}>{reasonLabel(movement.motivo)}</td>
                        <td className={td}>{shortDate(movement.fechaDocumento ? `${movement.fechaDocumento}T12:00:00Z` : movement.createdAt)}</td>
                        <td className={`${td} max-w-40 truncate`} title={movement.observacion ?? ""}>{movement.observacion || "-"}</td>
                        <td className={td}>{movement.cantidad}</td>
                      </tr>
                    ))}
                    {shownHistory.length === 0 && (
                      <tr><td colSpan={4} className="px-3 py-6 text-center text-sm text-slate-400">{loadingHistory ? "Cargando ingresos..." : history.length ? "No hay coincidencias" : "Sin registros"}</td></tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </aside>
        )}
      </div>
      <nav aria-label="Accesos de inventario" className="flex flex-wrap gap-3">
        <Link href="/inventario" className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Existencias y ajustes</Link>
        <Link href="/compras" className="inline-flex h-10 items-center rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">Registrar compra</Link>
      </nav>
      {productMenu.elements}
      {preview && <PrintPreview title="Ingreso de inventario" html={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}
