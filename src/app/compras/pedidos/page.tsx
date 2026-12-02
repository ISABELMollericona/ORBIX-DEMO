"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardList, ListPlus, Plus, Printer, Search, Trash2 } from "lucide-react";
import { ModalDialog } from "@/components/modal-dialog";

type Supplier = { id: number; nombreFiscal: string };
type Product = {
  id: number;
  codigo: string | null;
  codigoBarras: string | null;
  nombre: string;
  precioCompra: number;
  marca: string | null;
  existencia: number | null;
};
type DraftLine = { key: number; productId: string; quantity: string; unitCost: string; expiryDate: string };
type OrderLine = { idProducto: number; producto: string; cantidad: number; precioUnitario: number; subtotal: number; fechaVencimiento: string | null };
type Order = {
  id: number;
  idProveedor?: number | null;
  nroPedido: string | null;
  proveedor: string;
  fechaPedido: string;
  estado: string;
  total: number;
  descuento: number;
  observacion: string | null;
  detalles: OrderLine[];
};
type PurchaseOrderPrintData = {
  title: string;
  supplier: string;
  date: string;
  lines: OrderLine[];
  subtotal: number;
  discount: number;
  total: number;
};
type PageData = { suppliers: Supplier[]; products: Product[]; orders: Order[] };

const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });

