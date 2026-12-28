"use client";

import { PrintPreview } from "@/components/print-preview";
import { empresaActual, fetchEmpresaImpresion } from "@/lib/impresion/empresa-cliente";
import { notePrintHtml } from "./note-print";
import { useCallback, useEffect, useState } from "react";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { stackLabels } from "@/app/reportes/stack-labels";
import { ClipboardList, Lightbulb, Menu, Printer, Scissors } from "lucide-react";
import { BotonesExportar } from "@/components/exportar";
import { exportXlsxTables } from "@/lib/export-xlsx";

type Item = {
  productId: number;
  nombre: string;
  marca: string;
  unidad: string;
  cantidad: number;
  precio: number;
  descuento: number;
  subtotal: number;
  vencimiento: string | null;
  existencia: number;
};
type ReturnLine = Item & { devolver: string };
type Sale = { id: number; facturaNo: string; fecha: string; nit: string | null; nombre: string | null; importe: number; descuento: number; total: number; items: Item[] };
type PanelRow = { id: number; nroNota?: string | null; fechaEmision?: string; facturaNo: string | null; fechaFactura: string | null; nit: string | null; nombre: string | null; total?: number };
type SavedNote = {
  id: number;
  nroNota: string | null;
  nitCiCex: string | null;
  nombreRazonSocial: string | null;
  fechaFactura: string | null;
  facturaNo: string | null;
  fechaNota: string | null;
  glosaObservacion: string | null;
  importeFactura: string | null;
  descuentoGeneral: string | null;
  totalFactura: string | null;
  descuentoDevolucion: string | null;
  detalles: { id: number; seccion: string; idProducto: number | null; descripcion: string | null; cantidad: string; precioUnitario: string; subtotal: string; marca: string; unidad: string }[];
};

const siatPending = "El envío de notas ante el SIN todavía no está conectado en ORBIX.";
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());
const daysAgo = (days: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date(Date.now() - days * 86_400_000));
const day = (value: string | null | undefined) => (value ? new Date(value).toLocaleDateString("es-BO", { timeZone: "America/La_Paz" }) : "");
const itemColumns = ["Nombre Comercial", "Marca", "Cantidad", "Unidad Medida", "Precio Unit.", "Dto.(%)", "Dto.", "Sub Total", "Vencimiento", "Existencia"];
const lineDiscountPercent = (item: Item) => (item.cantidad * item.precio > 0 ? (item.descuento / (item.cantidad * item.precio)) * 100 : 0);
const returnSubtotal = (line: ReturnLine) => (line.cantidad > 0 ? Math.round((line.subtotal * Number(line.devolver || 0) * 100) / line.cantidad) / 100 : 0);

const laPazDate = (value: string | null | undefined) => (value ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date(value)) : "");
// El vencimiento es una fecha sin hora: se muestra en UTC para que no retroceda un día.
const expiry = (value: string | null | undefined) => (value ? new Date(value).toLocaleDateString("es-BO", { timeZone: "UTC" }) : "");
const emptyHeader = () => ({ nit: "", nombre: "", fechaFactura: "", fechaNota: today(), glosa: "", facturaNo: "", notaNo: "" });

