"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  LoaderCircle,
  Printer,
  RefreshCw,
  Search,
  Undo2,
  X,
} from "lucide-react";
import { useRowContextMenu } from "@/components/row-context-menu";

type Branch = { id: number; nombre: string };
type Invoice = {
  id: number;
  numeroFactura: string | null;
  nombreCliente: string | null;
  nitCi: string | null;
  metodoPago: string;
  tipoVenta: string;
  estado: string;
  fecha: string;
  montoTotal: number;
  sucursalId: number | null;
  sucursal: { nombre: string } | null;
  vendedor: string;
  envio: string;
  estadoSiat: string | null;
  codigoEmision: number | null;
};
type InvoiceDetail = Invoice & {
  tipoDocumento: string | null;
  total: number;
  descuento: number;
  montoPago: number;
  cambio: number;
  montoEfectivo: number | null;
  montoTarjeta: number | null;
  montoTransferencia: number | null;
  montoDeposito: number | null;
  moneda: string;
  siatFactura: {
    estado: string;
    cuf: string | null;
    codigoRecepcion: string | null;
    codigoControl: string | null;
    codigoEmision: number | null;
  } | null;
  detalles: Array<{
    id: number;
    cantidad: number;
    precioUnitario: number;
    subtotal: number;
    esBonificacion: boolean;
    producto: { nombre: string; codigo: string | null };
  }>;
};
type Filters = {
  buscar: string;
  estado: string;
  tipoVenta: string;
  desde: string;
  hasta: string;
  sucursalId: string;
};
type HistoryData = {
  invoices: Invoice[];
  branches: Branch[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
};

const emptyFilters: Filters = {
  buscar: "",
  estado: "",
  tipoVenta: "",
  desde: "",
  hasta: "",
  sucursalId: "",
};
const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const dateTime = new Intl.DateTimeFormat("es-BO", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/La_Paz",
});
const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

function invoiceStatusClass(status: string) {
  if (status === "EMITIDA") return "bg-emerald-100 text-emerald-800";
  if (status.startsWith("ANULADA")) return "bg-rose-100 text-rose-800";
  if (status === "RECHAZADA" || status.startsWith("ERROR")) return "bg-rose-100 text-rose-800";
  return "bg-amber-100 text-amber-900";
}

