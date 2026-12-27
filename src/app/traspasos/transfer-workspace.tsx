"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, Plus, Printer, RotateCw, Send, X } from "lucide-react";
import { PrintPreview, tableReportHtml } from "@/components/print-preview";
import { useTouchLayout } from "@/lib/use-touch-layout";

type Branch = { id: number; nombre: string };
type Product = { id: number; nombre: string; codigo: string | null; codigoBarras: string | null; granel: boolean; existencia: number };
type Transfer = {
  id: number;
  codigo: string | null;
  estado: string;
  observacion: string | null;
  createdAt: string;
  sucursalOrigenId: number;
  sucursalDestinoId: number;
  sucursalOrigen: { nombre: string };
  sucursalDestino: { nombre: string };
  detalles: { idProducto: number; cantidad: number; producto: { nombre: string } }[];
  puedeRecibir: boolean;
  puedeCancelar: boolean;
};
type TransferData = { branches: Branch[]; originId: number | null; products: Product[]; transfers: Transfer[] };

const statusLabels: Record<string, string> = { EN_TRANSITO: "En tránsito", RECIBIDO: "Recibido", CANCELADO: "Cancelado" };
const productList = (transfer: Transfer) =>
  transfer.detalles.map((detail) => `${detail.producto.nombre} (${detail.cantidad})`).join(", ");
type TransferLine = { productId: number; quantity: number };
// Fecha de Bolivia, no la UTC (después de las 20:00 salía el día siguiente).
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" });
const localDay = (value: string) => dayFormat.format(new Date(value));

