"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Barcode,
  Banknote,
  Minus,
  Plus,
  QrCode,
  Search,
  X,
} from "lucide-react";
import { SalesTable, type SalesTableColumn } from "./sales-table";

type Product = {
  id: number;
  codigo: string | null;
  codigoBarras: string | null;
  nombre: string;
  nombreGenerico: string | null;
  presentacion: string | null;
  peso: number | null;
  volumen: number | null;
  precioVenta: number;
  precioCompra: number;
  granel: boolean;
  controlInventario: boolean;
  disponible: number;
  perecedero: boolean;
  marca: string | null;
  categoria: string | null;
  subcategoria: string | null;
  vencimiento: string | null;
  lote: string;
};
type CartLine = {
  product: Product;
  quantity: number;
  discountMode: "PORCENTAJE" | "MONTO";
  discountValue: number;
};
type Customer = { id: number; nombre: string; tipoDocumento: string; nitCi: string | null };
const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });

export default function PointOfSalePage() {
  const [query, setQuery] = useState("");
  const [barcodeQuery, setBarcodeQuery] = useState("");
  const [customerQuery, setCustomerQuery] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [defaultQuantity, setDefaultQuantity] = useState(1);
  const [discountMode, setDiscountMode] = useState<"PORCENTAJE" | "MONTO">("PORCENTAJE");
  const [discountValue, setDiscountValue] = useState("");
  const [cashReceived, setCashReceived] = useState("");
  const [qrReceived, setQrReceived] = useState("");
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selling, setSelling] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<{ id: number; total: number; credit: boolean } | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  const subtotal = useMemo(
    () =>
      cart.reduce((sum, line) => {
        const grossCents = Math.round(line.product.precioVenta * 100) * line.quantity;
        const discountCents =
          line.discountMode === "PORCENTAJE"
            ? Math.round(grossCents * Math.min(line.discountValue, 100) / 100)
            : Math.round(Math.min(line.discountValue, grossCents / 100) * 100);
        return sum + Math.max(0, Math.round(grossCents - discountCents));
      }, 0) / 100,
    [cart],
  );
  const quantityTotal = useMemo(() => cart.reduce((sum, line) => sum + line.quantity, 0), [cart]);
  const discountAmount = useMemo(() => {
    const value = Number(discountValue) || 0;
    const discount = discountMode === "PORCENTAJE"
      ? subtotal * (Math.min(value, 100) / 100)
      : Math.min(value, subtotal);
    return Math.min(subtotal, Math.round(discount * 100) / 100);
  }, [discountMode, discountValue, subtotal]);
  const total = Math.round(Math.max(0, subtotal - discountAmount) * 100) / 100;
  const cashAmount = Math.round((Number(cashReceived) || 0) * 100);
  const qrAmount = Math.round((Number(qrReceived) || 0) * 100);
  const receivedAmount = (cashAmount + qrAmount) / 100;
  const changeAmount = Math.max(0, receivedAmount - total);
  const amountDue = Math.max(0, total - receivedAmount);
  const changeExceedsCash = changeAmount > cashAmount / 100;
  const invalidPaymentAmounts =
    cashAmount < 0 || qrAmount < 0 || cashAmount + qrAmount > 100_000_000;

  useEffect(() => {
    void loadProducts("");
  }, []);

  const filteredProducts = useMemo(() => {
    const filter = query.trim().toLowerCase();
    return filter
      ? products.filter((product) =>
          [product.nombre, product.codigo, product.codigoBarras]
            .some((value) => value?.toLowerCase().includes(filter)),
        )
      : products;
  }, [products, query]);

  const catalogColumns: SalesTableColumn<Product>[] = [
    { id: "codigo", title: "CÓD", width: 75, render: (product) => product.codigo || "-" },
    { id: "nombre", title: "NOMBRE COMERCIAL", width: 220, render: (product) => product.nombre, className: "font-medium text-slate-800" },
    { id: "generico", title: "NOMBRE GENÉRICO", width: 150, render: (product) => product.nombreGenerico || "-" },
    { id: "forma", title: "FORMA FARM.", width: 105, render: () => "-" },
    {
      id: "concentracion",
      title: "CONCENTRACIÓN",
      width: 115,
      render: (product) => product.peso ? `${product.peso} g` : product.volumen ? `${product.volumen} ml` : "-",
    },
    { id: "accion", title: "ACCIÓN TERAP.", width: 110, render: () => "-" },
    { id: "presentacion", title: "PRESENTACIÓN", width: 150, render: (product) => product.presentacion || "-" },
    { id: "laboratorio", title: "LABORATORIO", width: 135, render: () => "-" },
    { id: "marca", title: "MARCA", width: 110, render: (product) => product.marca || "-" },
    { id: "precio", title: "PRECIO", width: 95, render: (product) => money.format(product.precioVenta), className: "text-right font-bold" },
    {
      id: "stock",
      title: "STOCK",
      width: 80,
      render: (product) => product.controlInventario ? product.disponible : "Sin control",
    },
    { id: "vencimiento", title: "VENCIMIENTO", width: 115, render: (product) => product.vencimiento || "-", className: "text-center" },
    {
      id: "dias-vencimiento",
      title: "DÍAS VENC.",
      width: 85,
      render: (product) => product.vencimiento
        ? Math.ceil((new Date(`${product.vencimiento}T12:00:00`).getTime() - Date.now()) / 86_400_000)
        : "-",
      className: "text-center",
    },
  ];

  const detailColumns: SalesTableColumn<CartLine>[] = [
    { id: "codigo", title: "CÓDIGO", width: 75, render: ({ product }) => product.codigo || "-" },
    { id: "nombre", title: "NOMBRE COMERCIAL", width: 175, render: ({ product }) => product.nombre, className: "font-semibold" },
    { id: "forma", title: "FORMA FARM.", width: 105, render: () => "-" },
    {
      id: "concentracion",
      title: "CONCENTRACIÓN",
      width: 115,
      render: ({ product }) => product.peso ? `${product.peso} g` : product.volumen ? `${product.volumen} ml` : "-",
    },
    { id: "marca", title: "MARCA", width: 110, render: ({ product }) => product.marca || "-" },
    {
      id: "cantidad",
      title: "CANTIDAD",
      width: 150,
      render: ({ product, quantity }) => (
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => changeQuantity(product.id, quantity - (product.granel ? 0.1 : 1))} className="grid size-7 place-items-center rounded-full border border-slate-200"><Minus size={12} /></button>
          <input
            type="number"
            min="0.001"
            step="0.001"
            value={quantity}
            onChange={(event) => changeQuantity(product.id, Number(event.target.value))}
            className="w-14 rounded border border-slate-200 px-1 py-1 text-center"
            aria-label={`Cantidad de ${product.nombre}`}
          />
          <button type="button" onClick={() => changeQuantity(product.id, quantity + (product.granel ? 0.1 : 1))} className="grid size-7 place-items-center rounded-full border border-slate-200"><Plus size={12} /></button>
        </div>
      ),
    },
    { id: "precio", title: "PRECIO UNIT.", width: 100, render: ({ product }) => money.format(product.precioVenta), className: "text-right" },
    {
      id: "descuento",
      title: "DESCUENTO",
      width: 155,
      render: ({ product, discountMode: lineMode, discountValue: lineValue }) => (
        <div className="flex items-center gap-1">
          <div className="flex overflow-hidden rounded border border-slate-200">
            <button
              type="button"
              onClick={() => setCart((current) => current.map((line) => line.product.id === product.id ? { ...line, discountMode: "PORCENTAJE" } : line))}
              className={`px-2 py-1 ${lineMode === "PORCENTAJE" ? "bg-blue-600 text-white" : "bg-white"}`}
            >
              %
            </button>
            <button
              type="button"
              onClick={() => setCart((current) => current.map((line) => line.product.id === product.id ? { ...line, discountMode: "MONTO" } : line))}
              className={`px-2 py-1 ${lineMode === "MONTO" ? "bg-blue-600 text-white" : "bg-white"}`}
            >
              Bs
            </button>
          </div>
          <input
            type="number"
            min="0"
            step="0.01"
            value={lineValue}
            onChange={(event) => setCart((current) => current.map((line) => line.product.id === product.id ? { ...line, discountValue: Math.max(0, Number(event.target.value) || 0) } : line))}
            className="w-16 rounded border border-slate-200 px-1 py-1 text-right"
            aria-label={`Descuento de ${product.nombre}`}
          />
        </div>
      ),
    },
    { id: "costo", title: "PRECIO DE COMPRA", width: 125, render: ({ product, quantity }) => money.format(product.precioCompra * quantity), className: "text-right" },
    {
      id: "subtotal",
      title: "SUB TOTAL",
      width: 100,
      render: (line) => {
        const gross = line.product.precioVenta * line.quantity;
        const discount = line.discountMode === "PORCENTAJE"
          ? gross * Math.min(line.discountValue, 100) / 100
          : Math.min(line.discountValue, gross);
        return money.format(gross - discount);
      },
      className: "text-right font-bold text-emerald-700",
    },
    { id: "vencimiento", title: "VENCIMIENTO", width: 115, render: ({ product }) => product.vencimiento || "-", className: "text-center" },
    { id: "lote", title: "LOTE", width: 95, render: ({ product }) => product.lote || "-", className: "text-center" },
    { id: "stock", title: "STOCK", width: 90, render: ({ product }) => product.controlInventario ? product.disponible : "Sin control", className: "text-center" },
    {
      id: "acciones",
      title: "ACCIONES",
      width: 75,
      render: ({ product }) => (
        <button type="button" onClick={() => changeQuantity(product.id, 0)} className="rounded bg-rose-600 px-2 py-1 font-bold text-white" aria-label={`Eliminar ${product.nombre}`}>X</button>
      ),
    },
  ];

  async function loadProducts(search: string) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/ventas/productos?q=${encodeURIComponent(search)}`, { cache: "no-store" });
      const result = (await response.json()) as { error?: string; products?: Product[] };
      if (!response.ok) throw new Error(result.error || "No se pudieron cargar los productos.");
      setProducts(result.products ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los productos.");
    } finally {
      setLoading(false);
    }
  }

  function searchProducts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadProducts(query.trim());
  }

  async function searchCustomers(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const search = customerQuery.trim();
    if (search.length < 2) {
      setCustomers([]);
      return;
    }
    try {
      const response = await fetch(`/api/clientes?q=${encodeURIComponent(search)}`, { cache: "no-store" });
      const result = (await response.json()) as { error?: string; customers?: Customer[] };
      if (!response.ok) throw new Error(result.error || "No se pudieron buscar clientes.");
      setCustomers(result.customers ?? []);
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "No se pudieron buscar clientes.");
    }
  }

  function addToCart(product: Product, quantity = defaultQuantity) {
    if (product.controlInventario && product.disponible <= 0) return;
    setCart((current) => {
      const existing = current.find((line) => line.product.id === product.id);
      if (existing) {
        return current.map((line) =>
          line.product.id === product.id ? { ...line, quantity: line.quantity + quantity } : line,
        );
      }
      return [...current, { product, quantity, discountMode: "MONTO", discountValue: 0 }];
    });
  }

  function changeQuantity(productId: number, quantity: number) {
    quantity = Math.round(quantity * 1000) / 1000;
    setCart((current) =>
      quantity <= 0
        ? current.filter((line) => line.product.id !== productId)
        : current.map((line) => (line.product.id === productId ? { ...line, quantity } : line)),
    );
  }

  function newSale() {
    setCart([]);
    setDiscountValue("");
    setSelectedCustomer(null);
    setCustomerQuery("");
    setCustomers([]);
    setCashReceived("");
    setQrReceived("");
    setReceipt(null);
    setError("");
    setPaymentOpen(false);
    searchInput.current?.focus();
  }

  async function finishSale() {
    setError("");
    setSelling(true);
    try {
      const response = await fetch("/api/ventas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map(({ product, quantity, discountMode, discountValue }) => ({
            productId: product.id,
            quantity,
            discountMode,
            discountValue,
          })),
          customerId: selectedCustomer?.id ?? null,
          method:
            cashAmount > 0 && qrAmount > 0
              ? "MIXTO"
              : qrAmount > 0
                ? "TRANSFERENCIA"
                : "EFECTIVO",
          paid: receivedAmount,
          cashAmount: cashAmount / 100,
          qrAmount: qrAmount / 100,
          discountMode,
          discountValue: Number(discountValue) || 0,
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        sale?: { id: number; total: number; credit: boolean };
      };
      if (!response.ok || !result.sale) throw new Error(result.error || "No se pudo registrar la venta.");
      setReceipt(result.sale);
      setPaymentOpen(false);
      setCart([]);
      setCashReceived("");
      setQrReceived("");
      setDiscountValue("");
      setSelectedCustomer(null);
      setCustomerQuery("");
      setCustomers([]);
      await loadProducts("");
    } catch (saleError) {
      setError(saleError instanceof Error ? saleError.message : "No se pudo registrar la venta.");
    } finally {
      setSelling(false);
    }
  }

  return (
    <div className="flex h-[calc(100vh-148px)] min-h-[620px] flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2">
        <select className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs outline-none focus:border-[var(--orbix-brand)]">
          <option value="">Todos los productos</option>
          <option value="codigo">Código</option>
          <option value="nombre">Nombre</option>
        </select>
        <form onSubmit={searchProducts} className="relative w-[220px]">
          <input
            ref={searchInput}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar producto..."
            className="h-9 w-full rounded-md border border-slate-200 pl-3 pr-9 text-xs outline-none focus:border-[var(--orbix-brand)]"
          />
          <button aria-label="Buscar producto" className="absolute right-2 top-2 text-slate-400"><Search size={18} /></button>
        </form>
        <div className="relative w-[200px]">
          <input
            value={barcodeQuery}
            onChange={(event) => setBarcodeQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                const found = products.find((product) => product.codigoBarras === barcodeQuery.trim());
                if (found) {
                  addToCart(found);
                  setBarcodeQuery("");
                }
              }
            }}
            placeholder="Código de barras..."
            className="h-9 w-full rounded-md border border-slate-200 pl-3 pr-9 text-xs outline-none focus:border-[var(--orbix-brand)]"
          />
          <Barcode size={16} className="absolute right-3 top-2.5 text-slate-400" />
        </div>
        <div className="flex h-9 items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-2">
          <span className="text-xs font-semibold text-emerald-800">Cant:</span>
          <input
            type="number"
            min="0.001"
            step="0.001"
            value={defaultQuantity}
            onChange={(event) => setDefaultQuantity(Math.max(0.001, Number(event.target.value) || 1))}
            className="w-14 border-0 bg-white text-center text-xs font-bold text-emerald-800 outline-none"
          />
        </div>
      </div>

      {error && <p role="alert" className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-800">{error}</p>}
      {receipt && (
        <p role="status" className="border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800">
          {receipt.credit ? "Venta a crédito" : "Nota de venta"} #{receipt.id} registrada · {money.format(receipt.total)}
        </p>
      )}

      <section className="flex min-h-0 flex-[1.1] flex-col">
        <SalesTable
          title="CATÁLOGO DE PRODUCTOS"
          columns={catalogColumns}
          rows={filteredProducts}
          rowKey={(product) => product.id}
          storageKey="orbix-sales-catalog-columns"
          headerClassName="bg-[var(--orbix-brand)] text-white"
          rowClassName={() => "cursor-pointer"}
          emptyMessage={loading ? "Cargando productos..." : "No se encontraron productos"}
          selectable
          onRowDoubleClick={(product) => addToCart(product)}
        />
      </section>

      <div className="h-0.5 shrink-0 bg-[var(--orbix-brand)]" />

      <section className="flex min-h-[250px] flex-[0.95] flex-col">
        <SalesTable
          title="DETALLE DE VENTA"
          columns={detailColumns}
          rows={cart}
          rowKey={(line) => line.product.id}
          storageKey="orbix-sales-detail-columns"
          headerClassName="bg-[var(--orbix-brand)] text-white"
          emptyMessage="Agrega productos desde el catálogo para comenzar."
        />
      </section>

      <div className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-slate-50 px-3 py-2">
        <div className="text-xs"><span className="font-semibold text-slate-500">Cantidad:</span> <strong>{quantityTotal.toFixed(2)}</strong></div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Descuento</span>
          <div className="flex overflow-hidden rounded-md border border-slate-200">
            <button onClick={() => setDiscountMode("PORCENTAJE")} className={`px-2 py-1 text-xs ${discountMode === "PORCENTAJE" ? "bg-[var(--orbix-brand)] text-white" : "bg-white"}`}>%</button>
            <button onClick={() => setDiscountMode("MONTO")} className={`px-2 py-1 text-xs ${discountMode === "MONTO" ? "bg-[var(--orbix-brand)] text-white" : "bg-white"}`}>Bs</button>
          </div>
          <input
            type="number"
            min="0"
            step="0.01"
            value={discountValue}
            onChange={(event) => setDiscountValue(event.target.value)}
            className="h-8 w-16 rounded-md border border-slate-200 text-center text-xs"
            placeholder="0.00"
          />
          <span className="text-xs"><span className="font-semibold text-slate-500">Importe:</span> <strong>{money.format(subtotal)}</strong></span>
          <span className="ml-3 text-sm text-slate-500">Total Bs:</span>
          <strong className="text-2xl text-[var(--orbix-brand)]">{total.toFixed(2)}</strong>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-slate-200 px-3 py-2">
        <div className="flex gap-2">
          <button onClick={newSale} className="h-10 rounded-md border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Nuevo</button>
          <button onClick={() => setReceipt(null)} className="h-10 rounded-md border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Guardar</button>
        </div>
        <button
          onClick={() => {
            if (cart.length === 0) return;
            setCashReceived(total.toFixed(2));
            setQrReceived("0.00");
            setPaymentOpen(true);
          }}
          disabled={cart.length === 0}
          className="flex h-11 items-center gap-2 rounded-md bg-[var(--orbix-brand)] px-8 text-sm font-bold text-white disabled:opacity-50"
        >
          <Banknote size={18} /> Cobrar
        </button>
      </div>

      {paymentOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4">
          <div className="w-full max-w-2xl overflow-hidden rounded-lg bg-white shadow-2xl">
            <div className="relative flex items-center justify-center bg-[var(--orbix-brand)] px-5 py-4 text-white">
              <h2 className="text-center text-base font-bold uppercase tracking-wide">Método de pago</h2>
              <button onClick={() => setPaymentOpen(false)} aria-label="Cerrar" className="absolute right-4 rounded p-1 text-white hover:bg-white/15"><X size={20} /></button>
            </div>
            <div className="space-y-4 p-5">
              <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
                Deja vacío el cliente para registrar la venta como <strong>CONSUMIDOR FINAL</strong>.
              </div>
              <form onSubmit={searchCustomers} className="flex gap-2">
                {selectedCustomer ? (
                  <div className="flex h-10 flex-1 items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 px-3 text-xs">
                    <strong>{selectedCustomer.nombre}</strong>
                    <button type="button" onClick={() => setSelectedCustomer(null)} className="text-emerald-700">Consumidor final</button>
                  </div>
                ) : (
                  <>
                    <input
                      value={customerQuery}
                      onChange={(event) => setCustomerQuery(event.target.value)}
                      placeholder="Buscar cliente..."
                      className="h-10 min-w-0 flex-1 rounded-md border border-slate-200 px-3 text-sm"
                    />
                    <button className="rounded-md border border-slate-200 px-3 text-xs font-semibold">Buscar</button>
                  </>
                )}
              </form>
              {customers.length > 0 && !selectedCustomer && (
                <div className="max-h-32 overflow-auto rounded-md border border-slate-200">
                  {customers.map((customer) => (
                    <button
                      type="button"
                      key={customer.id}
                      onClick={() => { setSelectedCustomer(customer); setCustomers([]); }}
                      className="block w-full border-b border-slate-100 px-3 py-2 text-left text-xs last:border-0 hover:bg-emerald-50"
                    >
                      <strong>{customer.nombre}</strong> · {customer.nitCi || customer.tipoDocumento}
                    </button>
                  ))}
                </div>
              )}
              <div className="py-1 text-center">
                <span className="text-sm font-semibold text-slate-500">Total Bs</span>
                <strong className="ml-2 text-3xl font-extrabold tracking-tight text-[var(--orbix-brand)]">
                  {total.toFixed(2)}
                </strong>
              </div>
              <div className="overflow-hidden rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="bg-[var(--orbix-brand)] text-white">
                      <th className="w-[42%] px-3 py-2.5 text-left text-xs font-bold">Método de Pago</th>
                      <th className="px-3 py-2.5 text-right text-xs font-bold">Importe Bs</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-slate-200">
                      <td className="px-3 py-2.5 font-semibold text-slate-700">
                        <span className="flex items-center gap-2"><Banknote size={16} className="text-emerald-600" /> EFECTIVO</span>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min="0"
                          max="1000000"
                          step="0.01"
                          value={cashReceived}
                          onChange={(event) => setCashReceived(event.target.value)}
                          aria-label="Importe en efectivo recibido"
                          className="h-9 w-full border-0 bg-transparent px-2 text-right text-sm font-semibold text-slate-800 outline-none focus:rounded focus:bg-[var(--orbix-brand-soft)]"
                        />
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 font-semibold text-slate-700">
                        <span className="flex items-center gap-2"><QrCode size={16} className="text-blue-600" /> QR / BILLETERA</span>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min="0"
                          max="1000000"
                          step="0.01"
                          value={qrReceived}
                          onChange={(event) => setQrReceived(event.target.value)}
                          aria-label="Importe pagado por QR"
                          className="h-9 w-full border-0 bg-transparent px-2 text-right text-sm font-semibold text-slate-800 outline-none focus:rounded focus:bg-[var(--orbix-brand-soft)]"
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between gap-3 text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setCashReceived(total.toFixed(2));
                    setQrReceived("0.00");
                  }}
                  className="rounded-md border border-[var(--orbix-brand)] px-3 py-1.5 text-xs font-semibold text-[var(--orbix-brand)] hover:bg-[var(--orbix-brand-soft)]"
                >
                  Importe exacto
                </button>
                <div className="text-right">
                  {invalidPaymentAmounts ? (
                    <span className="font-semibold text-rose-700">Revisa los importes de pago.</span>
                  ) : amountDue > 0 ? (
                    <span className="font-semibold text-rose-700">Falta: {money.format(amountDue)}</span>
                  ) : changeExceedsCash ? (
                    <span className="font-semibold text-rose-700">El cambio debe salir del efectivo.</span>
                  ) : (
                    <span><span className="text-slate-500">Cambio:</span> <strong className="text-[var(--orbix-brand)]">{money.format(changeAmount)}</strong></span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
              <button onClick={() => setPaymentOpen(false)} className="h-10 rounded-md border border-slate-200 px-4 text-sm font-semibold">Cancelar</button>
              <button
                onClick={finishSale}
                disabled={selling || invalidPaymentAmounts || amountDue > 0 || changeExceedsCash || receivedAmount > 1_000_000}
                className="h-10 rounded-md bg-emerald-600 px-5 text-sm font-bold text-white disabled:opacity-50"
              >
                {selling ? "Registrando…" : "Confirmar pago"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
