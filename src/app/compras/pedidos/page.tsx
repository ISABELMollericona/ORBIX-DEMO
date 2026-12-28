"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Barcode, ClipboardList, Ellipsis, FileText, Printer, Receipt, Save, Scissors, Trash2 } from "lucide-react";
import { Minus, Plus } from "lucide-react";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { ModalDialog } from "@/components/modal-dialog";
import { BranchViewSelect } from "@/components/branch-view-select";
import { PrintPreview } from "@/components/print-preview";
import { QuantityInput } from "@/components/quantity-input";
import { orderPrintHtml, type PrintOrder } from "./order-print";
import { BotonesExportar } from "@/components/exportar";

type Supplier = { id: number; nombreFiscal: string; numeroDocumento: string | null; telefono: string | null; direccion: string | null };
type Product = {
  id: number;
  codigo: string | null;
  codigoBarras: string | null;
  nombre: string;
  precioCompra: number;
  precioVenta: number;
  marca: string | null;
  existencia: number;
};
type DraftLine = { key: number; productId: string; quantity: string; unitCost: string; checked?: boolean };
type OrderLine = { idProducto: number; producto: string; cantidad: number; precioUnitario: number; subtotal: number; pendiente?: number };
type Order = {
  id: number;
  nroPedido: string | null;
  updatedAt: string;
  proveedor: string;
  fechaPedido: string;
  estado: string;
  total: number;
  descuento: number;
  detalles: OrderLine[];
};
type PageData = {
  suppliers: Supplier[];
  products: Product[];
  orders: Order[];
  branches: Array<{ id: number; nombre: string }>;
  selectedBranch: number | null;
  company: PrintOrder["company"];
};

const exchangeRate = 6.96;
const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const fixed = (value: number) => value.toFixed(2);
// «Producto × 10», y cuánto falta si ya llegó una parte.
const lineText = (item: OrderLine) =>
  `${item.producto} × ${item.cantidad}${item.pendiente !== undefined && item.pendiente > 0 && item.pendiente < item.cantidad ? ` (faltan ${item.pendiente})` : ""}`;
const lower = (value: string | null | undefined) => (value ?? "").toLocaleLowerCase("es");

async function readApiResponse<T>(response: Response, fallbackError: string): Promise<T> {
  const payload = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !payload) throw new Error(payload?.error ?? `${fallbackError} (HTTP ${response.status}).`);
  return payload;
}

type Draft = { supplierName: string; discount: number; lines: DraftLine[]; editingOrderId: number | null; editingVersion?: string };

function readOrderDraft(): Draft {
  const empty: Draft = { supplierName: "", discount: 0, lines: [], editingOrderId: null };
  if (typeof window === "undefined") return empty;
  try {
    const draft = JSON.parse(window.localStorage.getItem("pedidoTemporal") ?? "null") as
      | (Partial<Draft> & { savedAt?: number })
      | null;
    if (!draft || (draft.savedAt && Date.now() - draft.savedAt > 7 * 24 * 60 * 60 * 1000)) return empty;
    return {
      supplierName: draft.supplierName ?? "",
      discount: draft.discount ?? 0,
      lines: Array.isArray(draft.lines) ? draft.lines : [],
      // Si se estaba editando un pedido, se sigue editando ese (no se crea otro).
      editingOrderId: draft.editingOrderId ?? null,
      editingVersion: draft.editingVersion,
    };
  } catch {
    return empty;
  }
}

