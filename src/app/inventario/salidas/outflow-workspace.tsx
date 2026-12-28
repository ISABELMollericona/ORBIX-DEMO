"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Menu, Package, Plus, Printer, RotateCw, Save, Trash2, Upload } from "lucide-react";
import { BranchViewSelect } from "@/components/branch-view-select";
import { inventoryToolbarLinks, useInventoryProductMenu } from "@/components/inventory-product-menu";
import { ModuleToolbar } from "@/components/module-toolbar";
import { PrintPreview, tableReportHtml } from "@/components/print-preview";
import { toast } from "@/lib/notify";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { GeQty, GeTabs, type GeTab } from "../touch-lines";
import { BotonesExportar } from "@/components/exportar";
import { exportXlsxTables } from "@/lib/export-xlsx";

// Pantalla "Salidas de Inventario", igual a inventario/salidas de CHAVIX.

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
  precioCompra: number;
  existencia: number;
  lotes: LotOption[];
  sinLote: number;
};
type Line = {
  productId: number;
  nombre: string;
  cantidad: string;
  compra: string;
  compraTc: string;
  venta: string;
  ventaTc: string;
  existencia: number;
  lotes: LotOption[];
  sinLote: number;
  lote: string; // id del lote, "SIN_LOTE" o "" (sin elegir)
  movementId: number | null;
};
type Movement = {
  id: number;
  motivo: string | null;
  subtipo: string | null;
  tipoDocumento: string | null;
  cantidad: number;
  observacion: string | null;
  documentoReferencia: string | null;
  createdAt: string;
  idProducto: number;
  idLote: number | null;
  numeroLote: string | null;
  fechaVencimientoLote: string | null;
  items?: number;
  costoUnitario: number | null;
  fechaDocumento: string | null;
  precioVenta: number | null;
  tipoCambio: number | null;
  precioCompraTc: number | null;
  precioVentaTc: number | null;
  producto: { nombre: string; precioVenta: number; precioCompra: number };
};