async function readApiResponse<T>(response: Response, fallbackError: string): Promise<T> {
  const text = await response.text();
  let payload: unknown;
  if (text.trim()) {
    try {
      payload = JSON.parse(text);
    } catch {
      if (response.ok) {
        throw new Error(`${fallbackError} El servidor devolvió una respuesta inválida.`);
      }
    }
  }

  if (!response.ok) {
    const apiError =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : `${fallbackError} (HTTP ${response.status}).`;
    throw new Error(apiError);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error(`${fallbackError} El servidor devolvió una respuesta vacía o inválida.`);
  }
  return payload as T;
}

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
  const [data, setData] = useState<PageData>({ suppliers: [], products: [], orders: [] });
  const [supplierId, setSupplierId] = useState(() => readOrderDraft().supplierId);
  const [supplierName, setSupplierName] = useState(() => readOrderDraft().supplierName);
  const [discount, setDiscount] = useState(() => readOrderDraft().discount);
  const [observation, setObservation] = useState(() => readOrderDraft().observation);
  const [lines, setLines] = useState<DraftLine[]>(() => readOrderDraft().lines);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingOrderId, setEditingOrderId] = useState<number | null>(null);
  const [orderToCancel, setOrderToCancel] = useState<Order | null>(null);
  const [printDocument, setPrintDocument] = useState<PurchaseOrderPrintData | null>(null);
  const total = useMemo(() => lines.reduce(
    (sum, line) => sum + Number(line.quantity || 0) * Number(line.unitCost || 0),
    0,
  ), [lines]);
  const payable = Math.max(0, total - discount);
  const filteredProducts = useMemo(() => {
    const query = productSearch.trim().toLocaleLowerCase("es");
    if (!query) return data.products;
    return data.products.filter((product) =>
      [product.nombre, product.codigo ?? "", product.codigoBarras ?? "", product.marca ?? ""]
        .some((value) => value.toLocaleLowerCase("es").includes(query)),
    );
  }, [data.products, productSearch]);

  useEffect(() => {
    if (!printDocument) return;
    const handleAfterPrint = () => setPrintDocument(null);
    window.addEventListener("afterprint", handleAfterPrint);
    const frame = window.requestAnimationFrame(() => window.print());
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", handleAfterPrint);
    };
  }, [printDocument]);

  const fetchPageData = useCallback(async () => {
    const response = await fetch("/api/pedidos", { cache: "no-store" });
    return readApiResponse<PageData>(response, "No se pudieron cargar los pedidos.");
  }, []);

  const applyPageData = useCallback((result: PageData) => {
    setData(result);
    if (result.suppliers.length) {
      setSupplierId((current) => current || String(result.suppliers[0].id));
      setSupplierName((current) => current || result.suppliers[0].nombreFiscal);
    }
  }, []);

  async function retryLoad() {
    setLoading(true);
    setError("");
    try {
      applyPageData(await fetchPageData());
      setLoadFailed(false);
    } catch (loadError) {
      setLoadFailed(true);
      setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los pedidos.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    void fetchPageData()
      .then((result) => {
        if (!active) return;
        applyPageData(result);
        setLoadFailed(false);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setLoadFailed(true);
          setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los pedidos.");
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [applyPageData, fetchPageData]);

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

  function addProduct(product: Product) {
    setLines((current) => {
      const existing = current.find((line) => Number(line.productId) === product.id);
      if (existing) {
        return current.map((line) => line.key === existing.key
          ? { ...line, quantity: String(Number(line.quantity || 0) + 1) }
          : line);
      }
      return [...current, {
        key: Date.now() + current.length,
        productId: String(product.id),
        quantity: "1",
        unitCost: String(product.precioCompra),
        expiryDate: "",
      }];
    });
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
      const result = await readApiResponse<{ order?: Order }>(response, "No se pudo crear el pedido.");
      if (!result.order) throw new Error("No se pudo crear el pedido.");
      if (editingOrderId) {
        try {
          const refreshResponse = await fetch("/api/pedidos", { cache: "no-store" });
          const refreshed = await readApiResponse<PageData>(refreshResponse, "No se pudo actualizar la lista.");
          setData(refreshed);
        } catch (refreshError) {
          setError(
            refreshError instanceof Error
              ? `Pedido guardado, pero no se pudo actualizar la lista: ${refreshError.message}`
              : "Pedido guardado, pero no se pudo actualizar la lista.",
          );
        }
      } else {
        setData((current) => ({ ...current, orders: [result.order!, ...current.orders].slice(0, 100) }));
      }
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
    setSupplierId(order.idProveedor ? String(order.idProveedor) : "");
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
    try {
      const response = await fetch(`/api/pedidos/${order.id}`, { method: "DELETE" });
      const result = await readApiResponse<{ success?: boolean }>(response, "No se pudo anular el pedido.");
      if (!result.success) throw new Error("No se pudo anular el pedido.");
      setData((current) => ({ ...current, orders: current.orders.map((item) => item.id === order.id ? { ...item, estado: "ANULADO" } : item) }));
      setNotice("Pedido anulado.");
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "No se pudo anular el pedido.");
    }
  }

  function printSavedOrder(order: Order) {
    setPrintDocument({
      title: `Pedido ${order.nroPedido ?? `#${order.id}`}`,
      supplier: order.proveedor,
      date: order.fechaPedido,
      lines: order.detalles,
      subtotal: order.detalles.reduce((sum, line) => sum + line.subtotal, 0),
      discount: order.descuento ?? 0,
      total: order.total,
    });
  }

  function printOrder() {
    if (!lines.length) {
      setError("Agrega al menos un artículo antes de imprimir.");
      return;
    }
    const printLines = lines.map((line) => {
      const product = data.products.find((item) => item.id === Number(line.productId));
      const quantity = Number(line.quantity || 0);
      const unitCost = Number(line.unitCost || 0);
      return {
        idProducto: product?.id ?? line.key,
        producto: product?.nombre ?? "Producto",
        cantidad: quantity,
        precioUnitario: unitCost,
        subtotal: quantity * unitCost,
        fechaVencimiento: line.expiryDate || null,
      };
    });
    setPrintDocument({
      title: "Pedido de compra",
      supplier: supplierName || "Sin especificar",
      date: new Date().toISOString(),
      lines: printLines,
      subtotal: total,
      discount,
      total: payable,
    });
  }

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-2">
      <div className="purchase-orders-screen flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-hidden">
        <header className="flex min-h-10 flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-baseline gap-3">
            <h1 className="text-lg font-bold text-slate-900">Pedidos a proveedores</h1>
            <span className="hidden text-xs text-slate-500 sm:inline">Crea pedidos pendientes sin modificar existencias</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {editingOrderId && (
              <button type="button" onClick={() => { setEditingOrderId(null); setLines([]); setObservation(""); setDiscount(0); }} className="text-xs font-semibold text-slate-600 hover:text-slate-900">Cancelar edición</button>
            )}
            <button type="button" disabled={loading || loadFailed} onClick={printOrder} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-950 disabled:opacity-50"><Printer size={15} /> Imprimir pedido</button>
          </div>
        </header>

        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
        {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{notice}</p>}

        <form onSubmit={submit} className="grid min-h-[560px] min-w-0 flex-1 grid-cols-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm xl:min-h-0 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {loading ? (
            <p className="col-span-full p-5 text-sm text-slate-500">Cargando catálogo y proveedores…</p>
          ) : loadFailed ? (
            <div className="col-span-full flex min-h-64 flex-col items-center justify-center gap-3 p-5 text-center">
              <p className="text-sm text-slate-600">No se cargaron productos, proveedores ni pedidos.</p>
              <button type="button" onClick={() => void retryLoad()} disabled={loading} className="h-10 rounded-lg bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white disabled:opacity-50">
                Reintentar
              </button>
            </div>
          ) : (
            <>
              <div className="flex min-h-[500px] min-w-0 flex-col overflow-hidden xl:min-h-0 xl:border-r xl:border-slate-200">
              <div className="grid gap-2 border-b border-slate-200 bg-slate-50 p-3 sm:grid-cols-[minmax(220px,1.15fr)_minmax(150px,1fr)_minmax(180px,1fr)]">
                <label className="block text-[11px] font-semibold text-slate-600">
                  Proveedor
                  <input
                    required
                    maxLength={200}
                    value={supplierName}
                    onChange={(event) => setSupplierName(event.target.value)}
                    placeholder="Nombre del proveedor"
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-slate-800"
                  />
                  {data.suppliers.length > 0 && (
                    <select
                      value={supplierId}
                      onChange={(event) => {
                        setSupplierId(event.target.value);
                        const supplier = data.suppliers.find((item) => item.id === Number(event.target.value));
                        if (supplier) setSupplierName(supplier.nombreFiscal);
                      }}
                      aria-label="Seleccionar proveedor existente"
                      className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-normal text-slate-700"
                    >
                      <option value="">Seleccionar proveedor existente</option>
                      {data.suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.nombreFiscal}</option>)}
                    </select>
                  )}
                </label>
                <label className="block text-[11px] font-semibold text-slate-600">
                  Descuento (Bs)
                  <input type="number" min="0" max="1000000" step="0.01" value={discount} onChange={(event) => setDiscount(Number(event.target.value))} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-slate-800" />
                </label>
                <label className="block text-[11px] font-semibold text-slate-600">
                  Observación
                  <input maxLength={500} value={observation} onChange={(event) => setObservation(event.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-slate-800" />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2">
                <label className="relative min-w-[220px] flex-1">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={productSearch}
                    onChange={(event) => setProductSearch(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      event.preventDefault();
                      const query = event.currentTarget.value.trim().toLocaleLowerCase("es");
                      const match = data.products.find((product) =>
                        [product.codigo ?? "", product.codigoBarras ?? ""]
                          .some((code) => code.toLocaleLowerCase("es") === query),
                      );
                      if (match) {
                        addProduct(match);
                        setProductSearch("");
                      }
                    }}
                    placeholder="Buscar por nombre, marca, código o código de barras…"
                    aria-label="Buscar productos"
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm"
                  />
                </label>
                <span className="whitespace-nowrap text-xs text-slate-500">{filteredProducts.length} productos</span>
                <button type="button" onClick={addLine} disabled={data.products.length === 0} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Plus size={15} /> Línea manual</button>
              </div>

              <section aria-label="Catálogo de productos" className="min-h-[150px] flex-1 overflow-auto">
                <div className="hidden h-full overflow-auto sm:block">
                <table className="w-full min-w-[690px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold uppercase tracking-wide">Nombre comercial</th>
                      <th className="px-3 py-2.5 font-semibold uppercase tracking-wide">Marca</th>
                      <th className="px-3 py-2.5 text-right font-semibold uppercase tracking-wide">Existencia</th>
                      <th className="px-3 py-2.5 text-right font-semibold uppercase tracking-wide">Precio compra</th>
                      <th className="w-16 px-3 py-2.5 text-center font-semibold uppercase tracking-wide">Agregar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredProducts.map((product, index) => (
                      <tr key={product.id} className={index % 2 ? "bg-slate-50/70" : "bg-white"}>
                        <td className="max-w-[420px] px-3 py-2 font-medium text-slate-800">
                          <span className="block truncate">{product.nombre}</span>
                          {product.codigo && <span className="mt-0.5 block text-[10px] font-normal text-slate-500">{product.codigo}</span>}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{product.marca || "—"}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-700">{product.existencia === null ? "—" : product.existencia.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-700">{money.format(product.precioCompra)}</td>
                        <td className="px-3 py-1.5 text-center">
                          <button type="button" onClick={() => addProduct(product)} aria-label={`Agregar ${product.nombre} al pedido`} title="Agregar al pedido" className="mx-auto grid size-7 place-items-center rounded-md text-[var(--orbix-brand)] hover:bg-[var(--orbix-brand-soft)]">
                            <ListPlus size={17} />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {filteredProducts.length === 0 && (
                      <tr><td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">No se encontraron productos.</td></tr>
                    )}
                  </tbody>
                </table>
                </div>
                <div className="grid content-start gap-2 p-2 sm:hidden">
                  {filteredProducts.map((product) => (
                    <article key={product.id} className="rounded-lg border border-slate-200 bg-white p-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="break-words text-xs font-semibold text-slate-800">{product.nombre}</h3>
                          {product.codigo && <p className="mt-0.5 text-[10px] text-slate-500">{product.codigo}</p>}
                        </div>
                        <button type="button" onClick={() => addProduct(product)} aria-label={`Agregar ${product.nombre} al pedido`} className="grid size-8 shrink-0 place-items-center rounded-lg border border-slate-200 text-[var(--orbix-brand)] hover:bg-[var(--orbix-brand-soft)]">
                          <ListPlus size={16} />
                        </button>
                      </div>
                      <dl className="mt-2 grid grid-cols-3 gap-2 text-[10px]">
                        <div className="min-w-0"><dt className="text-slate-500">Marca</dt><dd className="break-words text-slate-700">{product.marca || "—"}</dd></div>
                        <div className="min-w-0"><dt className="text-slate-500">Existencia</dt><dd className="text-slate-700">{product.existencia === null ? "—" : product.existencia.toFixed(2)}</dd></div>
                        <div className="min-w-0"><dt className="text-slate-500">Compra</dt><dd className="text-slate-700">{money.format(product.precioCompra)}</dd></div>
                      </dl>
                    </article>
                  ))}
                  {filteredProducts.length === 0 && <p className="p-5 text-center text-sm text-slate-500">No se encontraron productos.</p>}
                </div>
              </section>
              </div>

              <section aria-label="Productos del pedido" className="flex min-h-[280px] min-w-0 flex-col border-t-2 border-[var(--orbix-brand)] xl:min-h-0 xl:border-l-2 xl:border-t-0">
                <div className="flex items-center gap-2 bg-[var(--orbix-brand)] px-3 py-2 text-white">
                  <ClipboardList size={15} />
                  <h2 className="text-xs font-bold uppercase tracking-wide">Pedido: {lines.length} producto{lines.length === 1 ? "" : "s"}</h2>
                </div>
                <div className="hidden min-h-0 flex-1 overflow-auto sm:block">
                  <table className="w-full min-w-[700px] border-collapse text-xs">
                    <thead className="sticky top-0 z-10">
                      <tr>
                        <th className="px-3 py-2 text-left font-semibold uppercase">Nombre comercial</th>
                        <th className="w-16 px-2 py-2 text-left font-semibold uppercase">Marca</th>
                        <th className="w-16 px-2 py-2 text-right font-semibold uppercase">Cantidad</th>
                        <th className="w-20 px-2 py-2 text-right font-semibold uppercase">Precio unit.</th>
                        <th className="w-20 px-2 py-2 text-right font-semibold uppercase">Precio total</th>
                        <th className="w-28 px-2 py-2 text-left font-semibold uppercase">Vencimiento</th>
                        <th className="w-8 px-1 py-2" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {lines.map((line, index) => {
                        const product = data.products.find((item) => item.id === Number(line.productId));
                        const lineTotal = Number(line.quantity || 0) * Number(line.unitCost || 0);
                        return (
                          <tr key={line.key} className={index % 2 ? "bg-slate-50/70" : "bg-white"}>
                            <td className="min-w-[180px] px-1 py-1">
                              <select required value={line.productId} onChange={(event) => {
                                const selected = data.products.find((item) => item.id === Number(event.target.value));
                                updateLine(line.key, { productId: event.target.value, unitCost: selected ? String(selected.precioCompra) : "" });
                              }} aria-label="Producto" className="h-8 w-full rounded border border-slate-200 bg-white px-1.5 text-xs">
                                <option value="">Selecciona producto</option>
                                {data.products.map((item) => <option key={item.id} value={item.id}>{item.nombre}{item.codigo ? ` · ${item.codigo}` : ""}</option>)}
                              </select>
                            </td>
                            <td className="px-2 py-1 text-slate-600">{product?.marca || "—"}</td>
                            <td className="px-1 py-1">
                              <input required type="number" min="1" max="100000" step="1" value={line.quantity} onChange={(event) => updateLine(line.key, { quantity: event.target.value })} aria-label="Cantidad" className="h-8 w-full rounded border border-slate-200 px-1 text-right tabular-nums" />
                            </td>
                            <td className="px-1 py-1">
                              <input required type="number" min="0.01" max="1000000" step="0.01" value={line.unitCost} onChange={(event) => updateLine(line.key, { unitCost: event.target.value })} aria-label="Precio unitario" className="h-8 w-full rounded border border-slate-200 px-1 text-right tabular-nums" />
                            </td>
                            <td className="px-2 py-1 text-right font-semibold tabular-nums text-slate-800">{money.format(lineTotal)}</td>
                            <td className="px-1 py-1">
                              <input type="date" value={line.expiryDate} onChange={(event) => updateLine(line.key, { expiryDate: event.target.value })} aria-label="Fecha de vencimiento" className="h-8 w-full rounded border border-slate-200 px-1 text-xs" />
                            </td>
                            <td className="px-1 py-1">
                              <button type="button" onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))} aria-label="Quitar línea" className="grid size-7 place-items-center rounded text-slate-400 hover:bg-rose-100 hover:text-rose-700"><Trash2 size={14} /></button>
                            </td>
                          </tr>
                        );
                      })}
                      {lines.length === 0 && (
                        <tr><td colSpan={7} className="px-4 py-6 text-center text-xs text-slate-500">Selecciona un producto del catálogo para comenzar el pedido.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="grid min-h-0 flex-1 content-start gap-2 overflow-auto p-2 sm:hidden">
                  {lines.map((line) => {
                    const product = data.products.find((item) => item.id === Number(line.productId));
                    const lineTotal = Number(line.quantity || 0) * Number(line.unitCost || 0);
                    return (
                      <article key={line.key} className="rounded-lg border border-slate-200 bg-white p-2.5">
                        <div className="flex items-start gap-2">
                          <label className="min-w-0 flex-1 text-[10px] font-semibold text-slate-500">
                            Producto
                            <select required value={line.productId} onChange={(event) => {
                              const selected = data.products.find((item) => item.id === Number(event.target.value));
                              updateLine(line.key, { productId: event.target.value, unitCost: selected ? String(selected.precioCompra) : "" });
                            }} aria-label="Producto" className="mt-1 h-9 w-full min-w-0 rounded border border-slate-200 bg-white px-2 text-xs font-normal text-slate-800">
                              <option value="">Selecciona producto</option>
                              {data.products.map((item) => <option key={item.id} value={item.id}>{item.nombre}{item.codigo ? ` · ${item.codigo}` : ""}</option>)}
                            </select>
                          </label>
                          <button type="button" onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))} aria-label="Quitar línea" className="mt-4 grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-700">
                            <Trash2 size={15} />
                          </button>
                        </div>
                        <p className="mt-1 text-[10px] text-slate-500">Marca: {product?.marca || "—"}</p>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <label className="text-[10px] font-semibold text-slate-500">
                            Cantidad
                            <input required type="number" min="1" max="100000" step="1" value={line.quantity} onChange={(event) => updateLine(line.key, { quantity: event.target.value })} aria-label="Cantidad" className="mt-1 h-9 w-full rounded border border-slate-200 px-2 text-xs text-slate-800" />
                          </label>
                          <label className="text-[10px] font-semibold text-slate-500">
                            Precio unitario
                            <input required type="number" min="0.01" max="1000000" step="0.01" value={line.unitCost} onChange={(event) => updateLine(line.key, { unitCost: event.target.value })} aria-label="Precio unitario" className="mt-1 h-9 w-full rounded border border-slate-200 px-2 text-xs text-slate-800" />
                          </label>
                          <label className="text-[10px] font-semibold text-slate-500">
                            Vencimiento
                            <input type="date" value={line.expiryDate} onChange={(event) => updateLine(line.key, { expiryDate: event.target.value })} aria-label="Fecha de vencimiento" className="mt-1 h-9 w-full rounded border border-slate-200 px-2 text-xs text-slate-800" />
                          </label>
                          <div className="text-[10px] font-semibold text-slate-500">
                            Importe
                            <p className="mt-1 flex h-9 items-center rounded bg-slate-50 px-2 text-xs text-slate-800">{money.format(lineTotal)}</p>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                  {lines.length === 0 && <p className="p-5 text-center text-xs text-slate-500">Selecciona un producto del catálogo para comenzar el pedido.</p>}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-3 py-2.5">
                  <p className="text-xs text-slate-600">
                    Subtotal: <strong className="text-slate-900">{money.format(total)}</strong>
                    <span className="mx-2 text-slate-300">·</span>
                    Descuento: <strong className="text-slate-900">{money.format(discount)}</strong>
                    <span className="mx-2 text-slate-300">·</span>
                    Total: <strong className="text-slate-900">{money.format(payable)}</strong>
                  </p>
                  <button type="submit" disabled={saving || !supplierName.trim() || lines.length === 0 || payable <= 0} className="h-9 rounded-lg bg-[var(--orbix-brand)] px-4 text-xs font-bold text-white hover:bg-[var(--orbix-brand-dark)] disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Guardando…" : editingOrderId ? "Guardar cambios" : "Crear pedido pendiente"}</button>
                </div>
                {data.suppliers.length === 0 && <p className="bg-amber-50 px-3 py-1.5 text-xs text-amber-800">Registra un proveedor activo antes de crear pedidos.</p>}
              </section>
            </>
          )}
        </form>
      </div>

      <details className="purchase-orders-history min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3">
          <ClipboardList size={16} className="text-[var(--orbix-brand)]" />
          <span className="text-sm font-semibold text-slate-800">Historial reciente</span>
          <span className="ml-auto text-xs text-slate-500">Hasta 100 pedidos</span>
        </summary>
        {data.orders.length ? (
          <div className="overflow-x-auto border-t border-slate-100">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead><tr><th className="px-4 py-2.5 font-medium">Pedido</th><th className="px-4 py-2.5 font-medium">Proveedor</th><th className="px-4 py-2.5 font-medium">Productos</th><th className="px-4 py-2.5 font-medium">Fecha</th><th className="px-4 py-2.5 font-medium">Estado</th><th className="px-4 py-2.5 text-right font-medium">Descuento</th><th className="px-4 py-2.5 text-right font-medium">Total</th><th className="px-4 py-2.5 text-right font-medium">Acciones</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.orders.map((order) => (
                  <tr key={order.id}>
                    <td className="px-4 py-3 font-semibold text-slate-800">{order.nroPedido || `Pedido #${order.id}`}</td>
                    <td className="px-4 py-3 text-slate-600">{order.proveedor}</td>
                    <td className="max-w-[360px] px-4 py-3 text-slate-600">{order.detalles.map((item) => `${item.producto} × ${item.cantidad}`).join(", ")}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">{new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeZone: "America/La_Paz" }).format(new Date(order.fechaPedido))}</td>
                    <td className="px-4 py-3"><span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-800">{order.estado}</span></td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600">{money.format(order.descuento ?? 0)}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{money.format(order.total)}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button type="button" onClick={() => printSavedOrder(order)} className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50">Imprimir</button>
                        {order.estado === "PENDIENTE" && (
                          <>
                            <button type="button" onClick={() => void editOrder(order)} className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50">Editar</button>
                            <button type="button" onClick={() => setOrderToCancel(order)} className="rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50">Anular</button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="border-t border-slate-100 px-4 py-8 text-center text-sm text-slate-500">{loading ? "Cargando pedidos…" : loadFailed ? "No se pudo cargar el historial." : "Aún no hay pedidos registrados."}</p>}
      </details>

      {orderToCancel && (
        <ModalDialog
          title="Anular pedido"
          description={`¿Anular el pedido ${orderToCancel.nroPedido ?? `#${orderToCancel.id}`}?`}
          confirmLabel="Anular pedido"
          destructive
          onClose={() => setOrderToCancel(null)}
          onConfirm={() => {
            const order = orderToCancel;
            setOrderToCancel(null);
            void cancelOrder(order);
          }}
        />
      )}
      {printDocument && (
        <article className="purchase-order-print-document">
          <h1>{printDocument.title}</h1>
          <p>Proveedor: {printDocument.supplier}</p>
          <p>Fecha: {new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeZone: "America/La_Paz" }).format(new Date(printDocument.date))}</p>
          <table>
            <thead>
              <tr><th>Producto</th><th>Cantidad</th><th>Precio unitario</th><th>Subtotal</th></tr>
            </thead>
            <tbody>
              {printDocument.lines.map((line, index) => (
                <tr key={`${line.idProducto}-${index}`}>
                  <td>{line.producto}</td>
                  <td className="number">{line.cantidad}</td>
                  <td className="number">{money.format(line.precioUnitario)}</td>
                  <td className="number">{money.format(line.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="purchase-order-print-summary">
            <p>Subtotal: <strong>{money.format(printDocument.subtotal)}</strong></p>
            <p>Descuento: <strong>{money.format(printDocument.discount)}</strong></p>
            <p>Total: <strong>{money.format(printDocument.total)}</strong></p>
          </div>
        </article>
      )}
      <style>{`
        .purchase-order-print-document { display: none; }
        @media print {
          @page { margin: 12mm; }
          body * { visibility: hidden !important; }
          .purchase-order-print-document, .purchase-order-print-document * { visibility: visible !important; }
          .purchase-order-print-document {
            display: block !important;
            position: absolute;
            inset: 0;
            color: #1f2937;
            font: 11px Arial, sans-serif;
          }
          .purchase-order-print-document h1 { margin: 0 0 10px; font-size: 20px; }
          .purchase-order-print-document p { margin: 3px 0; }
          .purchase-order-print-document table { width: 100%; margin-top: 16px; border-collapse: collapse; }
          .purchase-order-print-document th, .purchase-order-print-document td {
            border: 1px solid #cbd5e1;
            padding: 6px;
            text-align: left;
          }
          .purchase-order-print-document th { background: var(--orbix-brand); color: white; }
          .purchase-order-print-document .number { text-align: right; }
          .purchase-order-print-summary { margin-top: 12px; text-align: right; }
          .purchase-order-print-summary p:last-child { font-size: 14px; }
        }
      `}</style>
    </div>
  );
}
