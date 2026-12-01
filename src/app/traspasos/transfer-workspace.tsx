"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowRightLeft, Check, Plus, X } from "lucide-react";

type Branch = { id: number; nombre: string };
type Product = { id: number; nombre: string; codigo: string | null; granel: boolean };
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
type TransferData = { branches: Branch[]; products: Product[]; transfers: Transfer[] };
type TransferLine = { productId: number; quantity: number };

export function TransferWorkspace() {
  const [data, setData] = useState<TransferData>({ branches: [], products: [], transfers: [] });
  const [originId, setOriginId] = useState("");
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
    setOriginId((current) => current || String(result.branches[0]?.id ?? ""));
    setDestinationId((current) =>
      current || String(result.branches.find((branch) => String(branch.id) !== originId)?.id ?? ""),
    );
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/traspasos", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as TransferData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar los traspasos.");
        if (active) {
          setData(result);
          setOriginId(String(result.branches[0]?.id ?? ""));
          setDestinationId(String(result.branches[1]?.id ?? ""));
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

  function addLine() {
    const id = Number(productId);
    const amount = Number(quantity);
    const product = data.products.find((item) => item.id === id);
    if (!product || !Number.isFinite(amount) || amount <= 0 || (!product.granel && !Number.isInteger(amount))) {
      setError("Selecciona un producto y una cantidad válida.");
      return;
    }
    setError("");
    setLines((current) => {
      const existing = current.find((line) => line.productId === id);
      return existing
        ? current.map((line) => line.productId === id ? { ...line, quantity: line.quantity + amount } : line)
        : [...current, { productId: id, quantity: amount }];
    });
  }

  async function createTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!lines.length || !originId || !destinationId || originId === destinationId) {
      setError("Selecciona sucursales distintas y agrega al menos un producto.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/traspasos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          originId: Number(originId),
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
    <div className="space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Inventario</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Traspasos</h1>
        <p className="mt-2 text-sm text-slate-500">Al enviar, las unidades salen del stock de origen; la sucursal destino debe confirmar la recepción.</p>
      </header>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Cargando traspasos…</div>
      ) : (
        <>
          <form onSubmit={createTransfer} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="grid gap-3 md:grid-cols-3">
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Origen
                <select required value={originId} onChange={(event) => setOriginId(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                  {data.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Destino
                <select required value={destinationId} onChange={(event) => setDestinationId(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                  <option value="">Seleccionar sucursal</option>
                  {data.branches.filter((branch) => String(branch.id) !== originId).map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Observación
                <input maxLength={500} value={observation} onChange={(event) => setObservation(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" placeholder="Opcional" />
              </label>
            </div>
            <div className="grid items-end gap-3 md:grid-cols-[1fr_150px_auto]">
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Producto
                <select value={productId} onChange={(event) => setProductId(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                  <option value="">Seleccionar producto</option>
                  {data.products.map((product) => <option key={product.id} value={product.id}>{product.codigo ? `${product.codigo} · ` : ""}{product.nombre}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Cantidad
                <input type="number" min="0.01" step="0.01" value={quantity} onChange={(event) => setQuantity(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              </label>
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
            <button disabled={saving || !originId || !destinationId || originId === destinationId} className="h-10 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{saving ? "Procesando…" : "Enviar traspaso"}</button>
          </form>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4"><ArrowRightLeft size={17} className="text-emerald-700" /><h2 className="font-semibold text-slate-900">Traspasos recientes</h2></div>
            {data.transfers.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">Todavía no hay traspasos.</p> : (
              <div className="divide-y divide-slate-100">
                {data.transfers.map((transfer) => (
                  <article key={transfer.id} className="space-y-3 px-5 py-4">
                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                      <div>
                        <p className="font-semibold text-slate-800">{transfer.codigo ?? `TR-${transfer.id}`} · {transfer.sucursalOrigen.nombre} → {transfer.sucursalDestino.nombre}</p>
                        <p className="mt-1 text-xs text-slate-500">{new Date(transfer.createdAt).toLocaleString("es-BO")} · {transfer.estado}</p>
                      </div>
                      <div className="flex gap-2">
                        {transfer.puedeRecibir && <button disabled={saving} onClick={() => void processTransfer(transfer.id, "RECIBIR")} className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white disabled:opacity-50"><Check size={14} />Recibir</button>}
                        {transfer.puedeCancelar && <button disabled={saving} onClick={() => void processTransfer(transfer.id, "CANCELAR")} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 disabled:opacity-50"><X size={14} />Cancelar</button>}
                      </div>
                    </div>
                    <p className="text-xs text-slate-600">{transfer.detalles.map((detail) => `${detail.producto.nombre} × ${detail.cantidad}`).join(" · ")}{transfer.observacion ? ` · ${transfer.observacion}` : ""}</p>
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
