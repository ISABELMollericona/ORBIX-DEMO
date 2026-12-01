"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ClipboardList, Plus, Trash2 } from "lucide-react";

type Supplier = { id: number; nombreFiscal: string };
type Product = { id: number; codigo: string | null; nombre: string; precioCompra: number };
type DraftLine = { key: number; productId: string; quantity: string; unitCost: string; expiryDate: string };
type OrderLine = { idProducto: number; producto: string; cantidad: number; precioUnitario: number; subtotal: number; fechaVencimiento: string | null };
type Order = {
  id: number;
  nroPedido: string | null;
  proveedor: string;
  fechaPedido: string;
  estado: string;
  total: number;
  descuento: number;
  observacion: string | null;
  detalles: OrderLine[];
};
type PageData = { suppliers: Supplier[]; products: Product[]; orders: Order[] };

const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });

function readOrderDraft(): {
  supplierName: string;
  supplierId: string;
  discount: number;
  observation: string;
  lines: DraftLine[];
} {
  if (typeof window === "undefined") {
    return { supplierName: "", supplierId: "", discount: 0, observation: "", lines: [] };
  }
  try {
    const raw = window.localStorage.getItem("pedidoTemporal");
    if (!raw) return { supplierName: "", supplierId: "", discount: 0, observation: "", lines: [] };
    const draft = JSON.parse(raw) as {
      supplierName?: string;
      supplierId?: string;
      discount?: number;
      observation?: string;
      lines?: DraftLine[];
      savedAt?: number;
    };
    if (draft.savedAt && Date.now() - draft.savedAt > 7 * 24 * 60 * 60 * 1000) {
      window.localStorage.removeItem("pedidoTemporal");
      return { supplierName: "", supplierId: "", discount: 0, observation: "", lines: [] };
    }
    return {
      supplierName: draft.supplierName ?? "",
      supplierId: draft.supplierId ?? "",
      discount: draft.discount ?? 0,
      observation: draft.observation ?? "",
      lines: Array.isArray(draft.lines) ? draft.lines : [],
    };
  } catch {
    window.localStorage.removeItem("pedidoTemporal");
    return { supplierName: "", supplierId: "", discount: 0, observation: "", lines: [] };
  }
}