const documentTypes = ["Venta", "Devolución", "Ajuste", "Baja", "Merma", "Producción", "Transformación", "Vencimiento"];

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());
const shift = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
function periodRange(period: string) {
  const day = today();
  if (period === "hoy") return { from: day, to: day };
  if (period === "ayer") return { from: shift(day, -1), to: shift(day, -1) };
  if (period === "semana") return { from: shift(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7)), to: day };
  const [year, month] = day.split("-").map(Number);
  const prefix = `${year}-${String(month).padStart(2, "0")}`;
  return { from: `${prefix}-01`, to: `${prefix}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}` };
}
const shortDay = (value: string) => value.slice(0, 10).split("-").reverse().join("/");
const dateTime = (value: string) => new Date(value).toLocaleString("es-BO", {
  timeZone: "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});
const number = (value: string) => Number.parseFloat(value) || 0;
const capitalize = (value: string | null) => (value ? (value.charAt(0).toUpperCase() + value.slice(1)).replaceAll("_", " ") : "N/A");

const field = "h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800 read-only:bg-slate-100 disabled:bg-slate-100";
const th = "px-2 py-2 text-left text-xs font-semibold";
const td = "px-2 py-1.5 text-sm text-slate-700";

export function OutflowWorkspace() {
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

  const [documentType, setDocumentType] = useState("Venta");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  // Documento tal como está guardado, para no cambiarlo al volver a guardar.
  const [savedDocument, setSavedDocument] = useState("");
  const [rate, setRate] = useState("");
  // El de Configuraciones; al abrir una salida se muestra el que se guardó con ella.
  const [configuredRate, setConfiguredRate] = useState("");
  const [barcode, setBarcode] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [editing, setEditing] = useState<{ createdAt: string; locked: boolean; other: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const [panel, setPanel] = useState(true);
  const [tab, setTab] = useState<"productos" | "salidas" | "menu">("salidas");
  const [productColumn, setProductColumn] = useState<"nombre" | "marca" | "codigoBarras">("nombre");
  const [productSearch, setProductSearch] = useState("");
  const [period, setPeriod] = useState("mes");
  const [range, setRange] = useState(() => periodRange("mes"));
  const [appliedRange, setAppliedRange] = useState(range);
  const [historyColumn, setHistoryColumn] = useState("glosa");
  const [historySearch, setHistorySearch] = useState("");
  const [history, setHistory] = useState<Movement[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const barcodeRef = useRef<HTMLInputElement>(null);
  const [collapsed, setCollapsed] = useState(false);

  const loadProducts = useCallback(async () => {
    try {
      const response = await fetch("/api/inventario/movimientos?tipo=SALIDA&vista=productos", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Error al cargar productos. Verifique la conexión al servidor.");
      setProducts(result.products ?? []);
      setBranches(result.branches ?? []);
      setCompany(result.company ?? "ORBIX");
      const configured = Number(result.tipoCambio ?? 1).toFixed(2);
      setConfiguredRate(configured);
      setRate((current) => current || configured);
      setView((current) => current || String(result.selectedBranchId ?? ""));
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Error al cargar productos.");
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    const query = new URLSearchParams({ tipo: "SALIDA", ver: view, desde: appliedRange.from, hasta: appliedRange.to });
    try {
      const response = await fetch(`/api/inventario/movimientos?${query}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudo consultar el historial.");
      setHistory(result.movements ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudo consultar el historial.");
    } finally {
      setLoadingHistory(false);
    }
  }, [appliedRange, view]);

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
    setLines([]);
    setDocumentType("Venta");
    setDocumentNumber("");
    setSavedDocument("");
    setNote("");
    setDate(today());
    setRate(configuredRate);
    setEditing(null);
  }

  function buildLine(productId: number, extra: Partial<Line> = {}): Line | null {
    const product = products.find((item) => item.id === productId);
    if (!product) return null;
    const exchange = number(rate) || 1;
    return {
      productId,
      nombre: product.nombre,
      cantidad: "1",
      compra: product.precioCompra.toFixed(2),
      compraTc: (product.precioCompra * exchange).toFixed(2),
      venta: product.precioVenta.toFixed(2),
      ventaTc: (product.precioVenta * exchange).toFixed(2),
      existencia: product.existencia,
      lotes: product.lotes,
      sinLote: product.sinLote,
      lote: "",
      movementId: null,
      ...extra,
    };
  }

  function addProduct(productId: number) {
    if (editing?.locked) return toast("Esta salida ya no puede editarse. Pulsa Nuevo para registrar otra.", "warning");
    if (lines.some((line) => line.productId === productId)) return toast("El producto ya está en el detalle; cambia la cantidad.", "info");
    const line = buildLine(productId);
    if (line) setLines((current) => [...current, line]);
  }

  function updateLine(index: number, changes: Partial<Line>) {
    const exchange = number(rate) || 1;
    const next = { ...changes };
    if (changes.compra !== undefined) next.compraTc = (number(changes.compra) * exchange).toFixed(2);
    if (changes.venta !== undefined) next.ventaTc = (number(changes.venta) * exchange).toFixed(2);
    setLines((current) => current.map((line, position) => (position === index ? { ...line, ...next } : line)));
  }

  function scan() {
    const code = barcode.trim().toLowerCase();
    if (!code) return;
    const product = products.find((item) => item.codigoBarras.toLowerCase() === code);
    if (!product) return toast(`Producto no encontrado con código: ${barcode}`, "error");
    addProduct(product.id);
    setBarcode("");
  }

  const available = (line: Line) => {
    if (line.lotes.length === 0) return line.existencia;
    if (line.lote === "SIN_LOTE") return line.sinLote;
    return line.lotes.find((lot) => String(lot.id) === line.lote)?.cantidad ?? 0;
  };

  async function save() {
    if (saving) return;
    if (editing?.locked) return toast(editing.other ? "Esta salida se registró en otra pantalla y aquí solo se puede consultar." : "Esta salida no puede editarse. Han pasado más de 24 horas desde su creación.", "error");
    if (lines.length === 0) return toast("No hay productos en el detalle.", "warning");
    for (const line of lines) {
      const quantity = number(line.cantidad);
      if (quantity <= 0) return toast(`CANTIDAD INVÁLIDA\n\n${line.nombre}\nLa cantidad debe ser mayor a 0`, "warning");
      if (!Number.isInteger(quantity)) return toast(`CANTIDAD INVÁLIDA\n\n${line.nombre}\nLa cantidad debe ser un número entero`, "warning");
      if (line.lotes.length === 0 && !line.movementId && quantity > line.existencia) {
        return toast(`STOCK INSUFICIENTE\n\n${line.nombre}\nStock: ${line.existencia} | Pedido: ${quantity}`, "error");
      }
      if (line.lotes.length > 0) {
        if (!line.lote) return toast(`LOTE NO SELECCIONADO\n\n${line.nombre}`, "warning");
        if (!line.movementId && quantity > available(line)) {
          return toast(`STOCK INSUFICIENTE DEL LOTE\n\n${line.nombre}\nStock lote: ${available(line)} | Pedido: ${quantity}`, "error");
        }
      }
    }
    const typed = documentNumber.trim();
    const reference = (editing && savedDocument && typed === savedDocument.replace(/^SA-?/i, "") ? savedDocument : typed)
      || `SA-${today().replaceAll("-", "")}-${String(Math.floor(Math.random() * 100_000)).padStart(5, "0")}`;
    setDocumentNumber(reference);
    setSaving(true);
    try {
      const response = await fetch("/api/inventario/movimientos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo: "SALIDA",
          tipoDocumento: documentType,
          documento: reference,
          observacion: note,
          fecha: date || null,
          tipoCambio: number(rate) || null,
          lineas: lines.map((line) => ({
            productId: line.productId,
            cantidad: number(line.cantidad),
            loteId: line.lote && line.lote !== "SIN_LOTE" ? Number(line.lote) : null,
            sinLote: line.lote === "SIN_LOTE",
            movimientoId: line.movementId,
            costo: line.compra.trim() === "" ? null : number(line.compra),
            venta: line.venta.trim() === "" ? null : number(line.venta),
            costoTc: line.compraTc.trim() === "" ? null : number(line.compraTc),
            ventaTc: line.ventaTc.trim() === "" ? null : number(line.ventaTc),
          })),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Error al guardar salida");
      toast(result.message, "success");
      reset();
      setTab("productos");
      if (!result.offline) await Promise.all([loadProducts(), loadHistory()]);
    } catch (saveError) {
      toast(`Error al Guardar:\n\n${saveError instanceof Error ? saveError.message : "Error de conexión"}`, "error");
    } finally {
      setSaving(false);
    }
  }

  async function openMovement(id: number) {
    const response = await fetch(`/api/inventario/movimientos?tipo=SALIDA&ver=${view}&id=${id}`, { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) return toast(result.error || "No se pudo cargar la salida.", "error");
    const movements = result.movements as Movement[];
    const first = movements[0];
    const loadedAt = new Date().getTime();
    // Ventas, traspasos y compras solo se consultan; las salidas manuales se muestran tal como se guardaron.
    const other = first.subtipo !== "SALIDA_MANUAL";
    const locked = other || loadedAt - new Date(first.createdAt).getTime() > 86_400_000;
    setNow(loadedAt);
    setEditing({ createdAt: first.createdAt, locked, other });
    setDocumentType(documentTypes.includes(first.tipoDocumento ?? "") ? first.tipoDocumento! : capitalize(first.motivo));
    setNote(first.observacion ?? "");
    setSavedDocument(first.documentoReferencia ?? "");
    setDocumentNumber((first.documentoReferencia ?? "").replace(/^SA-?/i, ""));
    setDate(first.fechaDocumento ?? (other ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date(first.createdAt)) : ""));
    const savedRate = first.tipoCambio?.toFixed(2) ?? (other ? configuredRate : "");
    setRate(savedRate);
    const exchange = number(savedRate) || 1;
    setLines(movements.map((movement) => {
      const product = products.find((item) => item.id === movement.idProducto);
      const lots = product?.lotes ?? [];
      const saved = movement.idLote && !lots.some((lot) => lot.id === movement.idLote)
        ? [{ id: movement.idLote, numeroLote: `${movement.numeroLote ?? `LOTE #${movement.idLote}`} (sin stock actual)`, vencimiento: movement.fechaVencimientoLote?.slice(0, 10) ?? "", cantidad: 0 }]
        : [];
      return {
        productId: movement.idProducto,
        nombre: movement.producto.nombre,
        cantidad: String(movement.cantidad),
        compra: (movement.costoUnitario ?? movement.producto.precioCompra).toFixed(2),
        // Lo que se dejó vacío sigue vacío al volver a abrir.
        compraTc: movement.precioCompraTc?.toFixed(2) ?? (other ? ((movement.costoUnitario ?? movement.producto.precioCompra) * exchange).toFixed(2) : ""),
        venta: movement.precioVenta?.toFixed(2) ?? (other ? movement.producto.precioVenta.toFixed(2) : ""),
        ventaTc: movement.precioVentaTc?.toFixed(2) ?? (other ? ((movement.precioVenta ?? movement.producto.precioVenta) * exchange).toFixed(2) : ""),
        existencia: product?.existencia ?? 0,
        lotes: [...lots, ...saved],
        // Lo que ya salió sin lote vuelve a contar como disponible sin lote al editar.
        sinLote: (product?.sinLote ?? 0) + (movement.idLote ? 0 : movement.cantidad),
        lote: movement.idLote ? String(movement.idLote) : lots.length ? "SIN_LOTE" : "",
        movementId: movement.id,
      };
    }));
  }

  const totals = lines.reduce(
    (sum, line) => ({
      quantity: sum.quantity + number(line.cantidad),
      cost: sum.cost + number(line.cantidad) * number(line.compra),
      sale: sum.sale + number(line.cantidad) * number(line.venta),
    }),
    { quantity: 0, cost: 0, sale: 0 },
  );

  function exportDocument() {
    if (lines.length === 0) return toast("No hay productos en la salida para exportar.", "warning");
    void exportXlsxTables([{ headers: ["Producto", "Cantidad", "Precio Compra", "Precio Venta", "Lote", "Existencia"], rows: lines.map((line) => [line.nombre, line.cantidad, line.compra, line.venta, line.lotes.find((lot) => String(lot.id) === line.lote)?.numeroLote ?? "", line.existencia]) }], "salida-de-inventario", "Salida", [["Motivo", documentType], ["Nro. Documento", documentNumber ? `SA${documentNumber}` : "-"], ["Fecha", date], ["Observación", note || "-"], ["Total Cantidad", totals.quantity.toFixed(2)], ["Total Precio Compra", totals.cost.toFixed(2)], ["Total Precio Venta", totals.sale.toFixed(2)]]);
  }

  function print() {
    if (lines.length === 0) return toast("No hay productos en la salida para imprimir.", "warning");
    setPreview(tableReportHtml({
      company,
      title: "Salida de Inventario",
      headers: ["Producto", "Cantidad", "Precio Compra", "Precio Venta", "Lote", "Existencia"],
      rows: lines.map((line) => [
        line.nombre,
        line.cantidad,
        line.compra,
        line.venta,
        line.lotes.find((lot) => String(lot.id) === line.lote)?.numeroLote ?? "",
        line.existencia,
      ]),
      summary: [
        ["Motivo", documentType],
        ["Nro. Documento", documentNumber ? `SA${documentNumber}` : "-"],
        ["Fecha", date],
        ["Observación", note || "-"],
        ["Total Cantidad", totals.quantity.toFixed(2)],
        ["Total Precio Compra", totals.cost.toFixed(2)],
        ["Total Precio Venta", totals.sale.toFixed(2)],
      ],
    }));
  }

  const term = productSearch.trim().toLowerCase();
  // En el celular no hay selector de columna: se busca en todas.
  const shownProducts = products.filter((product) => !term
    || (mobile ? [product.nombre, product.marca, product.codigoBarras, product.codigo] : [product[productColumn]])
      .some((value) => value?.toLowerCase().includes(term)));
  const historyTerm = historySearch.trim().toLowerCase();
  const shownHistory = history.filter((movement) => !historyTerm
    || (mobile ? [movement.tipoDocumento || movement.motivo, movement.observacion] : [historyColumn === "tipo" ? movement.tipoDocumento || movement.motivo : movement.observacion])
      .some((value) => value?.toLowerCase().includes(historyTerm)));
  const locked = editing?.locked ?? false;
  const minutesLeft = editing ? Math.max(0, 24 * 60 - Math.round((now - new Date(editing.createdAt).getTime()) / 60_000)) : 0;

  return (
    <div className={`space-y-3 ${touch ? "ge-ws" : ""}`} {...(mobile ? { "data-ge-mtab": mtab } : {})}>
      <div className={`flex flex-wrap items-center gap-3 ${touch ? "justify-between" : "justify-end"}`}>
        {touch && <h1 className="text-2xl font-semibold text-slate-950">Salidas de Inventario</h1>}
        <div className="flex flex-wrap items-center gap-4">
          {!collapsed && branches.length > 1 && <BranchViewSelect branches={branches} value={view} onChange={setView} />}
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            T.C.:
            <input value={rate} onChange={(event) => setRate(event.target.value)} className={`${field} w-20`} />
          </label>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            {panel ? "Ocultar panel" : "Mostrar panel"}
            <input type="checkbox" role="switch" checked={panel} onChange={(event) => setPanel(event.target.checked)} />
          </label>
          <ModuleToolbar links={inventoryToolbarLinks} collapsed={collapsed} onToggleCollapse={() => setCollapsed((value) => !value)} collapseLabel="filtros de inventario" />
        </div>
      </div>
      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}

      {mobile && (
        <GeTabs
          value={mtab}
          count={lines.length}
          historyLabel="Historial"
          onChange={(next) => {
            setMtab(next);
            if (next === "buscar") setTab("productos");
            if (next === "historial") { setTab("salidas"); void loadHistory(); }
          }}
        />
      )}
      <div className={`flex flex-col gap-3 xl:h-[calc(100vh-210px)] xl:min-h-[560px] xl:flex-row ${touch ? "ge-main" : ""}`}>
        <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="grid gap-3 border-b border-slate-200 p-3 sm:grid-cols-3">
            <label className="text-xs font-medium text-slate-600">
              Tipo Documento: *
              <span className="flex gap-2">
                <select value={documentType} disabled={locked} onChange={(event) => setDocumentType(event.target.value)} className={`${field} min-w-0 flex-1`}>
                  {documentTypes.map((type) => <option key={type}>{type}</option>)}
                </select>
                <button type="button" onClick={reset} title="Nuevo / Refrescar" aria-label="Nuevo / Refrescar" className="grid h-9 w-9 place-items-center rounded-lg bg-sky-600 text-white"><RotateCw size={15} /></button>
              </span>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Fecha:
              <input type="date" value={date} disabled={locked} onChange={(event) => setDate(event.target.value)} className={`${field} w-full`} />
            </label>
            <label className="text-xs font-medium text-slate-600">
              Nro:
              <span className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-700">SA</span>
                <input value={documentNumber} disabled={locked} maxLength={250} onChange={(event) => setDocumentNumber(event.target.value)} placeholder="Auto" className={`${field} min-w-0 flex-1`} />
              </span>
            </label>
            <label className="text-xs font-medium text-slate-600 sm:col-span-3">
              Glosa / Observación:
              <textarea value={note} disabled={locked} maxLength={500} rows={2} onChange={(event) => setNote(event.target.value)} placeholder="Ingrese observaciones..." className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm text-slate-800 disabled:bg-slate-100" />
            </label>
            {editing && (
              <p className={`rounded-lg border px-2 py-1 text-center text-xs font-semibold sm:col-span-3 ${locked ? "border-rose-200 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
                {locked
                  ? editing.other
                    ? "SOLO CONSULTA - Se registró en otra pantalla"
                    : `NO EDITABLE - Pasaron ${Math.floor((now - new Date(editing.createdAt).getTime()) / 3_600_000)}h desde la creación`
                  : `EDITABLE - Tiempo restante: ${Math.floor(minutesLeft / 60)}h ${minutesLeft % 60}m`}
              </p>
            )}
          </div>
          <div className="border-b border-slate-200 px-3 py-2">
            <input ref={barcodeRef} value={barcode} onChange={(event) => setBarcode(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") scan(); }} placeholder="Código de barras... (F9)" aria-label="Código de barras" autoComplete="off" className={`${field} w-full`} />
          </div>
          <div className={`min-h-[220px] flex-1 overflow-auto ${touch ? "ge-lines-table" : ""}`}>
            <table className="w-full min-w-[760px]">
              <thead className="sticky top-0 bg-emerald-700 text-white">
                <tr>
                  <th className={th}>Nombre Comercial</th>
                  <th className={th}>Cantidad *</th>
                  <th className={th}>Precio Compra</th>
                  <th className={th}>Precio T.Compra</th>
                  <th className={th}>Precio Venta</th>
                  <th className={`${th} text-amber-200`}>Precio T.Venta</th>
                  <th className={th}>Existencia</th>
                  <th className={`${th} text-center`}>E</th>
                </tr>
              </thead>
              {lines.map((line, index) => {
                const quantity = number(line.cantidad);
                const limit = available(line);
                const over = !line.movementId && (line.lotes.length === 0 || !!line.lote) && quantity > limit;
                const cell = (key: "compra" | "compraTc" | "venta" | "ventaTc", label: string) => (
                  <td className={td}>
                    <input type="number" min={0} step="0.01" value={line[key]} readOnly={locked} aria-label={`${label} de ${line.nombre}`} onChange={(event) => updateLine(index, { [key]: event.target.value })} className={`${field} w-24`} />
                  </td>
                );
                return (
                  <tbody key={line.productId} className="border-b border-slate-100">
                    <tr onContextMenu={(event) => productMenu.open(event, products.find((product) => product.id === line.productId))}>
                      <td className={td}>{line.nombre}</td>
                      <td className={td}>
                        <input type="number" min={1} step={1} value={line.cantidad} readOnly={locked} title={`Stock: ${limit}`} aria-label={`Cantidad de ${line.nombre}`} onChange={(event) => updateLine(index, { cantidad: event.target.value })} className={`${field} w-20 ${over ? "border-rose-500 bg-rose-50" : ""}`} />
                      </td>
                      {cell("compra", "Precio de compra")}
                      {cell("compraTc", "Precio de compra con T.C.")}
                      {cell("venta", "Precio de venta")}
                      {cell("ventaTc", "Precio de venta con T.C.")}
                      <td className={td}>{line.existencia}</td>
                      <td className={`${td} text-center`}>
                        {!locked && !line.movementId && (
                          <button type="button" title="Eliminar" aria-label={`Eliminar ${line.nombre}`} onClick={() => setLines(lines.filter((_, position) => position !== index))} className="rounded bg-rose-600 p-1.5 text-white"><Trash2 size={13} /></button>
                        )}
                      </td>
                    </tr>
                    {line.lotes.length > 0 && (
                      <tr className="bg-emerald-50">
                        <td colSpan={8} className="px-2 py-1.5">
                          <span className="flex items-center gap-2">
                            <span className="whitespace-nowrap text-xs font-bold text-emerald-800">Lote/Vencimiento: *</span>
                            <select value={line.lote} disabled={locked} aria-label={`Lote de ${line.nombre}`} onChange={(event) => updateLine(index, { lote: event.target.value })} className="h-8 min-w-0 flex-1 rounded border border-emerald-600 bg-white px-2 text-xs font-semibold text-emerald-800">
                              <option value="">-- SELECCIONA LOTE --</option>
                              {line.lotes.map((lot) => <option key={lot.id} value={lot.id}>{`${lot.numeroLote} (Vence: ${shortDay(lot.vencimiento) || "N/A"}) - ${lot.cantidad}`}</option>)}
                              {line.sinLote > 0 && <option value="SIN_LOTE">{`SIN LOTE (Vence: N/A) - ${line.sinLote}`}</option>}
                            </select>
                            <span className={`min-w-28 text-right text-xs ${over ? "text-rose-600" : "text-slate-500"}`}>
                              {!line.lote ? "Selecciona lote" : over ? `Max: ${limit}` : `OK (${limit})`}
                            </span>
                          </span>
                        </td>
                      </tr>
                    )}
                  </tbody>
                );
              })}
            </table>
          </div>
          {touch && (
            <div className="ge-cards">
              {lines.length === 0 && <p className="ge-empty">{mobile ? "Aún no hay productos. Toca «Buscar producto» para agregarlos." : "Aún no hay productos. Elígelos en la lista de la derecha."}</p>}
              {lines.map((line, index) => {
                const limit = available(line);
                const over = !line.movementId && (line.lotes.length === 0 || !!line.lote) && number(line.cantidad) > limit;
                const price = (key: "compra" | "compraTc" | "venta" | "ventaTc", label: string) => (
                  <div>
                    <span>{label}</span>
                    <input type="number" inputMode="decimal" min={0} step="0.01" value={line[key]} readOnly={locked} aria-label={`${label} de ${line.nombre}`} onChange={(event) => updateLine(index, { [key]: event.target.value })} />
                  </div>
                );
                return (
                  <article key={line.productId} className="ge-card" data-over={over ? "true" : undefined} onContextMenu={(event) => productMenu.open(event, products.find((product) => product.id === line.productId))}>
                    <header>
                      <strong>{line.nombre}</strong>
                      {!locked && !line.movementId && <button type="button" aria-label={`Eliminar ${line.nombre}`} onClick={() => setLines(lines.filter((_, position) => position !== index))}><Trash2 size={18} /></button>}
                    </header>
                    <div className="ge-card-grid">
                      <div><span>Cantidad *</span><GeQty value={number(line.cantidad)} readOnly={locked} label={`Cantidad de ${line.nombre}`} onChange={(next) => updateLine(index, { cantidad: String(next) })} /></div>
                      <div><span>Existencia</span><b>{line.existencia}</b></div>
                      {price("compra", "Precio Compra")}
                      {price("compraTc", "Precio T.Compra")}
                      {price("venta", "Precio Venta")}
                      {price("ventaTc", "Precio T.Venta")}
                      {line.lotes.length > 0 && (
                        <div className="ge-wide">
                          <span>Lote / Vencimiento * · {!line.lote ? "Selecciona lote" : over ? `Máx: ${limit}` : `OK (${limit})`}</span>
                          <select value={line.lote} disabled={locked} aria-label={`Lote de ${line.nombre}`} onChange={(event) => updateLine(index, { lote: event.target.value })}>
                            <option value="">-- SELECCIONA LOTE --</option>
                            {line.lotes.map((lot) => <option key={lot.id} value={lot.id}>{`${lot.numeroLote} (Vence: ${shortDay(lot.vencimiento) || "N/A"}) - ${lot.cantidad}`}</option>)}
                            {line.sinLote > 0 && <option value="SIN_LOTE">{`SIN LOTE (Vence: N/A) - ${line.sinLote}`}</option>}
                          </select>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          <div className={`flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-3 py-2 ${touch ? "ge-foot" : ""}`}>
            <div className="flex gap-2">
              <button type="button" onClick={reset} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-600 px-4 text-sm font-semibold text-white"><Plus size={15} /> Nuevo</button>
              <button type="button" onClick={print} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-sm font-semibold text-white"><Printer size={15} /> Imprimir</button>
              <button type="button" onClick={exportDocument} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700"><Upload size={15} /> Excel</button>
              <button type="button" onClick={() => void save()} disabled={saving} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50"><Save size={15} /> {saving ? "Guardando..." : "Guardar"}</button>
            </div>
            <div className="flex flex-wrap gap-4 text-sm text-slate-700">
              <span><b>Cantidad:</b> {totals.quantity.toFixed(2)}</span>
              <span><b>Precio Compra:</b> {totals.cost.toFixed(2)}</span>
              <span><b>Precio Venta:</b> {totals.sale.toFixed(2)}</span>
            </div>
          </div>
        </section>

        {(panel || mobile) && (
          <aside className="flex min-h-[320px] min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white xl:w-[38%] xl:flex-none">
            <div className="grid grid-cols-[1fr_1fr_auto] border-b border-slate-200">
              {([["productos", "Productos", Package], ["salidas", "Salidas", Upload], ["menu", "", Menu]] as const).map(([key, label, Icon]) => (
                <button key={key} type="button" aria-pressed={tab === key} aria-label={label || "Opciones"} onClick={() => { setTab(key); if (key === "salidas") void loadHistory(); }} className={`inline-flex h-10 min-w-12 items-center justify-center gap-1.5 text-sm font-semibold ${tab === key ? "bg-emerald-700 text-white" : "text-slate-600"}`}>
                  <Icon size={15} /> {label}
                </button>
              ))}
            </div>

            {tab === "productos" && (
              <>
                <div className="space-y-1 border-b border-slate-200 p-2">
                  {!mobile && <>
                    <p className="text-xs text-slate-500">Selecciona la columna que deseas buscar</p>
                    <select value={productColumn} aria-label="Columna de búsqueda" onChange={(event) => setProductColumn(event.target.value as typeof productColumn)} className={`${field} w-full text-xs`}>
                      <option value="nombre">Nombre Comercial</option>
                      <option value="marca">Marca</option>
                      <option value="codigoBarras">Código Barras</option>
                    </select>
                  </>}
                  <div className="flex gap-2">
                    <input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder={mobile ? "Buscar por nombre, marca o código" : "Buscar"} className={`${field} min-w-0 flex-1`} />
                    {!mobile && <button type="button" onClick={() => setProductColumn((current) => (current === "nombre" ? "marca" : current === "marca" ? "codigoBarras" : "nombre"))} className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700">Buscar otro</button>}
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-auto">
                  <table className="w-full">
                    <thead className="sticky top-0 bg-slate-100 text-slate-600">
                      <tr><th className={th}>Nombre Comercial</th><th className={th}>Marca</th><th className={th}>Código Barras</th><th className={th}>Prec. Vent.</th><th className={th}>Exist.</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {shownProducts.slice(0, 300).map((product) => (
                        <tr key={product.id} tabIndex={0} onContextMenu={(event) => productMenu.open(event, product)} onClick={() => addProduct(product.id)} onKeyDown={(event) => { if (event.key === "Enter") addProduct(product.id); }} className="cursor-pointer hover:bg-emerald-50">
                          <td className={td}>{product.nombre}</td>
                          <td className={td}>{product.marca}</td>
                          <td className={td}>{product.codigoBarras}</td>
                          <td className={td}>{product.precioVenta.toFixed(1)}</td>
                          <td className={td}>{product.existencia}</td>
                        </tr>
                      ))}
                      {shownProducts.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-sm text-slate-400">{loadingProducts ? "Cargando productos..." : "Sin resultados"}</td></tr>}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {tab === "salidas" && (
              <>
                <div className="grid grid-cols-3 gap-2 border-b border-slate-200 p-2">
                  <label className="text-xs font-medium text-slate-600">
                    Periodo:
                    <select value={period} onChange={(event) => { setPeriod(event.target.value); if (event.target.value !== "personalizado") setRange(periodRange(event.target.value)); }} className={`${field} w-full text-xs`}>
                      <option value="mes">Este mes</option>
                      <option value="hoy">Hoy</option>
                      <option value="ayer">Ayer</option>
                      <option value="semana">Esta semana</option>
                      <option value="personalizado">Personalizado</option>
                    </select>
                  </label>
                  <label className="text-xs font-medium text-slate-600">Fecha inicial:<input type="date" value={range.from} onChange={(event) => setRange({ ...range, from: event.target.value })} className={`${field} w-full text-xs`} /></label>
                  <label className="text-xs font-medium text-slate-600">Fecha final:<input type="date" value={range.to} onChange={(event) => setRange({ ...range, to: event.target.value })} className={`${field} w-full text-xs`} /></label>
                  <div className="col-span-3">
                    {!mobile && <p className="text-xs font-medium text-slate-600">Selecciona la columna que deseas buscar</p>}
                    <div className="flex gap-2">
                      {!mobile && (
                        <select value={historyColumn} aria-label="Columna del historial" onChange={(event) => setHistoryColumn(event.target.value)} className={`${field} text-xs`}>
                          <option value="glosa">Glosa</option>
                          <option value="tipo">Tipo Documento</option>
                        </select>
                      )}
                      <input value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} placeholder={mobile ? "Buscar por glosa o tipo" : "Buscar"} className={`${field} min-w-0 flex-1`} />
                      <button type="button" onClick={() => setAppliedRange({ ...range })} className="h-9 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white">Filtrar</button>
                    </div>
                  </div>
                </div>
                <BotonesExportar className="justify-end px-2 py-1" informe={() => ({
                  title: "Historial de salidas",
                  tables: [{ headers: ["Tipo Documento", "Fecha", "Glosa", "Productos"], rows: shownHistory.map((movement) => [capitalize(movement.tipoDocumento || movement.motivo), movement.fechaDocumento ? shortDay(movement.fechaDocumento) : dateTime(movement.createdAt), movement.observacion ?? "", movement.items ?? 1]) }],
                  summary: [["Desde", appliedRange.from || "-"], ["Hasta", appliedRange.to || "-"], ...(historySearch.trim() ? [["Búsqueda", historySearch.trim()] as [string, string]] : [])],
                })} />
                <div className="min-h-0 flex-1 overflow-auto">
                  <table className="w-full">
                    <thead className="sticky top-0 bg-slate-100 text-slate-600">
                      <tr><th className={th}>Tipo Documento</th><th className={th}>Fecha</th><th className={th}>Glosa</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {shownHistory.map((movement) => (
                        <tr key={movement.id} tabIndex={0} {...(mobile ? { onClick: () => { void openMovement(movement.id); setMtab("lineas"); } } : {})} onContextMenu={(event) => productMenu.open(event, products.find((product) => product.id === movement.idProducto))} title="Doble clic para ver el detalle" onDoubleClick={() => void openMovement(movement.id)} onKeyDown={(event) => { if (event.key === "Enter") void openMovement(movement.id); }} className="cursor-pointer hover:bg-emerald-50">
                          <td className={td}>{capitalize(movement.tipoDocumento || movement.motivo)}</td>
                          <td className={td}>{movement.fechaDocumento ? shortDay(movement.fechaDocumento) : dateTime(movement.createdAt)}</td>
                          <td className={td}>
                            {movement.observacion}
                            {(movement.items ?? 1) > 1 && <small className="text-slate-400"> ({movement.items} productos)</small>}
                          </td>
                        </tr>
                      ))}
                      {shownHistory.length === 0 && <tr><td colSpan={3} className="px-3 py-6 text-center text-sm text-slate-400">{loadingHistory ? "Cargando..." : "No hay salidas registradas"}</td></tr>}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {tab === "menu" && (
              <div className="p-3">
                <p className="mb-2 text-xs font-bold text-emerald-800">Opciones</p>
                {([["Nuevo registro", Plus, reset], ["Guardar", Save, () => void save()], ["Imprimir", Printer, print], ["Excel", Upload, exportDocument]] as const).map(([label, Icon, action]) => (
                  <button key={label} type="button" onClick={action} className="flex w-full items-center gap-2 rounded px-2 py-2 text-sm text-slate-700 hover:bg-slate-100"><Icon size={15} /> {label}</button>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>
      <nav aria-label="Accesos de inventario" className="flex flex-wrap gap-3">
        <Link href="/inventario" className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Existencias y ajustes</Link>
        <Link href="/ventas" className="inline-flex h-10 items-center rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">Ir al punto de venta</Link>
        <Link href="/traspasos" className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Gestionar traspasos</Link>
      </nav>
      {productMenu.elements}
      {preview && <PrintPreview title="Salida de inventario" html={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}
