"use client";

import { useState } from "react";
import { ClipboardList, Package, RefreshCw, ShoppingBag, Users } from "lucide-react";
import { Check, Plus, X } from "lucide-react";
import { useTouchLayout } from "@/lib/use-touch-layout";
import {
  isActivePurchase,
  isShippingPending,
  isWithinEditWindow,
  type OrderSummary,
  type Product,
  type PurchaseSummary,
  type Supplier,
} from "./purchase-types";

type Tab = "productos" | "pedidos" | "compras" | "proveedores";

const tabs = [
  ["productos", "Productos", Package],
  ["pedidos", "Pedidos", ClipboardList],
  ["compras", "Compras", ShoppingBag],
  ["proveedores", "Proveedores", Users],
] as const;

const filterOptions: Record<Tab, Array<[string, string]>> = {
  productos: [["todos", "Todos"], ["nombre", "Nombre"], ["codigo", "Código"], ["marca", "Marca"]],
  pedidos: [["todos", "Todos"], ["numero", "Número"], ["cliente", "Cliente"], ["fecha", "Fecha"]],
  compras: [["todos", "Todos"], ["factura", "Factura"], ["proveedor", "Proveedor"], ["fecha", "Fecha"]],
  proveedores: [["todos", "Todos"], ["nombre", "Nombre"], ["documento", "Documento"], ["contacto", "Contacto"]],
};