export default function PurchaseOrdersPage() {
  const router = useRouter();
  const [data, setData] = useState<PageData>({ suppliers: [], products: [], orders: [] });
  const [supplierId, setSupplierId] = useState(() => readOrderDraft().supplierId);
  const [supplierName, setSupplierName] = useState(() => readOrderDraft().supplierName);
  const [discount, setDiscount] = useState(() => readOrderDraft().discount);
  const [observation, setObservation] = useState(() => readOrderDraft().observation);
  const [lines, setLines] = useState<DraftLine[]>(() => readOrderDraft().lines);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingOrderId, setEditingOrderId] = useState<number | null>(null);
  const total = useMemo(() => lines.reduce(
    (sum, line) => sum + Number(line.quantity || 0) * Number(line.unitCost || 0),
    0,
  ), [lines]);
  const payable = Math.max(0, total - discount);

  useEffect(() => {
    let active = true;
    void fetch("/api/pedidos", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as PageData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar los pedidos.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setData(result);
        if (result.suppliers.length) {
          setSupplierId(String(result.suppliers[0].id));
          setSupplierName((current) => current || result.suppliers[0].nombreFiscal);
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los pedidos.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    window.localStorage.setItem("pedidoTemporal", JSON.stringify({
      supplierName,
      supplierId,
      discount,
      observation,
      lines,
      savedAt: Date.now(),
    }));
  }, [supplierName, supplierId, discount, observation, lines]);

  function addLine() {
    setLines((current) => [...current, {
      key: Date.now() + current.length,
      productId: "",
      quantity: "1",
      unitCost: "",
      expiryDate: "",
    }]);
  }

  function updateLine(key: number, patch: Partial<DraftLine>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const response = await fetch(editingOrderId ? `/api/pedidos/${editingOrderId}` : "/api/pedidos", {
        method: editingOrderId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: Number(supplierId),
          supplierName,
          discount,
          observation,
          items: lines.map((line) => ({
            productId: Number(line.productId),
            quantity: Number(line.quantity),
            unitCost: Number(line.unitCost),
            expiryDate: line.expiryDate || null,
          })),
        }),
      });
      const result = await response.json() as { error?: string; order?: Order };
      if (!response.ok || !result.order) throw new Error(result.error || "No se pudo crear el pedido.");
      setData((current) => ({ ...current, orders: [result.order!, ...current.orders].slice(0, 100) }));
      setLines([]);
      setObservation("");
      setDiscount(0);
      window.localStorage.removeItem("pedidoTemporal");
      setEditingOrderId(null);
      setNotice(editingOrderId ? "Pedido actualizado." : `${result.order.nroPedido} guardado como pendiente. La recepción debe registrarse desde Compras.`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo crear el pedido.");
    } finally {
      setSaving(false);
    }
  }

  async function editOrder(order: Order) {
    setEditingOrderId(order.id);
    setSupplierName(order.proveedor);
    setSupplierId("");
    setDiscount(order.descuento ?? 0);
    setObservation(order.observacion ?? "");
    setLines(order.detalles.map((detail, index) => ({
      key: Date.now() + index,
      productId: String(detail.idProducto),
      quantity: String(detail.cantidad),
      unitCost: String(detail.precioUnitario),
      expiryDate: detail.fechaVencimiento ?? "",
    })));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function cancelOrder(order: Order) {
    if (!window.confirm(`¿Anular el pedido ${order.nroPedido ?? `#${order.id}`}?`)) return;
    try {
      const response = await fetch(`/api/pedidos/${order.id}`, { method: "DELETE" });
      const result = (await response.json()) as { error?: string; success?: boolean };
      if (!response.ok || !result.success) throw new Error(result.error || "No se pudo anular el pedido.");
      setData((current) => ({ ...current, orders: current.orders.map((item) => item.id === order.id ? { ...item, estado: "ANULADO" } : item) }));
      setNotice("Pedido anulado.");
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "No se pudo anular el pedido.");
    }
  }

  async function convertOrder(order: Order) {
    try {
      const response = await fetch(`/api/pedidos/${order.id}`, { method: "POST" });
      const result = (await response.json()) as { error?: string; success?: boolean; purchaseDraft?: unknown };
      if (!response.ok || !result.success) throw new Error(result.error || "No se pudo convertir el pedido.");
      window.sessionStorage.setItem("orbix_order_to_purchase", JSON.stringify(result.purchaseDraft));
      router.push("/compras");
    } catch (conversionError) {
      setError(conversionError instanceof Error ? conversionError.message : "No se pudo convertir el pedido.");
    }
  }

  function printSavedOrder(order: Order) {
    const rows = order.detalles.map((detail) =>
      `<tr><td>${detail.producto}</td><td style="text-align:right">${detail.cantidad}</td><td style="text-align:right">${money.format(detail.precioUnitario)}</td><td style="text-align:right">${money.format(detail.subtotal)}</td></tr>`,
    ).join("");
    const printWindow = window.open("", "_blank", "noopener,noreferrer");
    if (!printWindow) {
      setError("Permite ventanas emergentes para imprimir el pedido.");
      return;
    }
    printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${order.nroPedido ?? `Pedido #${order.id}`}</title><style>body{font-family:Arial,sans-serif;margin:24px;font-size:12px}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #ddd;padding:7px;text-align:left}.summary{text-align:right;margin:12px 0}@media print{body{margin:0}}</style></head><body><h1>Pedido ${order.nroPedido ?? `#${order.id}`}</h1><p>Proveedor: ${order.proveedor}</p><p>Fecha: ${new Date(order.fechaPedido).toLocaleDateString("es-BO")}</p><table><thead><tr><th>Producto</th><th style="text-align:right">Cantidad</th><th style="text-align:right">P. unitario</th><th style="text-align:right">Subtotal</th></tr></thead><tbody>${rows}</tbody></table><div class="summary">Descuento: ${money.format(order.descuento ?? 0)}<br><strong>Total: ${money.format(order.total)}</strong></div></body></html>`);
    printWindow.document.close();
    printWindow.focus();
    window.setTimeout(() => printWindow.print(), 300);
  }

  function printOrder() {
    if (!lines.length) {
      setError("Agrega al menos un artículo antes de imprimir.");
      return;
    }
    const rows = lines.map((line) => {
      const product = data.products.find((item) => item.id === Number(line.productId));
      const quantity = Number(line.quantity || 0);
      const unitCost = Number(line.unitCost || 0);
      return `<tr><td>${product?.nombre ?? "Producto"}</td><td style="text-align:right">${quantity}</td><td style="text-align:right">${money.format(unitCost)}</td><td style="text-align:right">${money.format(quantity * unitCost)}</td></tr>`;
    }).join("");
    const printWindow = window.open("", "_blank", "noopener,noreferrer");
    if (!printWindow) {
      setError("Permite ventanas emergentes para imprimir el pedido.");
      return;
    }
    printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Pedido de compra</title><style>body{font-family:Arial,sans-serif;font-size:12px;margin:24px}h1{font-size:18px}.summary{margin:12px 0}.summary div{display:flex;justify-content:space-between;border-bottom:1px solid #eee;padding:4px 0}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #ddd;padding:7px;text-align:left}@media print{body{margin:0}}</style></head><body><h1>Pedido de compra</h1><div class="summary"><div><span>Proveedor</span><strong>${supplierName || "Sin especificar"}</strong></div><div><span>Subtotal</span><strong>${money.format(total)}</strong></div><div><span>Descuento</span><strong>${money.format(discount)}</strong></div><div><span>Total</span><strong>${money.format(payable)}</strong></div></div><table><thead><tr><th>Producto</th><th style="text-align:right">Cantidad</th><th style="text-align:right">P. unitario</th><th style="text-align:right">Subtotal</th></tr></thead><tbody>${rows}</tbody></table></body></html>`);
    printWindow.document.close();
    printWindow.focus();
    window.setTimeout(() => printWindow.print(), 300);
  }

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Abastecimiento</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Pedidos a proveedores</h1>
          <p className="mt-2 text-sm text-slate-500">Crea y consulta pedidos persistidos. Registrar un pedido no modifica las existencias.</p>
        </div>
        <div className="flex items-center gap-4">
          {editingOrderId && (
            <button type="button" onClick={() => { setEditingOrderId(null); setLines([]); setObservation(""); setDiscount(0); }} className="text-sm font-semibold text-slate-600 hover:text-slate-900">Cancelar edición</button>
          )}
          <button type="button" onClick={printOrder} className="text-sm font-semibold text-slate-600 hover:text-slate-900">Imprimir pedido</button>
          <Link href="/compras" className="text-sm font-semibold text-emerald-700 hover:text-emerald-900">Registrar recepción de compra</Link>
        </div>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{notice}</p>}

      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-slate-900">Nuevo pedido</h2>
        {loading ? <p className="text-sm text-slate-500">Cargando catálogo y proveedores…</p> : (
          <>
            <div className="grid gap-3 md:grid-cols-3">
              <label className="block text-xs font-medium text-slate-600">
                Proveedor
                <input
                  required
                  maxLength={200}
                  value={supplierName}
                  onChange={(event) => setSupplierName(event.target.value)}
                  placeholder="Nombre del proveedor"
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
                />
                {data.suppliers.length > 0 && (
                  <select
                    value={supplierId}
                    onChange={(event) => {
                      setSupplierId(event.target.value);
                      const supplier = data.suppliers.find((item) => item.id === Number(event.target.value));
                      if (supplier) setSupplierName(supplier.nombreFiscal);
                    }}
                    className="mt-2 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                  >
                    <option value="">Proveedor existente</option>
                    {data.suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.nombreFiscal}</option>)}
                  </select>
                )}
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Descuento (Bs)
                <input type="number" min="0" max="1000000" step="0.01" value={discount} onChange={(event) => setDiscount(Number(event.target.value))} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Observación
                <input maxLength={500} value={observation} onChange={(event) => setObservation(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              </label>
            </div>
            <div className="space-y-2">
              {lines.map((line) => (
                <div key={line.key} className="grid gap-2 rounded-xl bg-slate-50 p-3 md:grid-cols-[minmax(0,1fr)_120px_150px_150px_40px]">
                  <label className="text-xs font-medium text-slate-600">
                    Producto
                    <select required value={line.productId} onChange={(event) => {
                      const product = data.products.find((item) => item.id === Number(event.target.value));
                      updateLine(line.key, { productId: event.target.value, unitCost: product ? String(product.precioCompra) : "" });
                    }} className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm">
                      <option value="">Selecciona producto</option>
                      {data.products.map((product) => <option key={product.id} value={product.id}>{product.nombre}{product.codigo ? ` · ${product.codigo}` : ""}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-medium text-slate-600">
                    Cantidad
                    <input required type="number" min="1" max="100000" step="1" value={line.quantity} onChange={(event) => updateLine(line.key, { quantity: event.target.value })} className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm" />
                  </label>
                  <label className="text-xs font-medium text-slate-600">
                    Costo unitario
                    <input required type="number" min="0.01" max="1000000" step="0.01" value={line.unitCost} onChange={(event) => updateLine(line.key, { unitCost: event.target.value })} className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm" />
                  </label>
                  <label className="text-xs font-medium text-slate-600">
                    Vencimiento
                    <input type="date" value={line.expiryDate} onChange={(event) => updateLine(line.key, { expiryDate: event.target.value })} className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm" />
                  </label>
                  <button type="button" onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))} aria-label="Quitar línea" className="mt-5 grid size-9 place-items-center rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-700"><Trash2 size={15} /></button>
                </div>
              ))}
              <button type="button" onClick={addLine} disabled={data.products.length === 0} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Plus size={15} /> Añadir producto</button>
            </div>
            <div className="flex flex-col justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
              <p className="text-sm text-slate-600">
                Subtotal: <strong className="text-slate-950">{money.format(total)}</strong>
                <span className="mx-2 text-slate-300">·</span>
                Descuento: <strong className="text-slate-950">{money.format(discount)}</strong>
                <span className="mx-2 text-slate-300">·</span>
                Total: <strong className="text-slate-950">{money.format(payable)}</strong>
              </p>
              <button type="submit" disabled={saving || !supplierName.trim() || lines.length === 0 || payable <= 0} className="h-10 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Guardando…" : "Crear pedido pendiente"}</button>
            </div>
            {data.suppliers.length === 0 && <p className="text-sm text-amber-700">Registra un proveedor activo antes de crear pedidos.</p>}
          </>
        )}
      </form>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
          <ClipboardList size={17} className="text-emerald-700" />
          <h2 className="text-sm font-semibold text-slate-800">Historial reciente</h2>
          <span className="ml-auto text-xs text-slate-500">Hasta 100 pedidos</span>
        </div>
        {data.orders.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-medium">Pedido</th><th className="px-5 py-3 font-medium">Proveedor</th><th className="px-5 py-3 font-medium">Productos</th><th className="px-5 py-3 font-medium">Fecha</th><th className="px-5 py-3 font-medium">Estado</th><th className="px-5 py-3 text-right font-medium">Descuento</th><th className="px-5 py-3 text-right font-medium">Total</th><th className="px-5 py-3 text-right font-medium">Acciones</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.orders.map((order) => (
                  <tr key={order.id}>
                    <td className="px-5 py-3.5 font-semibold text-slate-800">{order.nroPedido || `Pedido #${order.id}`}</td>
                    <td className="px-5 py-3.5 text-slate-600">{order.proveedor}</td>
                    <td className="max-w-[360px] px-5 py-3.5 text-slate-600">{order.detalles.map((item) => `${item.producto} × ${item.cantidad}`).join(", ")}</td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-slate-500">{new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeZone: "America/La_Paz" }).format(new Date(order.fechaPedido))}</td>
                    <td className="px-5 py-3.5"><span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-800">{order.estado}</span></td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-slate-600">{money.format(order.descuento ?? 0)}</td>
                    <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-slate-900">{money.format(order.total)}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end gap-1">
                        <button type="button" onClick={() => printSavedOrder(order)} className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50">Imprimir</button>
                        {order.estado === "PENDIENTE" && (
                          <>
                            <button type="button" onClick={() => void editOrder(order)} className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50">Editar</button>
                            <button type="button" onClick={() => void convertOrder(order)} className="rounded-lg bg-emerald-700 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-800">A compra</button>
                            <button type="button" onClick={() => void cancelOrder(order)} className="rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50">Anular</button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="px-5 py-10 text-center text-sm text-slate-500">{loading ? "Cargando pedidos…" : "Aún no hay pedidos registrados."}</p>}
      </section>
    </div>
  );
}