export default function InvoiceHistoryPage() {
  const [draft, setDraft] = useState<Filters>(emptyFilters);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<HistoryData | null>(null);
  const [loadedQuery, setLoadedQuery] = useState("");
  const [error, setError] = useState("");
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<number | null>(null);
  const [detail, setDetail] = useState<InvoiceDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailModalOpen, setDetailModalOpen] = useState(false);

  const query = useMemo(() => {
    const params = new URLSearchParams({ pagina: String(page) });
    for (const [key, value] of Object.entries(filters)) {
      if (value.trim()) params.set(key, value.trim());
    }
    return params.toString();
  }, [filters, page]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/facturas?${query}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as HistoryData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo consultar el historial.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setData(result);
        setError("");
        setSelectedInvoiceId((current) =>
          current !== null && result.invoices.some((invoice) => invoice.id === current)
            ? current
            : null,
        );
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setData(null);
        setError(loadError instanceof Error ? loadError.message : "No se pudo consultar el historial.");
      })
      .finally(() => { if (active) setLoadedQuery(query); });
    return () => { active = false; };
  }, [query]);

  const loading = loadedQuery !== query;
  const selectedInvoice = data?.invoices.find((invoice) => invoice.id === selectedInvoiceId) ?? null;
  const invoiceContextMenu = useRowContextMenu<Invoice>((invoice) => {
    const retryAnulation = invoice.estado === "ERROR_ANULACION" || invoice.estado === "ANULADA_LOCALMENTE";
    const retryEmission = ["PENDIENTE_SIAT", "ERROR_CONEXION", "RECHAZADA"].includes(invoice.estado);
    return [
      {
        label: "Ver detalle",
        icon: <Eye size={14} />,
        onSelect: () => { void openInvoiceDetails(invoice.id); },
      },
      ...(retryAnulation || retryEmission
        ? [{
            label: retryAnulation ? "Reintentar anulación en SIAT" : "Reintentar emisión en SIAT",
            icon: <RefreshCw size={14} />,
            disabled: true,
            title: "La integración de emisión SIAT todavía no está conectada en ORBIX.",
          }]
        : []),
    ];
  });

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.desde && draft.hasta && draft.desde > draft.hasta) {
      setError("La fecha inicial no puede ser posterior a la fecha final.");
      return;
    }
    setError("");
    setPage(1);
    setFilters({ ...draft });
  }

  function updateDraft(key: keyof Filters, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function loadInvoiceDetail(invoiceId: number) {
    setDetailLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/facturas/${invoiceId}`, { cache: "no-store" });
      const result = await response.json() as { invoice?: InvoiceDetail; error?: string };
      if (!response.ok || !result.invoice) {
        throw new Error(result.error || "No se pudo cargar el detalle del comprobante.");
      }
      setDetail(result.invoice);
      return result.invoice;
    } catch (detailError) {
      setError(detailError instanceof Error ? detailError.message : "No se pudo cargar el detalle del comprobante.");
      return null;
    } finally {
      setDetailLoading(false);
    }
  }

  async function openInvoiceDetails(invoiceId: number) {
    setDetailModalOpen(true);
    setDetail(null);
    await loadInvoiceDetail(invoiceId);
  }

  function openDetails() {
    if (selectedInvoiceId !== null) void openInvoiceDetails(selectedInvoiceId);
  }

  async function printInvoice() {
    if (selectedInvoiceId === null) return;
    const invoice = detail?.id === selectedInvoiceId
      ? detail
      : await loadInvoiceDetail(selectedInvoiceId);
    if (!invoice) return;
    setDetailModalOpen(true);
    window.setTimeout(() => window.print(), 100);
  }

  function exportCsv() {
    if (!data?.invoices.length) return;
    const rows = [
      ["N.º", "Número de factura", "Fecha", "Cliente", "NIT/CI", "Vendedor", "Total (Bs)", "Estado", "Envío", "Estado SIAT", "Corresponde", "Pago", "Tipo"],
      ...data.invoices.map((invoice) => [
        invoice.id,
        invoice.numeroFactura ?? "",
        dateTime.format(new Date(invoice.fecha)),
        invoice.nombreCliente ?? "Consumidor final",
        invoice.nitCi ?? "",
        invoice.vendedor,
        invoice.montoTotal.toFixed(2),
        invoice.estado,
        invoice.envio,
        invoice.estadoSiat ?? "SIN REGISTRO",
        invoice.numeroFactura ?? "",
        invoice.metodoPago,
        invoice.tipoVenta,
      ]),
    ];
    const blob = new Blob(["\uFEFF", rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `historial-ventas-pagina-${page}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function clearFilters() {
    setDraft(emptyFilters);
    setFilters(emptyFilters);
    setPage(1);
    setError("");
  }

  return (
    <>
      <style jsx global>{`
        @media print {
          body * { visibility: hidden !important; }
          .invoice-print, .invoice-print * { visibility: visible !important; }
          .invoice-print {
            position: fixed !important;
            inset: 0 !important;
            width: 100% !important;
            padding: 24px !important;
            background: white !important;
            color: #0f172a !important;
          }
        }
      `}</style>
      <div className="space-y-4">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--orbix-brand)]">Ventas</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
              Historial de ventas / facturas
            </h1>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {loading ? "Consultando…" : `${data?.total.toLocaleString("es-BO") ?? 0} facturas`}
          </span>
        </header>

        {error && (
          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {error}
          </p>
        )}

        <form onSubmit={applyFilters} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="grid items-end gap-2 sm:grid-cols-2 xl:grid-cols-[145px_155px_155px_minmax(220px,1fr)_auto]">
            <label className="text-[11px] font-medium text-slate-600">
              Estado
              <select
                value={draft.estado}
                onChange={(event) => updateDraft("estado", event.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="">Todos</option>
                <option value="EMITIDA">Emitida</option>
                <option value="PENDIENTE_SIAT">Pendiente SIAT</option>
                <option value="ANULADA">Anulada</option>
                <option value="ANULADA_LOCALMENTE">Anulada localmente</option>
                <option value="ERROR_ANULACION">Error de anulación</option>
                <option value="ERROR_CONEXION">Error de conexión</option>
                <option value="RECHAZADA">Rechazada</option>
              </select>
            </label>
            <label className="text-[11px] font-medium text-slate-600">
              Desde
              <input
                type="date"
                value={draft.desde}
                max={draft.hasta || undefined}
                onChange={(event) => updateDraft("desde", event.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2 text-xs"
              />
            </label>
            <label className="text-[11px] font-medium text-slate-600">
              Hasta
              <input
                type="date"
                value={draft.hasta}
                min={draft.desde || undefined}
                onChange={(event) => updateDraft("hasta", event.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2 text-xs"
              />
            </label>
            <label className="text-[11px] font-medium text-slate-600">
              Buscar N.º factura / cliente / NIT
              <input
                value={draft.buscar}
                maxLength={100}
                onChange={(event) => updateDraft("buscar", event.target.value)}
                placeholder="Buscar…"
                className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2.5 text-xs"
              />
            </label>
            <button
              type="submit"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-[var(--orbix-brand)] px-4 text-xs font-semibold text-white hover:opacity-90"
            >
              <Search size={14} /> Buscar
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
            <details className="group">
              <summary className="cursor-pointer text-[11px] font-medium text-slate-600 hover:text-slate-900">
                Más filtros
              </summary>
              <div className="mt-2 grid gap-2 sm:grid-cols-2 sm:max-w-xl">
                <label className="text-[11px] font-medium text-slate-600">
                  Tipo
                  <select
                    value={draft.tipoVenta}
                    onChange={(event) => updateDraft("tipoVenta", event.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
                  >
                    <option value="">Todos</option>
                    <option value="FACTURA">Factura</option>
                    <option value="NOTA_VENTA">Nota de venta</option>
                  </select>
                </label>
                <label className="text-[11px] font-medium text-slate-600">
                  Sucursal
                  <select
                    value={draft.sucursalId}
                    onChange={(event) => updateDraft("sucursalId", event.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
                  >
                    <option value="">Todas las asignadas</option>
                    {data?.branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>{branch.nombre}</option>
                    ))}
                  </select>
                </label>
              </div>
            </details>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={clearFilters}
                className="h-8 rounded-md border border-slate-300 px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                Limpiar
              </button>
              <button
                type="button"
                onClick={exportCsv}
                disabled={!data?.invoices.length}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Download size={13} /> Exportar página
              </button>
            </div>
          </div>
        </form>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-700">Historial de ventas</h2>
            <span className="text-[11px] text-slate-500">
              {loading ? "Consultando…" : `${data?.invoices.length ?? 0} de ${data?.total.toLocaleString("es-BO") ?? 0} registros`}
            </span>
          </div>
          {loading ? (
            <div className="flex h-56 items-center justify-center gap-2 text-xs text-slate-500">
              <LoaderCircle size={15} className="animate-spin" /> Consultando historial…
            </div>
          ) : (data?.invoices.length ?? 0) === 0 ? (
            <p className="px-4 py-12 text-center text-xs text-slate-500">No hay comprobantes para los filtros seleccionados.</p>
          ) : (
            <div className="max-h-[calc(100vh-365px)] min-h-[300px] overflow-auto">
              <table className="w-full min-w-[1640px] border-collapse text-left text-[11px]">
                <thead className="sticky top-0 z-10 bg-[var(--orbix-brand)] text-[9px] uppercase tracking-wide text-white">
                  <tr>
                    <th className="w-16 border-r border-white/20 px-2 py-2 text-center font-semibold">N.º</th>
                    <th className="w-32 border-r border-white/20 px-2 py-2 font-semibold">N.º factura</th>
                    <th className="w-40 border-r border-white/20 px-2 py-2 font-semibold">Fecha y hora</th>
                    <th className="w-48 border-r border-white/20 px-2 py-2 font-semibold">Cliente</th>
                    <th className="w-32 border-r border-white/20 px-2 py-2 font-semibold">NIT / CI</th>
                    <th className="w-36 border-r border-white/20 px-2 py-2 font-semibold">Vendedor</th>
                    <th className="w-28 border-r border-white/20 px-2 py-2 text-right font-semibold">Total (Bs)</th>
                    <th className="w-32 border-r border-white/20 px-2 py-2 font-semibold">Estado</th>
                    <th className="w-24 border-r border-white/20 px-2 py-2 font-semibold">Envío</th>
                    <th className="w-32 border-r border-white/20 px-2 py-2 font-semibold">Estado SIAT</th>
                    <th className="w-32 border-r border-white/20 px-2 py-2 font-semibold">Corresponde</th>
                    <th className="w-28 border-r border-white/20 px-2 py-2 font-semibold">Pago</th>
                    <th className="w-28 px-2 py-2 font-semibold">Tipo</th>
                  </tr>
                </thead>
                <tbody>
                  {data!.invoices.map((invoice, index) => {
                    const selected = invoice.id === selectedInvoiceId;
                    return (
                      <tr
                        key={invoice.id}
                        aria-selected={selected}
                        tabIndex={0}
                        onClick={() => setSelectedInvoiceId(invoice.id)}
                        onContextMenu={(event) => {
                          setSelectedInvoiceId(invoice.id);
                          invoiceContextMenu.openContextMenu(event, invoice);
                        }}
                        onDoubleClick={() => {
                          setSelectedInvoiceId(invoice.id);
                          void openInvoiceDetails(invoice.id);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelectedInvoiceId(invoice.id);
                          }
                        }}
                        className={`cursor-pointer border-b border-slate-200 ${selected ? "bg-[var(--orbix-brand-soft)]" : index % 2 ? "bg-slate-50" : "bg-white"} hover:bg-[var(--orbix-brand-soft)]`}
                      >
                        <td className="border-r border-slate-200 px-2 py-1.5 text-center text-slate-500">#{invoice.id}</td>
                        <td className="border-r border-slate-200 px-2 py-1.5 font-medium text-slate-800">{invoice.numeroFactura ?? "—"}</td>
                        <td className="border-r border-slate-200 px-2 py-1.5 whitespace-nowrap text-slate-700">{dateTime.format(new Date(invoice.fecha))}</td>
                        <td className="border-r border-slate-200 px-2 py-1.5 text-slate-700">{invoice.nombreCliente ?? "Consumidor final"}</td>
                        <td className="border-r border-slate-200 px-2 py-1.5 text-slate-600">{invoice.nitCi ?? "Sin NIT/CI"}</td>
                        <td className="border-r border-slate-200 px-2 py-1.5 text-slate-700">{invoice.vendedor}</td>
                        <td className="border-r border-slate-200 px-2 py-1.5 text-right font-semibold tabular-nums text-slate-800">{money.format(invoice.montoTotal)}</td>
                        <td className="border-r border-slate-200 px-2 py-1.5">
                          <span className={`inline-flex rounded px-1.5 py-0.5 text-[9px] font-semibold ${invoiceStatusClass(invoice.estado)}`}>{invoice.estado}</span>
                        </td>
                        <td className="border-r border-slate-200 px-2 py-1.5 text-slate-600" title={invoice.codigoEmision === null ? undefined : `Código de emisión SIAT: ${invoice.codigoEmision}`}>
                          {invoice.envio}
                        </td>
                        <td className="border-r border-slate-200 px-2 py-1.5 text-slate-600">{invoice.estadoSiat ?? "—"}</td>
                        <td className="border-r border-slate-200 px-2 py-1.5 text-slate-600">{invoice.numeroFactura ?? `Venta #${invoice.id}`}</td>
                        <td className="border-r border-slate-200 px-2 py-1.5 text-slate-600">{invoice.metodoPago}</td>
                        <td className="px-2 py-1.5 text-slate-600">{invoice.tipoVenta === "NOTA_VENTA" ? "Nota de venta" : invoice.tipoVenta}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled
                title="La anulación SIAT requiere un flujo fiscal que no está disponible en este módulo."
                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-[10px] font-semibold text-slate-400 disabled:cursor-not-allowed"
              >
                Anular factura
              </button>
              <button
                type="button"
                disabled
                title="La reversión SIAT requiere un evento autorizado que no está disponible en este módulo."
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-[10px] font-semibold text-slate-400 disabled:cursor-not-allowed"
              >
                <Undo2 size={12} /> Reversión SIAT
              </button>
              <button
                type="button"
                disabled={!selectedInvoice || detailLoading}
                onClick={() => void openDetails()}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {detailLoading ? <LoaderCircle size={12} className="animate-spin" /> : <Eye size={12} />}
                Ver detalle
              </button>
              <button
                type="button"
                disabled={!selectedInvoice || detailLoading}
                onClick={() => void printInvoice()}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Printer size={12} /> Imprimir
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-[10px] font-semibold text-slate-700 disabled:opacity-40"
              >
                <ChevronLeft size={13} /> Anterior
              </button>
              <span className="whitespace-nowrap text-[10px] text-slate-500">
                Página {data?.page ?? page} de {data?.pages ?? 1}
              </span>
              <button
                type="button"
                disabled={page >= (data?.pages ?? 1) || loading}
                onClick={() => setPage((value) => value + 1)}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-[10px] font-semibold text-slate-700 disabled:opacity-40"
              >
                Siguiente <ChevronRight size={13} />
              </button>
            </div>
          </div>
          <p className="border-t border-slate-100 px-3 py-1.5 text-[9px] text-slate-500">
            La anulación y reversión fiscal permanecen bloqueadas hasta contar con validación y confirmación de SIAT.
          </p>
        </section>

        {invoiceContextMenu.contextMenu}
        {detailModalOpen && (
          <div
            className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-3"
            role="dialog"
            aria-modal="true"
            aria-labelledby="invoice-detail-title"
            onClick={() => setDetailModalOpen(false)}
          >
            <section
              className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <div>
                  <p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--orbix-brand)]">Detalle del comprobante</p>
                  <h2 id="invoice-detail-title" className="text-sm font-semibold text-slate-900">
                    {detail ? detail.numeroFactura ?? `Venta #${detail.id}` : "Cargando comprobante…"}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!detail}
                    onClick={() => void printInvoice()}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
                  >
                    <Printer size={13} /> Imprimir
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailModalOpen(false)}
                    aria-label="Cerrar detalle"
                    className="grid size-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
              {detailLoading ? (
                <div className="flex h-40 items-center justify-center gap-2 text-sm text-slate-500">
                  <LoaderCircle size={16} className="animate-spin" /> Cargando detalle…
                </div>
              ) : detail ? (
                <article className="invoice-print space-y-4 p-4">
                  <div className="grid gap-x-6 gap-y-2 sm:grid-cols-3">
                    <p className="text-xs"><span className="text-slate-500">Fecha:</span> {dateTime.format(new Date(detail.fecha))}</p>
                    <p className="text-xs"><span className="text-slate-500">Cliente:</span> {detail.nombreCliente ?? "Consumidor final"}</p>
                    <p className="text-xs"><span className="text-slate-500">NIT / CI:</span> {detail.nitCi ?? "Sin NIT/CI"}</p>
                    <p className="text-xs"><span className="text-slate-500">Vendedor:</span> {detail.vendedor}</p>
                    <p className="text-xs"><span className="text-slate-500">Sucursal:</span> {detail.sucursal?.nombre ?? "Sucursal"}</p>
                    <p className="text-xs"><span className="text-slate-500">Estado:</span> {detail.estado}</p>
                    {detail.siatFactura?.cuf && (
                      <p className="break-all text-xs sm:col-span-3"><span className="text-slate-500">CUF:</span> {detail.siatFactura.cuf}</p>
                    )}
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[580px] text-left text-xs">
                      <thead className="bg-[var(--orbix-brand)] text-[9px] uppercase text-white">
                        <tr>
                          <th className="px-3 py-2">Producto</th>
                          <th className="px-3 py-2">Código</th>
                          <th className="px-3 py-2 text-right">Cantidad</th>
                          <th className="px-3 py-2 text-right">Precio unitario</th>
                          <th className="px-3 py-2 text-right">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {detail.detalles.map((line) => (
                          <tr key={line.id}>
                            <td className="px-3 py-2">{line.producto.nombre}{line.esBonificacion ? " · Bonificación" : ""}</td>
                            <td className="px-3 py-2 text-slate-500">{line.producto.codigo ?? "—"}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{line.cantidad}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{money.format(line.precioUnitario)}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{money.format(line.subtotal)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <dl className="ml-auto grid max-w-sm grid-cols-2 gap-x-5 gap-y-1 text-xs">
                    <dt className="text-slate-500">Subtotal</dt><dd className="text-right tabular-nums">{money.format(detail.total)}</dd>
                    <dt className="text-slate-500">Descuento</dt><dd className="text-right tabular-nums">-{money.format(detail.descuento)}</dd>
                    <dt className="border-t border-slate-200 pt-1 font-semibold">Total</dt><dd className="border-t border-slate-200 pt-1 text-right font-semibold tabular-nums">{money.format(detail.montoTotal)}</dd>
                    <dt className="text-slate-500">Pago ({detail.metodoPago})</dt><dd className="text-right tabular-nums">{money.format(detail.montoPago)}</dd>
                    <dt className="text-slate-500">Cambio</dt><dd className="text-right tabular-nums">{money.format(detail.cambio)}</dd>
                  </dl>
                </article>
              ) : (
                <p className="p-6 text-center text-sm text-slate-500">No se pudo cargar el comprobante.</p>
              )}
            </section>
          </div>
        )}
      </div>
    </>
  );
}