function formatDay(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

function filterRows<T>(rows: T[], fields: (row: T) => Record<string, string>, field: string, query: string, inner: string) {
  const q = query.trim().toLocaleLowerCase("es");
  const q2 = inner.trim().toLocaleLowerCase("es");
  const includes = (values: string[], text: string) => values.some((value) => value.toLocaleLowerCase("es").includes(text));
  return rows.filter((row) => {
    const values = fields(row);
    return (!q || includes(field === "todos" ? Object.values(values) : [values[field] ?? ""], q)) &&
      (!q2 || includes(Object.values(values), q2));
  });
}

const th = "sticky top-0 bg-[var(--orbix-brand)] px-2 py-1.5 text-left font-semibold text-white";
const td = "border-b border-slate-200 px-2 py-1.5";
const row = "cursor-pointer select-none odd:bg-white even:bg-slate-50 hover:bg-[var(--orbix-brand-soft)]";

export function PurchasePanel({
  products,
  suppliers,
  purchases,
  orders,
  onOpen,
  onRefreshProducts,
  onPickProduct,
  onPickOrder,
  onPickSupplier,
  onEditPurchase,
  onCancelPurchase,
  onClose,
}: {
  products: Product[];
  suppliers: Supplier[];
  purchases: PurchaseSummary[];
  orders: OrderSummary[] | null;
  onOpen: (tab: Tab) => void;
  onRefreshProducts: () => void;
  onPickProduct: (product: Product) => void;
  onPickOrder: (order: OrderSummary) => void;
  onPickSupplier: (supplier: Supplier) => void;
  onEditPurchase: (purchase: PurchaseSummary) => void;
  onCancelPurchase: (purchase: PurchaseSummary) => void;
  /** Solo en vista táctil: cierra el panel (hoja/drawer). */
  onClose?: () => void;
}) {
  const touchLayout = useTouchLayout();
  const touch = touchLayout !== "desktop";
  const [justAdded, setJustAdded] = useState("");
  const mark = (text: string) => { setJustAdded(text); window.setTimeout(() => setJustAdded(""), 2500); };
  const [tab, setTab] = useState<Tab>("productos");
  const [field, setField] = useState("todos");
  const [query, setQuery] = useState("");
  const [inner, setInner] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  // En el celular no hay selector de columna: se busca en todas.
  const column = touchLayout === "mobile" ? "todos" : field;

  const selected = purchases.find((purchase) => purchase.id === selectedId) ?? null;
  const canModify = Boolean(selected && isActivePurchase(selected) && isShippingPending(selected) && isWithinEditWindow(selected));
  const selectionMessage = !selected
    ? "Selecciona una compra."
    : !isActivePurchase(selected)
      ? "Compra anulada."
      : !isShippingPending(selected)
        ? "Estado de envío al SIAT cambió; no se puede modificar localmente."
        : !isWithinEditWindow(selected)
          ? "Fuera del plazo de 24 horas."
          : "Doble clic o usa Editar; anular requiere código por correo.";

  function changeTab(next: Tab) {
    setTab(next);
    setField("todos");
    setQuery("");
    setInner("");
    setSelectedId(null);
    onOpen(next);
  }

  return (
    <aside className="gc-panel flex w-[520px] min-w-[420px] shrink-0 flex-col overflow-hidden border-l-2 border-slate-300 bg-white">
      {touch && (
        <div className="gc-panel-head">
          <strong>{justAdded ? <span className="gc-added"><Check size={16} /> {justAdded}</span> : "Agregar a la compra"}</strong>
          {onClose && <button type="button" onClick={onClose} aria-label="Cerrar panel"><X size={18} /> Listo</button>}
        </div>
      )}
      <div role="tablist" className="flex shrink-0 border-b-2 border-slate-300">
        {tabs.map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => changeTab(key)}
            className={`flex flex-1 items-center justify-center gap-1 border-b-2 border-[var(--orbix-brand)] px-1.5 py-2.5 text-xs font-semibold ${tab === key ? "bg-white text-[var(--orbix-brand)]" : "bg-[var(--orbix-brand)] text-white"}`}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
        {!touch && (
          <button type="button" aria-label="Menú del panel" title="Menú del panel" onClick={() => window.alert("Menú del panel en desarrollo.")} className="shrink-0 border-b-2 border-[var(--orbix-brand)] bg-[var(--orbix-brand)] px-3 text-base font-bold text-white">≡</button>
        )}
      </div>
      {touchLayout !== "mobile" && <p className="px-3 pt-2 text-xs text-slate-500">Selecciona la columna que deseas buscar</p>}
      <div className="gc-panel-filters flex shrink-0 items-center gap-1.5 px-3 pb-2 pt-1">
        {touchLayout !== "mobile" && (
          <select aria-label="Columna a buscar" value={field} onChange={(event) => setField(event.target.value)} className="h-8 rounded border border-slate-300 bg-white px-2 text-xs">
          {filterOptions[tab].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        )}
        <input value={query} onChange={(event) => { setQuery(event.target.value); setInner(""); }} placeholder="Buscar" className="h-8 min-w-0 flex-1 rounded border border-slate-300 px-2 text-xs" />
        <input value={inner} onChange={(event) => setInner(event.target.value)} placeholder="Buscar en resultados..." className="h-8 min-w-0 flex-1 rounded border border-slate-300 px-2 text-xs" />
        {tab === "productos" && (
          <button type="button" aria-label="Actualizar lista de productos" title="Actualizar lista de productos" onClick={() => { setQuery(""); setInner(""); onRefreshProducts(); }} className="grid size-8 shrink-0 place-items-center rounded border border-slate-300">
            <RefreshCw size={14} />
          </button>
        )}
      </div>
      {tab === "compras" && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 px-3 pb-2 text-xs">
          <button type="button" disabled={!canModify} onClick={() => selected && onEditPurchase(selected)} className="rounded border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-50">Editar seleccionada</button>
          <button type="button" disabled={!canModify} onClick={() => selected && onCancelPurchase(selected)} className="rounded border border-red-600 bg-white px-2.5 py-1 text-red-700 disabled:opacity-50">Anular seleccionada</button>
          <span className="text-slate-500">{selectionMessage}</span>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="gc-panel-table w-full border-collapse text-xs">
          {tab === "productos" && (
            <>
              <thead><tr><th className={th}>Nombre Comercial</th><th className={th}>Marca</th><th className={th}>Código Barras</th><th className={`${th} text-right`}>Existencia</th>{touch && <th className={th}></th>}</tr></thead>
              <tbody>
                {filterRows(products, (p) => ({ nombre: p.nombre, codigo: `${p.codigo ?? ""} ${p.codigoBarras ?? ""}`, marca: p.marca ?? "" }), column, query, inner).map((p) => (
                  <tr key={p.id} className={row} onDoubleClick={() => onPickProduct(p)}>
                    <td data-label={touch ? "Nombre" : undefined} className={td}>{p.nombre}</td><td data-label={touch ? "Marca" : undefined} className={td}>{p.marca ?? ""}</td><td data-label={touch ? "Código" : undefined} className={td}>{p.codigoBarras || p.codigo || ""}</td><td data-label={touch ? "Existencia" : undefined} className={`${td} text-right tabular-nums`}>{p.existencia}</td>
                    {touch && <td className={`${td} gc-add-cell`}><button type="button" aria-label="Agregar" onClick={() => { onPickProduct(p); mark(p.nombre); }} className="gc-add-btn"><Plus size={16} /></button></td>}
                  </tr>
                ))}
              </tbody>
            </>
          )}
          {tab === "pedidos" && (
            <>
              <thead><tr><th className={th}>Fecha</th><th className={th}>Proveedor</th><th className={`${th} text-center`}>Ítems</th><th className={`${th} text-right`}>Total</th>{touch && <th className={th}></th>}</tr></thead>
              <tbody>
                {orders === null && <tr><td className={td} colSpan={4}>Cargando pedidos…</td></tr>}
                {filterRows(orders ?? [], (o) => ({ numero: o.nroPedido ?? String(o.id), cliente: o.proveedor, fecha: formatDay(o.fechaPedido) }), column, query, inner).map((o) => (
                  <tr key={o.id} className={row} onDoubleClick={() => onPickOrder(o)}>
                    <td data-label={touch ? "Fecha" : undefined} className={td}>{formatDay(o.fechaPedido)}</td><td data-label={touch ? "Proveedor" : undefined} className={td}>{o.proveedor}</td><td data-label={touch ? "Ítems" : undefined} className={`${td} text-center`}>{o.detalles.length}</td><td data-label={touch ? "Total" : undefined} className={`${td} text-right tabular-nums`}>{o.total.toFixed(2)}</td>
                    {touch && <td className={`${td} gc-add-cell`}><button type="button" aria-label="Agregar" onClick={() => { onPickOrder(o); mark("Pedido cargado"); }} className="gc-add-btn"><Plus size={16} /></button></td>}
                  </tr>
                ))}
              </tbody>
            </>
          )}
          {tab === "compras" && (
            <>
              <thead><tr><th className={th}>Fecha</th><th className={th}>NIT</th><th className={th}>Proveedor</th><th className={`${th} text-right`}>Total</th><th className={th}>Estado / SIAT</th></tr></thead>
              <tbody>
                {purchases.length === 0 && <tr><td className={td} colSpan={5}>No hay compras registradas</td></tr>}
                {filterRows(purchases, (c) => ({ factura: c.nroFactura ?? "", proveedor: `${c.razonSocial ?? ""} ${c.nitProveedor ?? ""}`, fecha: (c.fechaFactura ?? "").slice(0, 10) }), column, query, inner).map((c) => (
                  <tr key={c.id} className={`${row} ${selectedId === c.id ? "!bg-[var(--orbix-brand-soft)] font-semibold" : ""}`} onClick={() => setSelectedId(c.id)} onDoubleClick={() => onEditPurchase(c)}>
                    <td data-label={touch ? "Fecha" : undefined} className={td}>{(c.fechaFactura ?? "").slice(0, 10) || "—"}</td><td data-label={touch ? "NIT" : undefined} className={td}>{c.nitProveedor || "—"}</td><td data-label={touch ? "Proveedor" : undefined} className={td}>{c.razonSocial || "—"}</td><td data-label={touch ? "Total" : undefined} className={`${td} text-right tabular-nums`}>{c.importeTotal.toFixed(2)}</td>
                    <td data-label={touch ? "Estado" : undefined} className={td}>{c.estado.toUpperCase() === "ACTIVA" ? "ACTIVO" : "ANULADO"} / SIAT {c.estadoEnvio || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </>
          )}
          {tab === "proveedores" && (
            <>
              <thead><tr><th className={th}>Nombre Fiscal</th><th className={th}>NIT/CI</th><th className={th}>Teléfono</th><th className={th}>Email</th>{touch && <th className={th}></th>}</tr></thead>
              <tbody>
                {filterRows(suppliers, (s) => ({ nombre: s.nombreFiscal, documento: s.numeroDocumento ?? "", contacto: s.contacto ?? "" }), column, query, inner).map((s) => (
                  <tr key={s.id} className={row} onDoubleClick={() => onPickSupplier(s)}>
                    <td data-label={touch ? "Proveedor" : undefined} className={td}>{s.nombreFiscal}</td><td data-label={touch ? "NIT/CI" : undefined} className={td}>{s.numeroDocumento ?? ""}</td><td data-label={touch ? "Teléfono" : undefined} className={td}>{s.telefono ?? ""}</td><td data-label={touch ? "Email" : undefined} className={td}>{s.email ?? ""}</td>
                    {touch && <td className={`${td} gc-add-cell`}><button type="button" aria-label="Agregar" onClick={() => { onPickSupplier(s); mark(s.nombreFiscal); }} className="gc-add-btn"><Plus size={16} /></button></td>}
                  </tr>
                ))}
              </tbody>
            </>
          )}
        </table>
      </div>
    </aside>
  );
}
