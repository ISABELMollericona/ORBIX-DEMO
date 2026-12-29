"use client";

import { desktopApi, savedTicketPrinter, shareWhatsappDocument } from "@/lib/desktop";
import { PrintFormatSelector } from "@/components/print-format-selector";
import { comprobanteTicketHtml } from "@/lib/impresion/ventas-ticket";
import { PrintPreview } from "@/components/print-preview";
import { empresaActual, fetchEmpresaImpresion } from "@/lib/impresion/empresa-cliente";
import { comprobanteCartaHtml, descuentosComprobante } from "@/lib/impresion/ventas-carta";
import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
 
  Eye,
  LoaderCircle,
  Mail,
  MessageCircle,
  MoreVertical,
  Printer,
  RefreshCw,
  Search,
  Undo2,
  X,
} from "lucide-react";
import { useRowContextMenu } from "@/components/row-context-menu";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { stackLabels } from "@/app/reportes/stack-labels";
import { BotonesExportar, type Informe } from "@/components/exportar";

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
  leyenda: string | null;
  nitInvalido: boolean;
  total: number;
  descuento: number;
  montoPago: number;
  cambio: number;
  montoEfectivo: number | null;
  montoTarjeta: number | null;
  montoTransferencia: number | null;
  montoDeposito: number | null;
  moneda: string;
  cliente: { correo: string | null; telefono: string | null; complemento: string | null } | null;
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
    descuentoValor: number | null;
    producto: { nombre: string; codigo: string | null; unidadMedida: { nombre: string } | null };
    lote: { numeroLote: string; fechaVencimiento: string | null } | null;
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
const cancelReasons = [
  ["1", "Factura mal emitida"],
  ["3", "Datos de emisión incorrectos"],
  ["4", "Factura devuelta"],
] as const;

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
  const [printHtml, setPrintHtml] = useState<string | null>(null);
  const [chooseFormat, setChooseFormat] = useState(false);
  const [reverting, setReverting] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [share, setShare] = useState<"correo" | "whatsapp" | null>(null);
  const [shareTo, setShareTo] = useState("");
  const [shareMessage, setShareMessage] = useState("");
  const [shareError, setShareError] = useState("");
  const [sending, setSending] = useState(false);
  const mobileCards = useTouchLayout() !== "desktop";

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
  }, [query, reloadKey]);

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
      // En celular y tablet los botones del pie quedan debajo de todas las fichas.
      ...(mobileCards
        ? [
            {
              label: "Imprimir",
              icon: <Printer size={14} />,
              onSelect: () => { setSelectedInvoiceId(invoice.id); setChooseFormat(true); },
            },
            {
              label: "Anular factura",
              icon: <X size={14} />,
              disabled: invoice.estado.startsWith("ANULADA"),
              onSelect: () => { setCancelTarget(invoice); setCancelReason(""); setCancelError(""); setNotice(""); },
            },
            {
              label: "Reversión SIAT",
              icon: <Undo2 size={14} />,
              disabled: !canRevert(invoice),
              onSelect: () => { void revertCancel(invoice); },
            },
          ]
        : []),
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

  async function printInvoice(format: "letter" | "thermal") {
    setChooseFormat(false);
    if (selectedInvoiceId === null) return;
    const invoice = detail?.id === selectedInvoiceId
      ? detail
      : await loadInvoiceDetail(selectedInvoiceId);
    if (!invoice) return;
    // Con factura de Impuestos se imprime la factura fiscal, no el comprobante.
    if (invoice.siatFactura?.cuf) {
      const response = await fetch(`/api/siat/imprimir/${invoice.id}?formato=${format === "letter" ? "carta" : "ticket"}`, { cache: "no-store" });
      if (response.ok) setPrintHtml(await response.text());
      else setError("No se pudo preparar la factura para imprimir.");
      return;
    }
    const emp = (await fetchEmpresaImpresion()) ?? empresaActual();
    setPrintHtml(format === "letter"
      ? comprobanteCartaHtml(invoice, emp)
      : comprobanteTicketHtml(invoice, emp, { widthMm: savedTicketPrinter()?.widthMm }));
  }

  // Reversión: la factura anulada en Impuestos vuelve a estar vigente (una sola vez).
  const canRevert = (invoice: Invoice | null) => invoice !== null && invoice.estado.startsWith("ANULADA") && ["ANULADA", "REVERTIDA"].includes(invoice.estadoSiat ?? "");

  async function revertCancel(invoice: Invoice) {
    if (!canRevert(invoice) || reverting) return;
    if (!window.confirm(`¿Revertir la anulación de ${invoice.numeroFactura ?? `#${invoice.id}`}? Solo se puede una vez. El stock no vuelve a descontarse.`)) return;
    setReverting(true);
    setNotice("");
    setError("");
    try {
      const response = await fetch(`/api/facturas/${invoice.id}/revertir`, { method: "POST" });
      const result = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo revertir la anulación.");
      setNotice(result.message ?? "Anulación revertida.");
      setReloadKey((key) => key + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo revertir la anulación.");
    } finally {
      setReverting(false);
    }
  }

  function openCancel() {
    if (!selectedInvoice || selectedInvoice.estado.startsWith("ANULADA")) return;
    setCancelTarget(selectedInvoice);
    setCancelReason("");
    setCancelError("");
    setNotice("");
  }

  async function confirmCancel() {
    if (!cancelTarget) return;
    if (!cancelReason) {
      setCancelError("Debe seleccionar un motivo de anulación.");
      return;
    }
    setCancelling(true);
    setCancelError("");
    try {
      const response = await fetch(`/api/facturas/${cancelTarget.id}/anular`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigoMotivo: Number(cancelReason) }),
      });
      const result = await response.json() as { message?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo anular la venta.");
      setCancelTarget(null);
      setDetail(null);
      setDetailModalOpen(false);
      setNotice(result.message ?? "");
      setReloadKey((value) => value + 1);
    } catch (error) {
      setCancelError(error instanceof Error ? error.message : "No se pudo anular la venta.");
    } finally {
      setCancelling(false);
    }
  }

  function openShare(channel: "correo" | "whatsapp") {
    if (!detail) return;
    const documentName = detail.tipoVenta === "NOTA_VENTA" ? "Nota de Venta" : "Factura";
    setShare(channel);
    setShareError("");
    setShareTo((channel === "correo" ? detail.cliente?.correo : detail.cliente?.telefono) ?? "");
    setShareMessage(
      `Hola ${detail.nombreCliente ?? ""}, te compartimos tu ${documentName} ${detail.numeroFactura ?? detail.id} por Bs ${detail.montoTotal.toFixed(2)}.`,
    );
  }

  async function submitShare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    setShareError("");
    if (share === "whatsapp") {
      let number = shareTo.replace(/\D+/g, "");
      if (number.startsWith("00")) number = number.slice(2);
      if (number.length === 8 && /^[67]/.test(number)) number = `591${number}`;
      if (number.length < 10 || number.length > 15) {
        setShareError("Escribe un número válido con código de país. Ej.: 59171234567 o un celular de 8 dígitos.");
        return;
      }
      if (desktopApi()) {
        // En el escritorio se adjunta el PDF del documento abierto.
        setShare(null);
        setDetailModalOpen(true);
        window.setTimeout(() => void shareWhatsappDocument({
          nombre: `Documento ${detail.numeroFactura ?? detail.id}`,
          telefono: number,
          mensaje: shareMessage,
        }), 300);
        return;
      }
      window.open(`https://wa.me/${number}?text=${encodeURIComponent(shareMessage)}`, "_blank", "noopener,noreferrer");
      setShare(null);
      return;
    }
    setSending(true);
    try {
      const response = await fetch(`/api/facturas/${detail.id}/enviar-correo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ correo: shareTo.trim() }),
      });
      const result = await response.json() as { message?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo enviar el correo.");
      setShare(null);
      setDetailModalOpen(false);
      setNotice(result.message ?? "");
    } catch (sendError) {
      setShareError(sendError instanceof Error ? sendError.message : "No se pudo enviar el correo.");
    } finally {
      setSending(false);
    }
  }

  // Todas las páginas del filtro aplicado, no solo la que se ve.
  async function informe(): Promise<Informe> {
    const invoices: Invoice[] = [];
    for (let current = 1; current <= 400; current += 1) {
      const params = new URLSearchParams(query);
      params.set("pagina", String(current));
      params.set("exportar", "1");
      const response = await fetch(`/api/facturas?${params}`, { cache: "no-store" });
      const result = await response.json() as HistoryData & { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo consultar el historial.");
      invoices.push(...result.invoices);
      if (current >= result.pages) break;
    }
    const applied = Object.entries(filters).filter(([, value]) => value.trim()).map(([key, value]): [string, string] => [{ desde: "Desde", hasta: "Hasta" }[key] ?? key.charAt(0).toUpperCase() + key.slice(1), /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split("-").reverse().join("/") : value]);
    return {
      title: "Historial de ventas",
      tables: [{
        headers: ["N.º", "N.º factura", "Fecha", "Cliente", "NIT/CI", "Vendedor", "Total (Bs)", "Estado", "Envío", "Estado SIAT", "Pago", "Tipo"],
        rows: invoices.map((invoice) => [invoice.id, invoice.numeroFactura ?? "", dateTime.format(new Date(invoice.fecha)), invoice.nombreCliente ?? "Consumidor final", invoice.nitCi ?? "", invoice.vendedor, invoice.montoTotal.toFixed(2), invoice.estado, invoice.envio, invoice.estadoSiat ?? "", invoice.metodoPago, invoice.tipoVenta === "NOTA_VENTA" ? "Nota de venta" : invoice.tipoVenta]),
      }],
      summary: [...applied, ["Registros", String(invoices.length)], ["Total sin anuladas (Bs)", invoices.filter((invoice) => !invoice.estado.startsWith("ANULADA")).reduce((total, invoice) => total + invoice.montoTotal, 0).toFixed(2)]],
    };
  }

  function clearFilters() {
    setDraft(emptyFilters);
    setFilters(emptyFilters);
    setPage(1);
    setError("");
  }

  return (
    <>
      <div className="space-y-4 ga-root">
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

        {notice && (
          <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            {notice}
          </p>
        )}

        <form onSubmit={applyFilters} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm ga-filters">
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
            <details className="group ga-more">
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
            <div className="flex gap-2 ga-fill">
              <button
                type="button"
                onClick={clearFilters}
                className="h-8 rounded-md border border-slate-300 px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                Limpiar
              </button>
              <BotonesExportar informe={informe} disabled={!data?.invoices.length} />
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
            <>
            {mobileCards && (
              <div className="ga-cards">
                {data!.invoices.map((invoice) => (
                  <article key={invoice.id} data-selected={invoice.id === selectedInvoiceId} className="ga-card" onClick={() => setSelectedInvoiceId(invoice.id)}>
                    <div className="ga-card-head">
                      <strong>{invoice.numeroFactura ?? `Venta #${invoice.id}`}</strong>
                      <span className={`ga-badge ${invoiceStatusClass(invoice.estado)}`}>{invoice.estado}</span>
                    </div>
                    <p className="ga-card-line">{invoice.nombreCliente ?? "Consumidor final"} · {invoice.nitCi ?? "Sin NIT/CI"}</p>
                    <div className="ga-card-grid">
                      <span>Fecha <strong>{dateTime.format(new Date(invoice.fecha))}</strong></span>
                      <span>Total <strong>{money.format(invoice.montoTotal)}</strong></span>
                      <span>Pago <strong>{invoice.metodoPago}</strong></span>
                      <span>Tipo <strong>{invoice.tipoVenta === "NOTA_VENTA" ? "Nota de venta" : invoice.tipoVenta}</strong></span>
                    </div>
                    <div className="ga-card-actions">
                      <button type="button" className="ga-card-action" onClick={(event) => { event.stopPropagation(); setSelectedInvoiceId(invoice.id); void openInvoiceDetails(invoice.id); }}>
                        <Eye size={14} /> Ver detalle
                      </button>
                      <button type="button" className="ga-card-more" aria-label={`Acciones de ${invoice.numeroFactura ?? `venta ${invoice.id}`}`} onClick={(event) => { setSelectedInvoiceId(invoice.id); invoiceContextMenu.openContextMenu(event, invoice); }}>
                        <MoreVertical size={20} aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
            <div className="max-h-[calc(100vh-365px)] min-h-[300px] overflow-auto ga-scroll ga-table-wrap">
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
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 ga-footer">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!selectedInvoice || selectedInvoice.estado.startsWith("ANULADA")}
                onClick={openCancel}
                className="h-8 rounded-md border border-rose-300 bg-white px-2.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Anular factura
              </button>
              <button
                type="button"
                disabled={!canRevert(selectedInvoice) || reverting}
                onClick={() => { if (selectedInvoice) void revertCancel(selectedInvoice); }}
                title="Vuelve vigente una factura anulada en Impuestos (una sola vez)."
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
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
                onClick={() => setChooseFormat(true)}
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
        </section>

        {invoiceContextMenu.contextMenu}
        {cancelTarget && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-3 orbix-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="cancel-title">
            <div className="w-full max-w-lg rounded-xl bg-white px-6 py-5 shadow-2xl orbix-modal orbix-modal-scroll">
              <h3 id="cancel-title" className="text-base font-semibold text-rose-600">Anular Factura</h3>
              <p className="mt-2 text-sm text-slate-600">
                <strong>Factura #{cancelTarget.id}</strong> — Cliente: {cancelTarget.nombreCliente ?? "Consumidor final"} — Total: Bs {cancelTarget.montoTotal.toFixed(2)}
                <span className="mt-1 block text-xs text-rose-600">Esta acción es irreversible. Se revertirá el stock y se anulará el asiento contable.</span>
              </p>
              <label className="mt-3 block text-sm font-semibold text-slate-800">
                Motivo de anulación: <span className="text-rose-600">*</span>
                <select
                  value={cancelReason}
                  onChange={(event) => setCancelReason(event.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm font-normal"
                >
                  <option value="">Seleccionar motivo...</option>
                  {cancelReasons.map(([code, label]) => (
                    <option key={code} value={code}>{code} — {label}</option>
                  ))}
                </select>
              </label>
              {cancelError && <p role="alert" className="mt-2 rounded border border-rose-200 bg-rose-50 p-2 text-xs text-rose-700">{cancelError}</p>}
              <div className="mt-4 flex justify-end gap-3">
                <button type="button" disabled={cancelling} onClick={() => setCancelTarget(null)} className="h-9 rounded-md border border-slate-300 px-4 text-sm font-semibold text-slate-700">Cancelar</button>
                <button type="button" disabled={cancelling} onClick={() => void confirmCancel()} className="h-9 rounded-md bg-rose-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
                  {cancelling ? "Anulando..." : "Confirmar Anulación"}
                </button>
              </div>
            </div>
          </div>
        )}
        {detailModalOpen && (
          <div
            className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-3 orbix-modal-overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="invoice-detail-title"
            onClick={() => setDetailModalOpen(false)}
          >
            <section
              className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white shadow-2xl orbix-modal orbix-modal-scroll"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 ga-modal-head">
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
                    onClick={() => setChooseFormat(true)}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
                  >
                    <Printer size={13} /> Imprimir
                  </button>
                  <button type="button" disabled={!detail} onClick={() => openShare("correo")} title="Enviar documento por correo" aria-label="Enviar documento por correo" className="grid size-8 place-items-center rounded-md border border-slate-300 text-slate-700 disabled:opacity-40">
                    <Mail size={13} />
                  </button>
                  <button type="button" disabled={!detail} onClick={() => openShare("whatsapp")} title="Enviar documento por WhatsApp" aria-label="Enviar documento por WhatsApp" className="grid size-8 place-items-center rounded-md border border-slate-300 text-emerald-700 disabled:opacity-40">
                    <MessageCircle size={13} />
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
                <article className="space-y-4 p-4">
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
                    <table className="w-full min-w-[580px] text-left text-xs ga-stack" style={stackLabels(["Producto", "Código", "Cantidad", "Lote/Vencimiento", "Precio unitario", "Subtotal"])}>
                      <thead className="bg-[var(--orbix-brand)] text-[9px] uppercase text-white">
                        <tr>
                          <th className="px-3 py-2">Producto</th>
                          <th className="px-3 py-2">Código</th>
                          <th className="px-3 py-2 text-right">Cantidad</th>
                          <th className="px-3 py-2">Lote/Vencimiento</th>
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
                            <td className="px-3 py-2">
                              {line.lote?.numeroLote ?? "-"}
                              {line.lote?.fechaVencimiento && (
                                <span className="block text-[10px] text-slate-500">
                                  {new Date(line.lote.fechaVencimiento).toLocaleDateString("es-BO", { timeZone: "UTC" })}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">{money.format(line.precioUnitario)}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{money.format(line.subtotal)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <dl className="ml-auto grid max-w-sm grid-cols-2 gap-x-5 gap-y-1 text-xs">
                    <dt className="text-slate-500">Subtotal</dt><dd className="text-right tabular-nums">{money.format(descuentosComprobante(detail).subtotal)}</dd>
                    <dt className="text-slate-500">Descuento</dt><dd className="text-right tabular-nums">-{money.format(descuentosComprobante(detail).descuento)}</dd>
                    <dt className="border-t border-slate-200 pt-1 font-semibold">Total</dt><dd className="border-t border-slate-200 pt-1 text-right font-semibold tabular-nums">{money.format(detail.montoTotal)}</dd>
                    <dt className="text-slate-500">Pago ({detail.metodoPago})</dt><dd className="text-right tabular-nums">{money.format(detail.montoPago)}</dd>
                    <dt className="text-slate-500">Cambio</dt><dd className="text-right tabular-nums">{money.format(detail.cambio)}</dd>
                  </dl>
                </article>
              ) : (
                <p className="p-6 text-center text-sm text-slate-500">No se pudo cargar el comprobante.</p>
              )}
              <div className="flex justify-end border-t border-slate-200 px-4 py-3">
                <button type="button" onClick={() => setDetailModalOpen(false)} className="h-9 rounded-md border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50">Cerrar</button>
              </div>
            </section>
          </div>
        )}
        {share && detail && (
          <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/50 p-3 orbix-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="share-title">
            <form onSubmit={submitShare} noValidate className="w-full max-w-md space-y-3 rounded-xl bg-white p-5 shadow-2xl orbix-modal orbix-modal-scroll">
              <h3 id="share-title" className="text-base font-semibold text-slate-900">
                Enviar {detail.tipoVenta === "NOTA_VENTA" ? "Nota de Venta" : "Factura"} {share === "correo" ? "por correo" : "por WhatsApp"}
              </h3>
              {share === "correo" ? (
                <>
                  <p className="text-xs text-slate-500">Escribe el correo del destinatario. Se enviará el documento seleccionado.</p>
                  <label className="block text-xs font-medium text-slate-600">
                    Correo electrónico <span className="text-rose-600">*</span>
                    <input type="email" maxLength={254} autoComplete="email" value={shareTo} onChange={(event) => setShareTo(event.target.value)} className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm" />
                  </label>
                </>
              ) : (
                <>
                  <label className="block text-xs font-medium text-slate-600">
                    Número de WhatsApp <span className="text-rose-600">*</span>
                    <input type="tel" inputMode="tel" maxLength={25} placeholder="Ej.: 71234567 o 59171234567" value={shareTo} onChange={(event) => setShareTo(event.target.value)} className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm" />
                    <small className="mt-1 block text-slate-500">Celulares de Bolivia de 8 dígitos se completan con 591. Para otro país escribe su código.</small>
                  </label>
                  <label className="block text-xs font-medium text-slate-600">
                    Mensaje
                    <textarea rows={3} maxLength={1500} value={shareMessage} onChange={(event) => setShareMessage(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
                  </label>
                </>
              )}
              {shareError && <p role="alert" className="rounded border border-rose-200 bg-rose-50 p-2 text-xs text-rose-700">{shareError}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" disabled={sending} onClick={() => setShare(null)} className="h-9 rounded-md border border-slate-300 px-4 text-xs font-semibold text-slate-700">Cancelar</button>
                <button type="submit" disabled={sending} className="h-9 rounded-md bg-emerald-600 px-4 text-xs font-semibold text-white disabled:opacity-50">
                  {share === "whatsapp" ? "Abrir WhatsApp" : sending ? "Enviando correo..." : "Enviar"}
                </button>
              </div>
            </form>
          </div>
        )}
      {chooseFormat && <PrintFormatSelector onSelect={(format) => void printInvoice(format)} onClose={() => setChooseFormat(false)} />}
      {printHtml && <PrintPreview title={detail?.numeroFactura ?? "Comprobante"} html={printHtml} onClose={() => setPrintHtml(null)} />}
      </div>
    </>
  );
}