export default function PurchaseOrdersPage() {
  const touchLayout = useTouchLayout();
  const [pane, setPane] = useState<"productos" | "pedido">("productos");
  const [data, setData] = useState<PageData | null>(null);
  const [supplierName, setSupplierName] = useState(() => readOrderDraft().supplierName);
  const [discount, setDiscount] = useState(() => readOrderDraft().discount);
  const [lines, setLines] = useState<DraftLine[]>(() => readOrderDraft().lines);
  const [view, setView] = useState("");
  const [column, setColumn] = useState("nombre");
  const [search, setSearch] = useState("");
  const [innerSearch, setInnerSearch] = useState("");
  const [barcode, setBarcode] = useState("");
  const [saving, setSaving] = useState(false);
  const [menu, setMenu] = useState<"top" | "order" | null>(null);
  const [editingOrderId, setEditingOrderId] = useState<number | null>(() => readOrderDraft().editingOrderId);
  // Versión del pedido abierto: si otra persona lo cambió, no se pisa.
  const [editingVersion, setEditingVersion] = useState<string | undefined>(() => readOrderDraft().editingVersion);
  const [orderToCancel, setOrderToCancel] = useState<Order | null>(null);
  const [formatFor, setFormatFor] = useState<PrintOrder | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const barcodeRef = useRef<HTMLInputElement>(null);

  const products = useMemo(() => data?.products ?? [], [data]);
  const orders = data?.orders ?? [];
  const productsById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const viewValue = view || String(data?.selectedBranch ?? "todas");
  const viewName = viewValue === "todas" ? "Todas" : data?.branches.find((branch) => String(branch.id) === viewValue)?.nombre ?? "Sucursal";

  const quantityTotal = lines.reduce((sum, line) => sum + Number(line.quantity || 0), 0);
  const total = lines.reduce((sum, line) => sum + Number(line.quantity || 0) * Number(line.unitCost || 0), 0);
  const payable = Math.max(0, total - discount);

  const filteredProducts = useMemo(() => {
    const query = lower(search.trim());
    const inner = lower(innerSearch.trim());
    return products.filter((product) => {
      // En el celular no hay selector de columna: se busca en nombre, código y marca.
      const values = touchLayout === "mobile"
        ? [product.nombre, product.codigo, product.codigoBarras, product.marca]
        : [column === "codigo" ? product.codigo : column === "marca" ? product.marca : product.nombre];
      if (query && !values.some((value) => lower(value).includes(query))) return false;
      return !inner || [product.nombre, product.marca, product.codigo].some((item) => lower(item).includes(inner));
    });
  }, [products, column, search, innerSearch, touchLayout]);

  const fetchPageData = useCallback(async (branch: string) => {
    const response = await fetch(`/api/pedidos?branch=${branch}`, { cache: "no-store" });
    return readApiResponse<PageData>(response, "No se pudieron cargar los pedidos.");
  }, []);

  const reload = useCallback(async (branch: string) => {
    try {
      setData(await fetchPageData(branch));
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "No se pudieron cargar los pedidos.");
    }
  }, [fetchPageData]);

  useEffect(() => {
    let active = true;
    void fetchPageData("")
      .then((result) => { if (active) setData(result); })
      .catch((error: unknown) => window.alert(error instanceof Error ? error.message : "No se pudieron cargar los pedidos."));
    return () => { active = false; };
  }, [fetchPageData]);

  useEffect(() => {
    window.localStorage.setItem("pedidoTemporal", JSON.stringify({ supplierName, discount, lines, editingOrderId, editingVersion, savedAt: Date.now() }));
  }, [supplierName, discount, lines, editingOrderId, editingVersion]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "F9") return;
      event.preventDefault();
      barcodeRef.current?.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function addProduct(product: Product) {
    setLines((current) => {
      const existing = current.find((line) => Number(line.productId) === product.id);
      if (existing) {
        return current.map((line) => line.key === existing.key ? { ...line, quantity: String(Number(line.quantity || 0) + 1) } : line);
      }
      return [...current, { key: Date.now() + current.length, productId: String(product.id), quantity: "1", unitCost: String(product.precioCompra) }];
    });
  }

  function addByCode() {
    const code = lower(barcode.trim());
    if (!code) return;
    const product = products.find((item) => lower(item.codigo) === code || lower(item.codigoBarras) === code);
    if (product) addProduct(product);
    else window.alert("Producto no encontrado");
    setBarcode("");
  }

  function updateLine(key: number, patch: Partial<DraftLine>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line));
  }

  function removeLine(key: number) {
    if (window.confirm("¿Eliminar este artículo?")) setLines((current) => current.filter((line) => line.key !== key));
  }

  function newOrder() {
    setLines([]);
    setSupplierName("");
    setDiscount(0);
    setEditingOrderId(null);
  }

  function completeSupplier() {
    const query = lower(supplierName.trim());
    if (!query) return;
    const match = data?.suppliers.find((supplier) =>
      lower(supplier.nombreFiscal).includes(query) || lower(supplier.numeroDocumento).includes(query));
    if (match) setSupplierName(match.nombreFiscal);
  }

  const findSupplier = (name: string) => data?.suppliers.find((supplier) => lower(supplier.nombreFiscal) === lower(name.trim()));

  function printData(number: string, date: string, name: string, items: PrintOrder["lines"], orderDiscount: number): PrintOrder {
    const supplier = findSupplier(name);
    return {
      number,
      date,
      company: data!.company,
      supplier: { name, nit: supplier?.numeroDocumento ?? "", phone: supplier?.telefono ?? "", address: supplier?.direccion ?? "" },
      lines: items,
      discount: orderDiscount,
    };
  }

  async function saveOrder() {
    if (!lines.length) {
      window.alert("Agrega al menos un artículo.");
      return null;
    }
    setSaving(true);
    try {
      const response = await fetch(editingOrderId ? `/api/pedidos/${editingOrderId}` : "/api/pedidos", {
        method: editingOrderId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: findSupplier(supplierName)?.id ?? 0,
          supplierName,
          discount,
          // La pantalla no tiene observación: al editar no se envía, para no borrar la que hubiera.
          observation: editingOrderId ? undefined : "",
          updatedAt: editingOrderId ? editingVersion : undefined,
          items: lines.map((line) => ({
            productId: Number(line.productId),
            quantity: Number(line.quantity),
            unitCost: Number(line.unitCost),
            expiryDate: null,
          })),
        }),
      });
      const result = await readApiResponse<{ order: { id: number; updatedAt: string }; offline?: boolean }>(response, "Error al guardar");
      // Sin internet el pedido todavía no tiene número.
      return result.offline ? "pendiente" as const : result.order;
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Error al guardar");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function save() {
    const order = await saveOrder();
    if (!order) return;
    if (order === "pendiente") {
      window.alert("Pedido guardado en este equipo. Se enviará solo cuando vuelva el internet.");
      newOrder();
      return;
    }
    window.alert(`Pedido guardado. ID: ${order.id}`);
    newOrder();
    await reload(viewValue);
  }

  // Como en CHAVIX: imprimir guarda el pedido y luego pide el formato.
  async function print() {
    setMenu(null);
    if (!lines.length) {
      window.alert("No hay artículos para imprimir");
      return;
    }
    const items = lines.map((line) => ({
      name: productsById.get(Number(line.productId))?.nombre ?? "Producto",
      quantity: Number(line.quantity),
      unitCost: Number(line.unitCost),
    }));
    const order = await saveOrder();
    if (!order) return;
    if (order === "pendiente") {
      setFormatFor(printData("PENDIENTE", new Date().toISOString(), supplierName || "Sin especificar", items, discount));
      newOrder();
      return;
    }
    setEditingOrderId(order.id);
    setEditingVersion(order.updatedAt);
    setFormatFor(printData(String(order.id), new Date().toISOString(), supplierName || "Sin especificar", items, discount));
    await reload(viewValue);
  }

  function editOrder(order: Order) {
    setEditingOrderId(order.id);
    setEditingVersion(order.updatedAt);
    setSupplierName(order.proveedor === "Sin proveedor" ? "" : order.proveedor);
    setDiscount(order.descuento ?? 0);
    setLines(order.detalles.map((detail, index) => ({
      key: Date.now() + index,
      productId: String(detail.idProducto),
      quantity: String(detail.cantidad),
      unitCost: String(detail.precioUnitario),
    })));
  }

  async function cancelOrder(order: Order) {
    try {
      const response = await fetch(`/api/pedidos/${order.id}`, { method: "DELETE" });
      await readApiResponse<{ success?: boolean }>(response, "No se pudo anular el pedido.");
      await reload(viewValue);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "No se pudo anular el pedido.");
    }
  }

  function printSavedOrder(order: Order) {
    setFormatFor(printData(String(order.id), order.fechaPedido, order.proveedor, order.detalles.map((detail) => ({
      name: detail.producto,
      quantity: detail.cantidad,
      unitCost: detail.precioUnitario,
    })), order.descuento ?? 0));
  }

  const field = "h-8 rounded border border-slate-300 bg-white px-2 text-sm text-slate-800";
  const th = "whitespace-nowrap border border-white/30 px-2 py-1.5 text-left font-semibold uppercase";
  const td = "whitespace-nowrap border border-slate-200 px-2 py-1";
  const menuItem = "block w-full border-b border-slate-100 px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-50";

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-2">
      <BranchViewSelect branches={data?.branches ?? []} value={viewValue} onChange={(value) => { setView(value); void reload(value); }} />

      {touchLayout === "mobile" && (
        <div role="tablist" className="gc-ped-tabs">
          <button type="button" role="tab" aria-selected={pane === "productos"} onClick={() => setPane("productos")}>Productos</button>
          <button type="button" role="tab" aria-selected={pane === "pedido"} onClick={() => setPane("pedido")}>Pedido ({lines.length})</button>
        </div>
      )}

      <div className={`purchase-orders-screen gc-ped flex h-[calc(100vh-170px)] min-h-[620px] min-w-0 flex-col overflow-hidden border border-slate-300 bg-white${touchLayout === "mobile" ? ` gc-pane-${pane}` : ""}`}>
        <div className="gc-ped-top flex min-h-0 flex-1 flex-col border-b-2 border-[var(--orbix-brand)]">
          <div className="gc-ped-search flex flex-wrap items-center gap-2 border-b border-slate-200 px-2.5 py-1.5">
            {touchLayout !== "mobile" && (
              <select aria-label="Columna de búsqueda" value={column} onChange={(event) => setColumn(event.target.value)} className="h-8 rounded bg-[var(--orbix-brand)] px-2 text-sm text-white">
              <option value="nombre">Nombre Comercial</option>
              <option value="codigo">Código</option>
              <option value="marca">Marca</option>
            </select>
            )}
            <input aria-label="Buscar" placeholder="Buscar" value={search} onChange={(event) => { setSearch(event.target.value); setInnerSearch(""); }} className={`${field} min-w-32 flex-1`} />
            <input aria-label="Buscar en resultados" placeholder="Buscar en resultados..." value={innerSearch} onChange={(event) => setInnerSearch(event.target.value)} className={`${field} min-w-32 flex-1`} />
            <Barcode size={18} className="text-[var(--orbix-brand)]" />
            <input ref={barcodeRef} aria-label="Código de barras" placeholder="Código de barras... (F9)" value={barcode} onChange={(event) => setBarcode(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") addByCode(); }} className={`${field} w-48`} />
            <div className="relative">
              <button type="button" title="Opciones" aria-label="Opciones" onClick={() => setMenu(menu === "top" ? null : "top")} className="px-1 text-slate-600"><Ellipsis size={20} /></button>
              {menu === "top" && (
                <div className="absolute right-0 top-full z-30 min-w-44 rounded-md border border-slate-200 bg-white shadow-lg">
                  <Link href="/productos" className={menuItem}>Productos</Link>
                  <Link href="/proveedores" className={menuItem}>Proveedores</Link>
                  <Link href="/compras" className={menuItem}>Compra</Link>
                </div>
              )}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            <table className="spreadsheet-grid w-full border-collapse text-xs text-slate-700">
              <thead className="sticky top-0 z-10 text-white">
                <tr>
                  {["Nombre Comercial", "Marca", "Existencia", "Vencimiento", "Existencia Total", viewName].map((header) => <th key={header} className={th}>{header}</th>)}
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((product) => (
                  <tr key={product.id} tabIndex={0} onClick={() => addProduct(product)} onKeyDown={(event) => { if (event.key === "Enter") addProduct(product); }} className="cursor-pointer hover:bg-emerald-50">
                    <td className={td}>{product.nombre}</td>
                    <td className={td}>{product.marca ?? ""}</td>
                    <td className={`${td} text-right`}>{fixed(product.existencia)}</td>
                    <td className={td} />
                    <td className={`${td} text-right`}>{fixed(product.existencia)}</td>
                    <td className={`${td} text-right`}>{fixed(product.existencia)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {touchLayout === "mobile" && (
              <div className="gc-pcards">
                {filteredProducts.slice(0, 200).map((product) => {
                  const inOrder = lines.find((line) => Number(line.productId) === product.id);
                  return (
                    <div key={product.id} className="gc-pcard">
                      <button type="button" onClick={() => addProduct(product)} className="gc-pcard-main">
                        <span className="gc-pcard-info">
                          <strong>{product.nombre}</strong>
                          <small>{[product.marca, `Existencia: ${fixed(product.existencia)}`].filter(Boolean).join(" · ")}</small>
                        </span>
                        {!inOrder && <span className="gc-pcard-add"><Plus size={18} /></span>}
                      </button>
                      {inOrder && (
                        <label className="qty-badge">×<QuantityInput value={Number(inOrder.quantity) || 0} label={`Cantidad de ${product.nombre}`} onCommit={(next) => updateLine(inOrder.key, { quantity: String(next) })} /></label>
                      )}
                    </div>
                  );
                })}
                {filteredProducts.length > 200 && <p className="gc-empty">Mostrando 200 de {filteredProducts.length}. Usa la búsqueda.</p>}
              </div>
            )}
            {!data && <p className="p-4 text-center text-sm text-slate-500">Cargando productos…</p>}
          </div>
        </div>

        <div className="gc-ped-bottom flex min-h-0 flex-1 flex-col">
          <div className="gc-ped-head flex items-center justify-between bg-[var(--orbix-brand)] px-3 py-1.5 text-white">
            <div className="gc-ped-head-main flex items-center gap-3">
              <span className="font-bold">Pedido: {lines.length}</span>
              <label className="flex items-center gap-2 text-sm">
                Proveedor
                <input maxLength={200} list="order-suppliers" value={supplierName} onChange={(event) => setSupplierName(event.target.value)} onBlur={completeSupplier} className="h-7 w-56 rounded border border-white/40 bg-white/15 px-2 text-sm text-white" />
              </label>
              <datalist id="order-suppliers">{data?.suppliers.map((supplier) => <option key={supplier.id} value={supplier.nombreFiscal} />)}</datalist>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" title="Guardar" aria-label="Guardar pedido" disabled={saving || !data} onClick={() => void save()}><Save size={18} /></button>
              <div className="relative">
                <button type="button" title="Opciones" aria-label="Opciones del pedido" onClick={() => setMenu(menu === "order" ? null : "order")}><Ellipsis size={20} /></button>
                {menu === "order" && (
                  <div className="absolute right-0 top-full z-30 min-w-44 rounded-md border border-slate-200 bg-white shadow-lg">
                    <Link href="/compras" className={menuItem}>Convertir a Compra</Link>
                    <button type="button" onClick={() => void print()} className={menuItem}>Imprimir</button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-auto">
            <table className="spreadsheet-grid w-full border-collapse text-xs text-slate-800">
              <thead className="sticky top-0 z-10 text-white">
                <tr>
                  {["Nombre Comercial", "Marca", "Cantidad Total", "Precio Unit.", "Precio Total", "P.Unit Venta", "Existencia", "Existencia Total", "Eliminar"].map((header) => <th key={header} className={th}>{header}</th>)}
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => {
                  const product = productsById.get(Number(line.productId));
                  return (
                    <tr key={line.key}>
                      <td className={td}>{product?.nombre ?? ""}</td>
                      <td className={td}>{product?.marca ?? ""}</td>
                      <td className={td}>
                        <input type="number" min="1" max="100000" step="1" aria-label="Cantidad" value={line.quantity} onFocus={(event) => { event.target.dataset.previous = line.quantity; }} onChange={(event) => updateLine(line.key, { quantity: event.target.value })} onBlur={(event) => { const previous = event.target.dataset.previous ?? "1"; let next = Math.max(1, Math.trunc(Number(line.quantity)) || 1); if (line.quantity !== previous && next > Math.trunc(product?.existencia ?? 0)) { window.alert("No puedes agregar más de la existencia disponible."); next = Number(previous) || 1; } updateLine(line.key, { quantity: String(next) }); }} className="w-20 bg-transparent text-center" />
                      </td>
                      <td className={td}>
                        <input type="number" min="0" max="1000000" step="0.01" aria-label="Precio unitario" value={line.unitCost} onChange={(event) => updateLine(line.key, { unitCost: event.target.value })} className="w-24 bg-transparent text-right" />
                      </td>
                      <td className={`${td} text-center`}>{fixed(Number(line.quantity || 0) * Number(line.unitCost || 0))}</td>
                      <td className={`${td} text-center`}>{fixed(product?.precioVenta ?? 0)}</td>
                      <td className={`${td} text-center`}>{fixed(product?.existencia ?? 0)}</td>
                      <td className={`${td} text-center`}>{fixed(product?.existencia ?? 0)}</td>
                      <td className={`${td} text-center`}>
                        <button type="button" aria-label="Eliminar" onClick={() => removeLine(line.key)} className="text-red-600"><Trash2 size={14} /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {touchLayout !== "desktop" && (
              <div className="gc-cards">
                {lines.length === 0 && <p className="gc-empty">Sin artículos. Toca un producto en {touchLayout === "tablet" ? "la lista de productos" : "la pestaña Productos"}.</p>}
                {lines.map((line) => {
                  const product = productsById.get(Number(line.productId));
                  const setQty = (value: number) => updateLine(line.key, { quantity: String(Math.max(1, Math.trunc(value) || 1)) });
                  return (
                    <article key={line.key} className="gc-card">
                      <header className="gc-card-head">
                        <div>
                          <strong>{product?.nombre ?? ""}</strong>
                          <span>{product?.marca ?? "—"} · Existencia: {fixed(product?.existencia ?? 0)}</span>
                        </div>
                        <button type="button" aria-label="Eliminar" onClick={() => removeLine(line.key)} className="gc-card-remove"><Trash2 size={18} /></button>
                      </header>
                      <div className="gc-card-grid">
                        <div className="gc-field">
                          <span>Cantidad</span>
                          <div className="gc-stepper">
                            <button type="button" aria-label="Menos" onClick={() => setQty(Number(line.quantity || 0) - 1)}><Minus size={16} /></button>
                            <QuantityInput value={Number(line.quantity) || 0} label="Cantidad" onCommit={setQty} />
                            <button type="button" aria-label="Más" onClick={() => setQty(Number(line.quantity || 0) + 1)}><Plus size={16} /></button>
                          </div>
                        </div>
                        <label className="gc-field">
                          <span>Precio unit.</span>
                          <input type="number" inputMode="decimal" min="0" max="1000000" step="0.01" aria-label="Precio unitario" value={line.unitCost} onFocus={(event) => event.currentTarget.select()} onChange={(event) => updateLine(line.key, { unitCost: event.target.value })} />
                        </label>
                        <div className="gc-field">
                          <span>Precio total</span>
                          <strong className="gc-card-total">{fixed(Number(line.quantity || 0) * Number(line.unitCost || 0))}</strong>
                        </div>
                        <div className="gc-field">
                          <span>P. venta</span>
                          <strong>{fixed(product?.precioVenta ?? 0)}</strong>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-8 border-t border-slate-200 bg-slate-50 px-3 py-1 text-sm font-semibold">
            <span>Total: {fixed(total)}</span>
            <span>Importe: {fixed(total)}</span>
          </div>
          <div className="flex justify-end border-t border-slate-100 px-3 py-1">
            <label className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded border-2 border-red-600 px-3 py-0.5 text-sm font-semibold text-red-600"><Scissors size={13} /> Descuento</span>
              <input type="number" min="0" step="0.01" value={discount} onChange={(event) => setDiscount(Number(event.target.value))} className="h-7 w-20 rounded border border-slate-300 px-1 text-right text-sm" />
            </label>
          </div>
          <div className="gc-ped-sum flex items-center justify-between border-t-2 border-slate-200 bg-slate-100 px-3 py-1 text-sm">
            <div className="flex gap-5">
              <span>Cantidad: <strong>{fixed(quantityTotal)}</strong></span>
              <span className="text-green-600">$us: <strong>{fixed(payable / exchangeRate)}</strong></span>
            </div>
            <span className="text-lg font-bold">Total a pagar: {fixed(payable)}</span>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 px-3 py-1.5 text-sm font-semibold text-white">
            <button type="button" onClick={newOrder} className="h-9 rounded bg-slate-800 px-4">+ Nuevo</button>
            <div className="flex gap-2.5">
              <button type="button" disabled={saving || !data} onClick={() => void print()} className="inline-flex h-9 items-center gap-1.5 rounded bg-slate-500 px-4 disabled:opacity-50"><Printer size={14} /> Imprimir</button>
              <button type="button" disabled={saving || !data} onClick={() => void save()} className="inline-flex h-9 items-center gap-1.5 rounded bg-[var(--orbix-brand)] px-8 font-bold disabled:opacity-50"><Save size={14} /> Guardar</button>
            </div>
          </div>
        </div>
      </div>

      <details className="purchase-orders-history min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3">
          <ClipboardList size={16} className="text-[var(--orbix-brand)]" />
          <span className="text-sm font-semibold text-slate-800">Historial reciente</span>
          <span className="ml-auto text-xs text-slate-500">Hasta 100 pedidos</span>
        </summary>
        {orders.length ? (
          <div className="gc-hist-wrap overflow-x-auto border-t border-slate-100">
            <BotonesExportar className="justify-end px-4 py-2" informe={() => ({
              title: "Historial de pedidos",
              tables: [{ headers: ["Pedido", "Proveedor", "Productos", "Fecha", "Estado", "Descuento", "Total"], rows: orders.map((order) => [order.nroPedido || `Pedido #${order.id}`, order.proveedor, order.detalles.map(lineText).join(", "), new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeZone: "America/La_Paz" }).format(new Date(order.fechaPedido)), order.estado, (order.descuento ?? 0).toFixed(2), order.total.toFixed(2)]) }],
            })} />
            <table className="gc-hist-table w-full min-w-[780px] text-left text-sm">
              <thead><tr>{["Pedido", "Proveedor", "Productos", "Fecha", "Estado", "Descuento", "Total", "Acciones"].map((header) => <th key={header} className="px-4 py-2.5 font-medium">{header}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td className="px-4 py-3 font-semibold text-slate-800">{order.nroPedido || `Pedido #${order.id}`}</td>
                    <td className="px-4 py-3 text-slate-600">{order.proveedor}</td>
                    <td className="max-w-[360px] px-4 py-3 text-slate-600">{order.detalles.map(lineText).join(", ")}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">{new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeZone: "America/La_Paz" }).format(new Date(order.fechaPedido))}</td>
                    <td className="px-4 py-3"><span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-800">{order.estado}</span></td>
                    <td className="px-4 py-3 tabular-nums text-slate-600">{money.format(order.descuento ?? 0)}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums text-slate-900">{money.format(order.total)}</td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        <button type="button" onClick={() => printSavedOrder(order)} className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50">Imprimir</button>
                        {order.estado === "PENDIENTE" && (
                          <>
                            <button type="button" onClick={() => { editOrder(order); if (touchLayout !== "desktop") document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" }); }} className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50">Editar</button>
                            <button type="button" onClick={() => setOrderToCancel(order)} className="rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50">Anular</button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {touchLayout !== "desktop" && (
              <div className="gc-cards gc-hist-cards">
                {orders.map((order) => (
                  <article key={order.id} className="gc-card">
                    <header className="gc-card-head">
                      <div>
                        <strong>{order.nroPedido || `Pedido #${order.id}`}</strong>
                        <span>{order.proveedor} · {new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeZone: "America/La_Paz" }).format(new Date(order.fechaPedido))}</span>
                      </div>
                      <span className="gc-badge">{order.estado}</span>
                    </header>
                    <p className="gc-card-items">{order.detalles.map(lineText).join(", ")}</p>
                    <div className="gc-card-sum"><span>Desc. {money.format(order.descuento ?? 0)}</span><strong>{money.format(order.total)}</strong></div>
                    <div className="gc-card-actions">
                      <button type="button" onClick={() => printSavedOrder(order)}>Imprimir</button>
                      {order.estado === "PENDIENTE" && (
                        <>
                          <button type="button" onClick={() => { editOrder(order); setPane("pedido"); document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" }); }}>Editar</button>
                          <button type="button" onClick={() => setOrderToCancel(order)} className="gc-danger">Anular</button>
                        </>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        ) : <p className="border-t border-slate-100 px-4 py-8 text-center text-sm text-slate-500">{data ? "Aún no hay pedidos registrados." : "Cargando pedidos…"}</p>}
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
      {formatFor && (
        <ModalDialog title="Seleccionar Formato de Impresión" description="Elige el formato en el que deseas imprimir el documento:" onClose={() => setFormatFor(null)}>
          <div className="space-y-3">
            {([["letter", "Hoja Carta", "Formato estándar 8.5\" × 11\"", FileText], ["thermal", "Ticket", "Papel térmico de 80 mm", Receipt]] as const).map(([format, title, detail, Icon]) => (
              <button key={format} type="button" onClick={() => { setPreview(orderPrintHtml(formatFor, format)); setFormatFor(null); }} className="flex w-full items-center gap-4 rounded-md border-2 border-slate-200 bg-slate-50 p-4 text-left hover:border-emerald-600">
                <Icon size={34} className="text-emerald-700" />
                <span><strong className="block text-slate-800">{title}</strong><span className="text-sm text-slate-500">{detail}</span></span>
              </button>
            ))}
            <button type="button" onClick={() => setFormatFor(null)} className="ml-auto block h-9 rounded bg-slate-500 px-5 text-sm font-semibold text-white">Cancelar</button>
          </div>
        </ModalDialog>
      )}
      {preview && <PrintPreview title="Pedido de compra" html={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}