export default function CreditDebitNotesPage() {
  const [header, setHeader] = useState(emptyHeader);
  const [invoiceId, setInvoiceId] = useState<number | null>(null);
  const [totals, setTotals] = useState({ importe: 0, descuento: 0, total: 0 });
  const [items, setItems] = useState<Item[]>([]);
  const [returns, setReturns] = useState<ReturnLine[]>([]);
  const [discount, setDiscount] = useState("");
  const [savedId, setSavedId] = useState<number | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const layout = useTouchLayout();
  const touch = layout !== "desktop";
  // En el celular no hay selector de columna: se busca en todas.
  const phone = layout === "mobile";
  const [panelTab, setPanelTab] = useState<"nota" | "venta">("nota");
  const [panelRows, setPanelRows] = useState<PanelRow[]>([]);
  const [filters, setFilters] = useState(() => ({ periodo: "personalizado", desde: daysAgo(90), hasta: today(), campo: "", buscar: "" }));
  const [exchangeRate, setExchangeRate] = useState(6.96);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [printHtml, setPrintHtml] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    const timeout = window.setTimeout(() => {
      const query = new URLSearchParams({ panel: panelTab, desde: filters.desde, hasta: filters.hasta, campo: phone ? "" : filters.campo, buscar: filters.buscar });
      void fetch(`/api/notas-credito-debito?${query}`, { cache: "no-store" })
        .then(async (response) => {
          const result = await response.json() as { rows?: PanelRow[]; exchangeRate?: number; error?: string };
          if (!response.ok) throw new Error(result.error || "No se pudieron cargar los datos.");
          if (!current) return;
          setPanelRows(result.rows ?? []);
          setExchangeRate(result.exchangeRate ?? 6.96);
        })
        .catch((loadError: unknown) => {
          if (current) setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los datos.");
        });
    }, 250);
    return () => { current = false; window.clearTimeout(timeout); };
  }, [panelTab, filters, reloadKey, phone]);

  const amount = returns.reduce((sum, line) => sum + returnSubtotal(line), 0);
  // Parte del descuento general de la venta que corresponde a lo que se devuelve.
  const minimumDiscount = savedId === null && totals.descuento > 0
    ? Math.round((amount * totals.descuento / (totals.total + totals.descuento)) * 100) / 100
    : 0;
  const appliedDiscount = Math.max(minimumDiscount, Number(discount) || 0);
  const returnTotal = Math.max(0, amount - appliedDiscount);
  const returnQuantity = returns.reduce((sum, line) => sum + Number(line.devolver || 0), 0);

  const newNote = useCallback(() => {
    setHeader(emptyHeader());
    setInvoiceId(null);
    setTotals({ importe: 0, descuento: 0, total: 0 });
    setItems([]);
    setReturns([]);
    setDiscount("");
    setSavedId(null);
    setError("");
    setNotice("");
  }, []);

  async function loadSale(id: number) {
    setError("");
    setNotice("");
    const response = await fetch(`/api/notas-credito-debito?factura=${id}`, { cache: "no-store" });
    const result = await response.json() as { sale?: Sale; error?: string };
    if (!response.ok || !result.sale) {
      setError(result.error || "No se pudo cargar la factura.");
      return;
    }
    const sale = result.sale;
    setHeader({ ...emptyHeader(), nit: sale.nit ?? "", nombre: sale.nombre ?? "", fechaFactura: laPazDate(sale.fecha), facturaNo: sale.facturaNo });
    setInvoiceId(sale.id);
    setTotals({ importe: sale.importe, descuento: sale.descuento, total: sale.total });
    setItems(sale.items);
    setReturns([]);
    setDiscount("");
    setSavedId(null);
  }

  async function loadNote(id: number) {
    setError("");
    setNotice("");
    const response = await fetch(`/api/notas-credito-debito?nota=${id}`, { cache: "no-store" });
    const result = await response.json() as { note?: SavedNote; error?: string };
    if (!response.ok || !result.note) {
      setError(result.error || "No se pudo cargar la nota.");
      return;
    }
    const note = result.note;
    const toItem = (line: SavedNote["detalles"][number]): Item => ({
      productId: line.idProducto ?? -line.id,
      nombre: line.descripcion ?? "",
      marca: line.marca,
      unidad: line.unidad,
      cantidad: Number(line.cantidad),
      precio: Number(line.precioUnitario),
      descuento: Math.max(0, Number(line.cantidad) * Number(line.precioUnitario) - Number(line.subtotal)),
      subtotal: Number(line.subtotal),
      vencimiento: null,
      existencia: 0,
    });
    setHeader({
      nit: note.nitCiCex ?? "",
      nombre: note.nombreRazonSocial ?? "",
      fechaFactura: laPazDate(note.fechaFactura),
      fechaNota: note.fechaNota?.slice(0, 10) ?? "",
      glosa: note.glosaObservacion ?? "",
      facturaNo: note.facturaNo ?? "",
      notaNo: note.nroNota ?? "",
    });
    setInvoiceId(null);
    setTotals({ importe: Number(note.importeFactura ?? 0), descuento: Number(note.descuentoGeneral ?? 0), total: Number(note.totalFactura ?? 0) });
    setItems(note.detalles.filter((line) => line.seccion === "FACTURA").map(toItem));
    setReturns(note.detalles.filter((line) => line.seccion === "DEVOLUCION").map((line) => ({ ...toItem(line), devolver: line.cantidad })));
    setDiscount(Number(note.descuentoDevolucion ?? 0).toFixed(2));
    setSavedId(note.id);
  }

  function addReturn(item: Item) {
    if (savedId !== null) return;
    if (returns.some((line) => line.productId === item.productId)) {
      setError("Este artículo ya está en la devolución.");
      return;
    }
    setError("");
    setReturns((current) => [...current, { ...item, devolver: String(item.cantidad) }]);
    setNotice(`${item.nombre} agregado`);
  }

  function lookupCustomer() {
    const nit = header.nit.trim();
    if (!nit || savedId !== null) return;
    void fetch(`/api/clientes?column=nitCi&q=${encodeURIComponent(nit)}`, { cache: "no-store" })
      .then((response) => response.json() as Promise<{ customers?: { nitCi: string | null; nombre: string }[] }>)
      .then((result) => {
        const customer = result.customers?.find((candidate) => candidate.nitCi?.toLowerCase() === nit.toLowerCase());
        if (customer) setHeader((current) => ({ ...current, nombre: customer.nombre }));
      })
      .catch(() => undefined);
  }

  async function save() {
    setNotice("");
    if (savedId !== null) {
      setError("Esta nota ya está guardada.");
      return;
    }
    const missing = !header.nit.trim() ? "Por favor ingrese NIT/CI/CEX"
      : !header.nombre.trim() ? "Por favor ingrese Nombre/Razón Social"
        : !header.facturaNo.trim() ? "Por favor ingrese Número de Factura"
          : !header.fechaNota ? "Por favor ingrese Fecha de Nota"
            : invoiceId === null ? "Cargue una factura para generar la nota."
              : !returns.some((line) => Number(line.devolver) > 0) ? "Debe especificar al menos una cantidad en los artículos de devolución."
                : "";
    if (missing) {
      setError(missing);
      return;
    }
    setError("");
    setSaving(true);
    try {
      const response = await fetch("/api/notas-credito-debito", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idFactura: invoiceId,
          nit: header.nit,
          nombre: header.nombre,
          fechaNota: header.fechaNota,
          glosa: header.glosa,
          descuento: appliedDiscount,
          items: returns.map((line) => ({ productId: line.productId, cantidad: Number(line.devolver) })),
        }),
      });
      const result = await response.json() as { note?: { id: number; nroNota: string }; message?: string; error?: string };
      if (!response.ok || !result.note) throw new Error(result.error || "No se pudo guardar la nota.");
      // Al quedar guardada, la devolución se muestra con sus propios importes, como al volver a abrirla.
      setReturns((current) => current.map((line) => ({
        ...line,
        cantidad: Number(line.devolver),
        subtotal: returnSubtotal(line),
        descuento: line.cantidad > 0 ? (line.descuento * Number(line.devolver)) / line.cantidad : 0,
      })));
      setDiscount(appliedDiscount.toFixed(2));
      setSavedId(result.note.id);
      setHeader((current) => ({ ...current, notaNo: result.note!.nroNota }));
      setNotice(result.message ?? "");
      setReloadKey((value) => value + 1);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar la nota.");
    } finally {
      setSaving(false);
    }
  }

  function exportExcel() {
    setMenuOpen(false);
    void exportXlsxTables(
      [{ headers: ["Nombre Comercial", "Cantidad", "Precio Unit.", "Sub Total"], rows: returns.map((line) => [line.nombre, line.devolver, line.precio.toFixed(2), returnSubtotal(line).toFixed(2)]) }],
      `nota-credito-${header.notaNo || "borrador"}`,
      "Nota",
      [["NIT/CI/CEX", header.nit], ["Nombre/Razón Social", header.nombre], ["Factura No", header.facturaNo], ["Nota No", header.notaNo], ["Total Bs", returnTotal.toFixed(2)]],
    );
  }

  function printNote() {
    setMenuOpen(false);
    const line = (item: Item, subtotal = item.subtotal, quantity = item.cantidad) => ({ nombre: item.nombre, marca: item.marca, unidad: item.unidad, cantidad: quantity, precio: item.precio, descuento: item.descuento, subtotal, vencimiento: item.vencimiento });
    void fetchEmpresaImpresion().then((emp) => setPrintHtml(notePrintHtml({
      notaNo: header.notaNo, facturaNo: header.facturaNo, nit: header.nit, nombre: header.nombre, fechaFactura: header.fechaFactura, fechaNota: header.fechaNota, glosa: header.glosa,
      original: items.map((item) => line(item)), originalTotals: totals,
      devolucion: returns.map((item) => line(item, savedId === null ? returnSubtotal(item) : item.subtotal, Number(item.devolver || 0))),
      devolucionImporte: amount, devolucionDescuento: appliedDiscount, devolucionTotal: returnTotal,
    }, emp ?? empresaActual())));
  }

  function changePeriod(periodo: string) {
    const end = today();
    const range = periodo === "hoy" ? { desde: end, hasta: end }
      : periodo === "semana" ? { desde: daysAgo((new Date(`${end}T12:00:00Z`).getUTCDay() + 6) % 7), hasta: end }
        : periodo === "mes" ? { desde: `${end.slice(0, 8)}01`, hasta: end }
          : {};
    setFilters((current) => ({ ...current, periodo, ...range }));
  }

  const input = "h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs read-only:bg-slate-100";
  const field = (label: string, key: keyof ReturnType<typeof emptyHeader>, props: { type?: string; readOnly?: boolean; onBlur?: () => void } = {}, required = false) => (
    <label className="grid grid-cols-[130px_minmax(0,1fr)] items-center gap-2 text-xs font-medium text-slate-600 ga-field">
      <span>{label}{required && <span className="text-rose-600"> *</span>}</span>
      <input {...props} value={header[key]} onChange={(event) => setHeader((current) => ({ ...current, [key]: event.target.value }))} className={input} />
    </label>
  );
  const table = (rows: (Item | ReturnLine)[], editable: boolean) => (
    <div className="max-h-56 min-h-28 overflow-auto rounded border border-slate-200 ga-scroll">
      <table className="w-full min-w-[820px] text-left text-[11px] ga-stack" style={stackLabels(touch ? [...itemColumns, "Acción"] : itemColumns)}>
        <thead className="sticky top-0 bg-[var(--orbix-brand)] text-[10px] text-white">
          <tr>{itemColumns.map((column) => <th key={column} className="px-2 py-1.5 font-semibold">{column}</th>)}{touch && <th className="px-2 py-1.5 font-semibold">Acción</th>}</tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.productId}
              onDoubleClick={editable ? undefined : () => addReturn(row)}
              onContextMenu={editable && savedId === null ? (event) => {
                event.preventDefault();
                setReturns((current) => current.filter((line) => line.productId !== row.productId));
              } : undefined}
              className={`border-b border-slate-100 ${editable ? "" : "cursor-pointer hover:bg-[var(--orbix-brand-soft)]"}`}
            >
              <td className="px-2 py-1">{row.nombre}</td>
              <td className="px-2 py-1">{row.marca}</td>
              <td className="px-2 py-1">
                {editable ? (
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    aria-label={`Cantidad a devolver de ${row.nombre}`}
                    readOnly={savedId !== null}
                    value={(row as ReturnLine).devolver}
                    onChange={(event) => setReturns((current) => current.map((line) => (line.productId === row.productId ? { ...line, devolver: event.target.value } : line)))}
                    className="h-6 w-20 rounded border border-slate-300 px-1 text-right"
                  />
                ) : row.cantidad.toFixed(2)}
              </td>
              <td className="px-2 py-1">{row.unidad}</td>
              <td className="px-2 py-1 text-right">{row.precio.toFixed(2)}</td>
              <td className="px-2 py-1 text-right">{lineDiscountPercent(row).toFixed(2)}</td>
              <td className="px-2 py-1 text-right">{row.descuento.toFixed(2)}</td>
              <td className="px-2 py-1 text-right">{(editable && savedId === null ? returnSubtotal(row as ReturnLine) : row.subtotal).toFixed(2)}</td>
              <td className="px-2 py-1">{expiry(row.vencimiento)}</td>
              <td className="px-2 py-1 text-right">{row.existencia.toFixed(2)}</td>
              {touch && (
                <td className="px-2 py-1">
                  {editable ? (
                    savedId === null && (
                      <button type="button" className="ga-row-button ga-row-button-bad" aria-label={`Quitar ${row.nombre}`} onClick={() => setReturns((current) => current.filter((line) => line.productId !== row.productId))}>Quitar</button>
                    )
                  ) : (
                    savedId === null && <button type="button" className="ga-row-button" aria-label={`Agregar ${row.nombre} a la devolución`} onClick={() => addReturn(row)}>Agregar</button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <h1 className="sr-only">Notas de crédito / débito</h1>
      {printHtml && <PrintPreview title="Nota de crédito / débito" html={printHtml} onClose={() => setPrintHtml(null)} />}
      <div className="flex items-start gap-3 ga-root ga-notes-root">
        <section className="note-print min-w-0 flex-1 space-y-3 rounded-lg border border-slate-300 bg-white p-3">
          <div className="note-no-print flex items-center justify-end gap-3 text-xs text-slate-600">
            <label className="flex cursor-pointer items-center gap-2">
              {panelOpen ? "Ocultar panel" : "Mostrar panel"}
              <input type="checkbox" role="switch" checked={panelOpen} onChange={(event) => setPanelOpen(event.target.checked)} />
            </label>
            <div className="relative">
              <button type="button" title="Opciones" aria-label="Opciones" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)} className="h-7 rounded border border-slate-300 px-2 font-bold">⋯</button>
              {menuOpen && (
                <div role="menu" className="absolute right-0 top-full z-30 mt-1 w-56 rounded border border-slate-300 bg-white py-1 shadow-lg">
                  <button type="button" role="menuitem" disabled title={siatPending} className="block w-full px-3 py-1.5 text-left text-slate-400">Verificar estado de nota</button>
                  <button type="button" role="menuitem" onClick={printNote} className="block w-full px-3 py-1.5 text-left hover:bg-slate-50">Vista preliminar</button>
                  <p className="px-3 py-1 font-semibold text-slate-500">Exportar</p>
                  <button type="button" role="menuitem" onClick={printNote} className="block w-full px-5 py-1.5 text-left hover:bg-slate-50">PDF</button>
                  <button type="button" role="menuitem" onClick={exportExcel} className="block w-full px-5 py-1.5 text-left hover:bg-slate-50">Excel</button>
                  <button type="button" role="menuitem" disabled title={siatPending} className="block w-full px-3 py-1.5 text-left text-slate-400">Obtener enlace de envío</button>
                </div>
              )}
            </div>
            <span>T.C.: <strong>{exchangeRate.toFixed(2)}</strong></span>
          </div>

          {error && <p role="alert" className="note-no-print rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
          {notice && <p role="status" className="note-no-print rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{notice}</p>}

          <div className="grid gap-2 lg:grid-cols-2">
            {field("NIT/CI/CEX:", "nit", { onBlur: lookupCustomer }, true)}
            {field("Factura No:", "facturaNo", { readOnly: true }, true)}
            {field("Nombre/Razón Social:", "nombre", {}, true)}
            {field("Fecha Factura:", "fechaFactura", { type: "date", readOnly: true })}
            {field("Nota No:", "notaNo", { readOnly: true })}
            {field("Fecha Nota:", "fechaNota", { type: "date" }, true)}
            {field("Glosa / Observación:", "glosa")}
          </div>

          <h2 className="text-xs font-bold text-slate-800">DATOS FACTURA ORIGINAL</h2>
          <p className="note-no-print flex items-center gap-1 text-[11px] text-slate-500 ga-hide-touch"><Lightbulb size={12} /> <strong>Tip:</strong> Haz <strong>doble clic</strong> en cualquier producto para agregarlo a la devolución</p>
          {touch && <p className="note-no-print text-[11px] text-slate-500"><Lightbulb size={12} className="inline" /> <strong>Tip:</strong> Toca <strong>Agregar</strong> en un producto para incluirlo en la devolución</p>}
          {table(items, false)}
          <div className="flex flex-wrap justify-end gap-x-5 gap-y-1 text-[11px] text-slate-600">
            <span>Adicional: 0.00</span>
            <span>Dto.: {items.reduce((sum, item) => sum + item.descuento, 0).toFixed(2)}</span>
            <span>Importe: {totals.importe.toFixed(2)}</span>
            <span>Dto. Porcentaje: <strong>{(totals.importe > 0 ? (totals.descuento / totals.importe) * 100 : 0).toFixed(2)}</strong></span>
            <span>Descuento General: <strong>{totals.descuento.toFixed(2)}</strong></span>
            <span>Monto Gift Card: <strong>0.00</strong></span>
            <span>Cantidad: <strong>{items.reduce((sum, item) => sum + item.cantidad, 0).toFixed(2)}</strong></span>
            <span>Saldo: <strong>0.00</strong></span>
            <span className="text-sm">Total Bs: <strong>{totals.total.toFixed(2)}</strong></span>
          </div>

          <h2 className="border-t border-slate-200 pt-2 text-xs font-bold text-slate-800">DATOS DE LA DEVOLUCIÓN O RESCISIÓN</h2>
          <p className="note-no-print text-[11px] text-slate-500 ga-hide-touch"><strong>Editable:</strong> Modifica la <strong>Cantidad</strong> <span className="text-rose-600">*</span> | <strong>Clic derecho</strong> para eliminar</p>
          {touch && <p className="note-no-print text-[11px] text-slate-500"><strong>Editable:</strong> Modifica la <strong>Cantidad</strong> <span className="text-rose-600">*</span> | Toca <strong>Quitar</strong> para eliminar</p>}
          {table(returns, true)}
          <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-1 text-[11px] text-slate-600">
            <span>Dto.: {returns.reduce((sum, line) => sum + (line.cantidad > 0 ? (line.descuento * Number(line.devolver || 0)) / line.cantidad : 0), 0).toFixed(2)}</span>
            <span>Importe: {amount.toFixed(2)}</span>
            <span>Dto. Porcentaje: <strong>{(amount > 0 ? (appliedDiscount / amount) * 100 : 0).toFixed(2)}</strong></span>
            <label className="flex items-center gap-1">
              <Scissors size={12} /> Descuento
              <input type="number" min="0" step="0.01" readOnly={savedId !== null} value={discount === "" ? minimumDiscount.toFixed(2) : discount} onChange={(event) => setDiscount(event.target.value)} onBlur={() => { if (savedId === null && Number(discount) < minimumDiscount) setDiscount(""); }} className="h-7 w-24 rounded border border-slate-300 px-2 text-right" />
            </label>
            <span>Cantidad: <strong>{returnQuantity.toFixed(2)}</strong></span>
            <span>Saldo: <strong>{appliedDiscount.toFixed(2)}</strong></span>
            <span className="text-sm">Total Bs: <strong>{returnTotal.toFixed(2)}</strong></span>
          </div>

          <div className="note-no-print flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2 ga-fill">
            <button type="button" onClick={newNote} className="h-9 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700">+ Nuevo</button>
            <button type="button" disabled={saving} onClick={() => void save()} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--orbix-brand)] px-3 text-xs font-semibold text-white disabled:opacity-50"><ClipboardList size={14} /> {saving ? "Guardando…" : "Guardar"}</button>
            <button type="button" onClick={printNote} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700"><Printer size={14} /> Imprimir</button>
            {savedId !== null && (
              <>
                <button type="button" disabled title={siatPending} className="h-9 rounded-md border border-slate-200 px-3 text-xs font-semibold text-slate-400">Anular</button>
                <button type="button" disabled title={siatPending} className="h-9 rounded-md border border-slate-200 px-3 text-xs font-semibold text-slate-400">Revertir</button>
              </>
            )}
          </div>
        </section>

        {panelOpen && (
          <aside className="w-[360px] shrink-0 space-y-2 rounded-lg border border-slate-300 bg-white p-2 text-xs ga-notes-aside">
            <div className="flex items-center gap-1" role="tablist">
              {(["nota", "venta"] as const).map((tab) => (
                <button key={tab} type="button" role="tab" aria-selected={panelTab === tab} onClick={() => { if (tab !== panelTab) { setPanelRows([]); setPanelTab(tab); } }} className={`h-8 rounded px-3 font-semibold ${panelTab === tab ? "bg-[var(--orbix-brand-soft)] text-[var(--orbix-brand)]" : "text-slate-600"}`}>
                  {tab === "nota" ? "Nota" : "Venta"}
                </button>
              ))}
              <button type="button" title="Actualizar" aria-label="Actualizar" onClick={() => setReloadKey((value) => value + 1)} className="ml-auto grid size-8 place-items-center rounded border border-slate-200"><Menu size={14} /></button>
            </div>
            <label className="grid grid-cols-[90px_1fr] items-center gap-2 ga-field">Periodo:
              <select value={filters.periodo} onChange={(event) => changePeriod(event.target.value)} className={input}>
                <option value="personalizado">Personalizado</option>
                <option value="hoy">Hoy</option>
                <option value="semana">Esta semana</option>
                <option value="mes">Este mes</option>
              </select>
            </label>
            <label className="grid grid-cols-[90px_1fr] items-center gap-2 ga-field">Fecha inicial:
              <input type="date" value={filters.desde} onChange={(event) => setFilters((current) => ({ ...current, desde: event.target.value, periodo: "personalizado" }))} className={input} />
            </label>
            <label className="grid grid-cols-[90px_1fr] items-center gap-2 ga-field">Fecha final:
              <input type="date" value={filters.hasta} onChange={(event) => setFilters((current) => ({ ...current, hasta: event.target.value, periodo: "personalizado" }))} className={input} />
            </label>
            {!phone && <p className="text-slate-500">Selecciona la columna que deseas buscar</p>}
            <div className="flex gap-1">
              {!phone && <select aria-label="Columna para buscar" value={filters.campo} onChange={(event) => setFilters((current) => ({ ...current, campo: event.target.value }))} className={`${input} !w-28`}>
                <option value="">--</option>
                <option value="nro_nota">Nro. Nota</option>
                <option value="nro_factura">Nro. Factura</option>
                <option value="nit">NIT</option>
                <option value="nombre">Nombre</option>
              </select>}
              <input aria-label="Buscar" placeholder={phone ? "Buscar nota, factura, NIT o nombre" : "Buscar"} value={filters.buscar} onChange={(event) => setFilters((current) => ({ ...current, buscar: event.target.value }))} className={input} />
            </div>
            <BotonesExportar className="justify-end" informe={() => {
              const nota = panelTab === "nota";
              return {
                title: nota ? "Notas de crédito/débito" : "Facturas para nota de crédito",
                tables: [{
                  headers: nota ? ["Nro. Nota", "Fecha Emisión", "Nro. Factura", "Fecha Factura", "NIT", "Nombre Fiscal"] : ["Nro. Factura", "Fecha Factura", "NIT", "Nombre Fiscal", "Total"],
                  rows: panelRows.map((row) => nota ? [row.nroNota ?? "", day(row.fechaEmision), row.facturaNo ?? "", day(row.fechaFactura), row.nit ?? "", row.nombre ?? ""] : [row.facturaNo ?? "", day(row.fechaFactura), row.nit ?? "", row.nombre ?? "", row.total?.toFixed(2) ?? ""]),
                }],
                summary: [["Desde", filters.desde || "-"], ["Hasta", filters.hasta || "-"], ...(filters.buscar.trim() ? [["Búsqueda", filters.buscar.trim()] as [string, string]] : [])],
              };
            }} />
            <div className="max-h-[55vh] overflow-auto rounded border border-slate-200 ga-scroll">
              <table className="w-full text-left text-[10px] ga-stack" style={stackLabels([...(panelTab === "nota" ? ["Nro. Nota", "Fecha Emisión", "Nro. Factura", "Fecha Factura", "NIT", "Nombre Fiscal"] : ["Nro. Factura", "Fecha Factura", "NIT", "Nombre Fiscal", "Total"]), "Acción"])}>
                <thead className="sticky top-0 bg-[var(--orbix-brand)] text-white">
                  <tr>
                    {(panelTab === "nota" ? ["Nro. Nota", "Fecha Emisión", "Nro. Factura", "Fecha Factura", "NIT", "Nombre Fiscal"] : ["Nro. Factura", "Fecha Factura", "NIT", "Nombre Fiscal", "Total"]).map((column) => <th key={column} className="px-1.5 py-1">{column}</th>)}
                    {touch && <th className="px-1.5 py-1">Acción</th>}
                  </tr>
                </thead>
                <tbody>
                  {panelRows.map((row) => (
                    <tr key={row.id} title="Doble clic para cargar" onDoubleClick={() => void (panelTab === "nota" ? loadNote(row.id) : loadSale(row.id))} className="cursor-pointer border-b border-slate-100 hover:bg-[var(--orbix-brand-soft)]">
                      {panelTab === "nota" ? (
                        <>
                          <td className="px-1.5 py-1">{row.nroNota}</td>
                          <td className="px-1.5 py-1">{day(row.fechaEmision)}</td>
                          <td className="px-1.5 py-1">{row.facturaNo}</td>
                          <td className="px-1.5 py-1">{day(row.fechaFactura)}</td>
                          <td className="px-1.5 py-1">{row.nit}</td>
                          <td className="px-1.5 py-1">{row.nombre}</td>
                        </>
                      ) : (
                        <>
                          <td className="px-1.5 py-1">{row.facturaNo}</td>
                          <td className="px-1.5 py-1">{day(row.fechaFactura)}</td>
                          <td className="px-1.5 py-1">{row.nit}</td>
                          <td className="px-1.5 py-1">{row.nombre}</td>
                          <td className="px-1.5 py-1 text-right">{row.total?.toFixed(2)}</td>
                        </>
                      )}
                      {touch && (
                        <td className="px-1.5 py-1">
                          <button type="button" className="ga-row-button" onClick={() => void (panelTab === "nota" ? loadNote(row.id) : loadSale(row.id))}>Cargar</button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </aside>
        )}
      </div>
    </>
  );
}