export function TransferWorkspace() {
  const layout = useTouchLayout();
  const touch = layout !== "desktop";
  const mobile = layout === "mobile";
  const [data, setData] = useState<TransferData>({ branches: [], originId: null, products: [], transfers: [] });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("TODOS");
  const [preview, setPreview] = useState<string | null>(null);
  const [destinationId, setDestinationId] = useState("");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [observation, setObservation] = useState("");
  const [lines, setLines] = useState<TransferLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    const response = await fetch("/api/traspasos", { cache: "no-store" });
    const result = (await response.json()) as TransferData & { error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudieron cargar los traspasos.");
    setData(result);
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/traspasos", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as TransferData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar los traspasos.");
        if (active) {
          setData(result);
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Error al cargar traspasos.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // El origen es siempre la sucursal activa.
  const originId = data.originId;
  const origin = data.branches.find((branch) => branch.id === originId);
  const term = search.trim().toLowerCase();
  const matches = term.length < 2 || productId
    ? []
    : data.products
        .filter((product) => `${product.nombre} ${product.codigo ?? ""} ${product.codigoBarras ?? ""}`.toLowerCase().includes(term))
        .slice(0, 15);
  const shownTransfers = data.transfers.filter((transfer) => statusFilter === "TODOS" || transfer.estado === statusFilter);

  async function refresh() {
    setError("");
    try {
      await load();
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Error al cargar traspasos.");
    }
  }

  function print() {
    if (!shownTransfers.length) {
      setError("No hay traspasos para imprimir.");
      return;
    }
    setPreview(tableReportHtml({
      company: "ORBIX",
      title: "Listado de traspasos",
      headers: ["ID", "Fecha", "Origen", "Destino", "Productos", "Estado"],
      rows: shownTransfers.map((transfer) => [
        transfer.id,
        localDay(transfer.createdAt),
        transfer.sucursalOrigen.nombre,
        transfer.sucursalDestino.nombre,
        productList(transfer),
        statusLabels[transfer.estado] ?? transfer.estado,
      ]),
      summary: [
        ["Filtro estado", statusFilter === "TODOS" ? "Todos" : statusLabels[statusFilter]],
        ["Total traspasos", String(shownTransfers.length)],
      ],
    }));
  }

  function addLine() {
    const id = Number(productId);
    const amount = Number(quantity);
    const product = data.products.find((item) => item.id === id);
    if (!product) {
      setError("Seleccione un producto");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0 || (!product.granel && !Number.isInteger(amount))) {
      setError("Ingresa una cantidad válida.");
      return;
    }
    setError("");
    setLines((current) => {
      const existing = current.find((line) => line.productId === id);
      return existing
        ? current.map((line) => line.productId === id ? { ...line, quantity: line.quantity + amount } : line)
        : [...current, { productId: id, quantity: amount }];
    });
    setProductId("");
    setSearch("");
    setQuantity("1");
  }

  async function createTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!lines.length) {
      setError("Agregue al menos un producto");
      return;
    }
    if (!originId || !destinationId) {
      setError("Seleccione la sucursal destino");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/traspasos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          originId,
          destinationId: Number(destinationId),
          observation,
          items: lines,
        }),
      });
      const result = (await response.json()) as { transfer?: { codigo: string }; error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo enviar el traspaso.");
      setSuccess(`${result.transfer?.codigo ?? "Traspaso"} enviado. El stock queda reservado hasta recepción o cancelación.`);
      setLines([]);
      setObservation("");
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo enviar el traspaso.");
    } finally {
      setSaving(false);
    }
  }

  async function processTransfer(id: number, action: "RECIBIR" | "CANCELAR") {
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await fetch("/api/traspasos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo procesar el traspaso.");
      setSuccess(action === "RECIBIR" ? "Traspaso recibido e inventario actualizado." : "Traspaso cancelado y stock devuelto al origen.");
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "No se pudo procesar el traspaso.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`space-y-7 ${touch ? "ge-tr" : ""}`}>
      {touch && (
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Inventario</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Traspasos</h1>
          <p className="mt-2 text-sm text-slate-500">Al enviar, las unidades salen del stock de origen; la sucursal destino debe confirmar la recepción.</p>
        </header>
      )}
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Cargando traspasos…</div>
      ) : (
        <>
          <form onSubmit={createTransfer} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-slate-900">Nuevo traspaso entre sucursales</h2>
            <div className="grid items-end gap-3 md:grid-cols-[1fr_1fr_1.4fr_auto]">
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Origen (sucursal actual)
                <input readOnly value={origin?.nombre ?? ""} className="h-10 w-full rounded-xl border border-slate-200 bg-slate-100 px-3 text-sm" />
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Destino *
                <select value={destinationId} onChange={(event) => setDestinationId(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                  <option value="">Seleccione…</option>
                  {data.branches.filter((branch) => branch.id !== originId).map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Observación
                <input maxLength={500} value={observation} onChange={(event) => setObservation(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              </label>
              <button disabled={saving} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"><Send size={15} />{saving ? "Procesando…" : "Enviar traspaso"}</button>
            </div>
            <div className="grid items-end gap-3 md:grid-cols-[1fr_120px_auto]">
              <div className="relative">
                <input
                  value={search}
                  onChange={(event) => { setSearch(event.target.value); setProductId(""); }}
                  onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); if (productId) addLine(); } }}
                  placeholder="Buscar producto... *"
                  aria-label="Buscar producto"
                  autoComplete="off"
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
                />
                {matches.length > 0 && (
                  <div className="absolute z-10 max-h-48 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                    {matches.map((product) => (
                      <button key={product.id} type="button" onClick={() => { setProductId(String(product.id)); setSearch(product.nombre); }} className="block w-full border-b border-slate-100 px-3 py-1.5 text-left text-xs hover:bg-emerald-50">
                        {product.nombre} <span className="text-slate-400">({product.existencia} en stock)</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <input type="number" min="1" step="any" value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="Cant. *" aria-label="Cantidad" className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              <button type="button" onClick={addLine} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Plus size={16} />Agregar</button>
            </div>
            {lines.length > 0 && (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                {lines.map((line) => (
                  <div key={line.productId} className="flex items-center gap-3 px-4 py-3 text-sm">
                    <span className="flex-1">{data.products.find((product) => product.id === line.productId)?.nombre}</span>
                    <span>{line.quantity}</span>
                    <button type="button" aria-label="Quitar producto" onClick={() => setLines((current) => current.filter((item) => item.productId !== line.productId))} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"><X size={16} /></button>
                  </div>
                ))}
              </div>
            )}
          </form>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-3">
              <h2 className="font-semibold text-slate-900">Traspasos</h2>
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filtrar por estado" className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm">
                <option value="TODOS">Todos</option>
                {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              <button type="button" onClick={() => void refresh()} aria-label="Recargar" title="Recargar" className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-700"><RotateCw size={15} /></button>
              <button type="button" onClick={print} title="Imprimir lista" className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-600 px-4 text-sm font-semibold text-white"><Printer size={15} />Imprimir</button>
            </div>
            {mobile && (
              <div className="ge-cards">
                {shownTransfers.map((transfer) => (
                  <article key={transfer.id} className="ge-card">
                    <header>
                      <strong>Traspaso #{transfer.id}<small>{localDay(transfer.createdAt)}</small></strong>
                      <span className="ge-badge" data-kind={transfer.estado}>{statusLabels[transfer.estado] ?? transfer.estado}</span>
                    </header>
                    <div className="ge-card-grid">
                      <div><span>Origen</span><b>{transfer.sucursalOrigen.nombre}</b></div>
                      <div><span>Destino</span><b>{transfer.sucursalDestino.nombre}</b></div>
                      <div className="ge-wide"><span>Productos</span><b>{productList(transfer)}</b></div>
                      {transfer.observacion && <div className="ge-wide"><span>Observación</span><b>{transfer.observacion}</b></div>}
                    </div>
                    {(transfer.puedeRecibir || transfer.puedeCancelar) && (
                      <footer>
                        {transfer.puedeRecibir && <button type="button" disabled={saving} onClick={() => void processTransfer(transfer.id, "RECIBIR")} className="ge-ok"><Check size={16} /> Recibir</button>}
                        {transfer.puedeCancelar && <button type="button" disabled={saving} onClick={() => void processTransfer(transfer.id, "CANCELAR")} className="ge-danger"><X size={16} /> Cancelar</button>}
                      </footer>
                    )}
                  </article>
                ))}
              </div>
            )}
            <div className={`overflow-x-auto ${touch ? "ge-tr-table" : ""}`}>
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>{["ID", "Fecha", "Origen", "Destino", "Productos", "Estado", "Acciones"].map((title) => <th key={title} className="px-4 py-3 font-medium">{title}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shownTransfers.map((transfer) => (
                    <tr key={transfer.id}>
                      <td className="px-4 py-3">{transfer.id}</td>
                      <td className="whitespace-nowrap px-4 py-3">{localDay(transfer.createdAt)}</td>
                      <td className="px-4 py-3">{transfer.sucursalOrigen.nombre}</td>
                      <td className="px-4 py-3">{transfer.sucursalDestino.nombre}</td>
                      <td className="px-4 py-3" title={transfer.observacion ?? ""}>{productList(transfer)}</td>
                      <td className="px-4 py-3">{statusLabels[transfer.estado] ?? transfer.estado}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {transfer.puedeRecibir && <button type="button" aria-label="Recibir traspaso" title="Recibir" disabled={saving} onClick={() => void processTransfer(transfer.id, "RECIBIR")} className="mr-1 rounded bg-emerald-700 p-1.5 text-white disabled:opacity-50"><Check size={14} /></button>}
                        {transfer.puedeCancelar && <button type="button" aria-label="Cancelar traspaso" title="Cancelar" disabled={saving} onClick={() => void processTransfer(transfer.id, "CANCELAR")} className="rounded bg-rose-600 p-1.5 text-white disabled:opacity-50"><X size={14} /></button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {shownTransfers.length === 0 && <p className="px-5 py-10 text-center text-sm text-slate-500">Todavía no hay traspasos.</p>}
          </section>
        </>
      )}
      {preview && <PrintPreview title="Listado de traspasos" html={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}
