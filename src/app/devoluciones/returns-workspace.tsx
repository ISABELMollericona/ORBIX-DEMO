"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Archive, Check, X } from "lucide-react";

type Invoice = {
  id: number;
  fecha: string;
  nombreCliente: string | null;
  montoTotal: number;
  detalles: {
    id: number;
    idProducto: number;
    idLote: number | null;
    cantidad: number;
    cantidadDisponible: number;
    precioUnitario: number;
    producto: { nombre: string; granel: boolean };
    lote: { numeroLote: string; fechaVencimiento: string | null } | null;
  }[];
};
type ReturnRequest = {
  id: number;
  idFactura: number;
  idProducto: number;
  idDetalleFactura: number | null;
  cantidad: number;
  motivo: string | null;
  estado: string;
  observacion: string | null;
  createdAt: string;
  factura: { nombreCliente: string | null };
  producto: { nombre: string };
  lote: { numeroLote: string } | null;
};
type ReturnData = { invoices: Invoice[]; returns: ReturnRequest[] };
const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });

export function ReturnsWorkspace() {
  const [data, setData] = useState<ReturnData>({ invoices: [], returns: [] });
  const [invoiceId, setInvoiceId] = useState("");
  const [detailId, setDetailId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const selectedInvoice = data.invoices.find((invoice) => String(invoice.id) === invoiceId);
  const returnableDetails = useMemo(
    () => selectedInvoice?.detalles.filter((detail) => !detail.producto.granel && detail.cantidadDisponible > 0) ?? [],
    [selectedInvoice],
  );
  const selectedDetail = returnableDetails.find((detail) => String(detail.id) === detailId);

  async function load() {
    const response = await fetch("/api/devoluciones", { cache: "no-store" });
    const result = (await response.json()) as ReturnData & { error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudieron cargar las devoluciones.");
    setData(result);
    setInvoiceId((current) => current || String(result.invoices[0]?.id ?? ""));
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/devoluciones", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as ReturnData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar las devoluciones.");
        if (active) {
          setData(result);
          setInvoiceId(String(result.invoices[0]?.id ?? ""));
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Error al cargar devoluciones.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function requestReturn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await fetch("/api/devoluciones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceId: Number(invoiceId),
          detailId: Number(detailId),
          quantity: Number(quantity),
          reason,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo registrar la solicitud.");
      setSuccess("Solicitud de devolución creada. La reposición y el reembolso requieren autorización.");
      setReason("");
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "No se pudo registrar la solicitud.");
    } finally {
      setSaving(false);
    }
  }

  async function processReturn(id: number, action: "APROBAR" | "RECHAZAR") {
    const observation = action === "RECHAZAR" ? window.prompt("Motivo del rechazo") : null;
    if (action === "RECHAZAR" && (!observation || observation.trim().length < 2)) return;
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await fetch("/api/devoluciones", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, observation }),
      });
      const result = (await response.json()) as { error?: string; refund?: number };
      if (!response.ok) throw new Error(result.error || "No se pudo procesar la devolución.");
      setSuccess(action === "APROBAR"
        ? `Devolución aprobada. Reembolso registrado: ${money.format(result.refund ?? 0)}.`
        : "Solicitud rechazada.");
      await load();
    } catch (processError) {
      setError(processError instanceof Error ? processError.message : "No se pudo procesar la devolución.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Ventas</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Devoluciones</h1>
        <p className="mt-2 text-sm text-slate-500">Solicitudes solo para notas de venta no fiscales. La aprobación repone inventario y registra el reembolso en caja.</p>
      </header>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Cargando devoluciones…</div>
      ) : (
        <>
          <form onSubmit={requestReturn} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-2">
            <label className="space-y-1 text-xs font-medium text-slate-600">
              Nota de venta
              <select required value={invoiceId} onChange={(event) => { setInvoiceId(event.target.value); setDetailId(""); setQuantity("1"); }} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                <option value="">Seleccionar comprobante</option>
                {data.invoices.map((invoice) => <option key={invoice.id} value={invoice.id}>Nota #{invoice.id} · {invoice.nombreCliente ?? "Consumidor final"} · {money.format(invoice.montoTotal)}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600">
              Producto y lote
              <select required value={detailId} onChange={(event) => { setDetailId(event.target.value); setQuantity("1"); }} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                <option value="">Seleccionar producto y lote</option>
                {returnableDetails.map((detail) => <option key={detail.id} value={detail.id}>{detail.producto.nombre} · {detail.lote ? `Lote ${detail.lote.numeroLote}` : "Sin lote"} · disponibles {detail.cantidadDisponible}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600">
              Unidades
              <input required type="number" min="1" max={selectedDetail?.cantidadDisponible ?? 1} step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600">
              Motivo
              <input maxLength={250} value={reason} onChange={(event) => setReason(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" placeholder="Describe el motivo" />
            </label>
            <div className="md:col-span-2">
              <button disabled={saving || !invoiceId || !detailId || !selectedDetail || Number(quantity) > (selectedDetail?.cantidadDisponible ?? 0)} className="h-10 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{saving ? "Procesando…" : "Solicitar devolución"}</button>
              <p className="mt-2 text-xs text-slate-500">Las devoluciones de productos a granel y facturas SIAT requieren flujos adicionales.</p>
            </div>
          </form>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4"><Archive size={17} className="text-emerald-700" /><h2 className="font-semibold text-slate-900">Solicitudes recientes</h2></div>
            {data.returns.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">Todavía no hay devoluciones registradas.</p> : (
              <div className="divide-y divide-slate-100">
                {data.returns.map((item) => (
                  <article key={item.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-800">{item.producto.nombre} × {item.cantidad}{item.lote ? ` · Lote ${item.lote.numeroLote}` : ""} · Nota #{item.idFactura}</p>
                      <p className="mt-1 text-xs text-slate-500">{item.factura.nombreCliente ?? "Consumidor final"} · {item.estado} · {item.motivo ?? "Sin motivo"}</p>
                      {item.observacion && <p className="mt-1 text-xs text-slate-500">{item.observacion}</p>}
                    </div>
                    {item.estado === "PENDIENTE" && (
                      <div className="flex gap-2">
                        <button disabled={saving} onClick={() => void processReturn(item.id, "APROBAR")} className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white disabled:opacity-50"><Check size={14} />Aprobar y reembolsar</button>
                        <button disabled={saving} onClick={() => void processReturn(item.id, "RECHAZAR")} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 disabled:opacity-50"><X size={14} />Rechazar</button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
