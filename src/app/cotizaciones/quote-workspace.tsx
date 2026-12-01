"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FileText, Plus, Trash2 } from "lucide-react";

type Branch = { id: number; nombre: string };
type Customer = { id: number; nombre: string; nitCi: string | null; telefono: string | null };
type Product = {
  id: number;
  nombre: string;
  codigo: string | null;
  granel: boolean;
  precioVenta: number;
};
type Quote = {
  id: number;
  nroCotizacion: string | null;
  idCliente: number | null;
  nitCi: string | null;
  nombreCliente: string | null;
  glosa: string | null;
  importe: number;
  descuento: number;
  estado: string;
  tipoCambio: number;
  formaPago: string | null;
  ofertaValida: string | null;
  disposicionEntrega: string | null;
  lugarEntrega: string | null;
  total: number;
  createdAt: string;
  sucursalId: number | null;
  sucursal: { nombre: string };
  detalles: {
    idProducto: number;
    cantidad: number;
    precioUnitario: number;
    subtotal: number;
    producto: { nombre: string };
  }[];
};
type QuoteData = {
  branches: Branch[];
  customers: Customer[];
  products: Product[];
  quotes: Quote[];
};
type QuoteLine = { productId: number; quantity: number };

const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });

export function QuoteWorkspace() {
  const router = useRouter();
  const [data, setData] = useState<QuoteData>({ branches: [], customers: [], products: [], quotes: [] });
  const [branchId, setBranchId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [nitCi, setNitCi] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [glosa, setGlosa] = useState("");
  const [discount, setDiscount] = useState("0.00");
  const [exchangeRate, setExchangeRate] = useState("6.96");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [offerValidity, setOfferValidity] = useState("");
  const [deliveryTerms, setDeliveryTerms] = useState("");
  const [deliveryLocation, setDeliveryLocation] = useState("");
  const [quoteSearch, setQuoteSearch] = useState("");
  const [quoteToPrint, setQuoteToPrint] = useState<Quote | null>(null);
  const [quotePrintFormat, setQuotePrintFormat] = useState<"letter" | "thermal">("letter");
  const [lines, setLines] = useState<QuoteLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    const response = await fetch("/api/cotizaciones", { cache: "no-store" });
    const result = (await response.json()) as QuoteData & { error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudieron cargar las cotizaciones.");
    setData(result);
    setBranchId((current) => current || String(result.branches[0]?.id ?? ""));
    return result;
  }

  const subtotal = lines.reduce((sum, line) => {
    const product = data.products.find((item) => item.id === line.productId);
    return sum + Math.round((product?.precioVenta ?? 0) * 100 * line.quantity);
  }, 0) / 100;
  const total = Math.max(0, subtotal - (Number(discount) || 0));
  const filteredQuotes = data.quotes.filter((quote) => {
    const query = quoteSearch.trim().toLocaleLowerCase();
    return !query || [
      quote.nroCotizacion,
      quote.nitCi,
      quote.nombreCliente,
    ].some((value) => value?.toLocaleLowerCase().includes(query));
  });

  useEffect(() => {
    let active = true;
    void fetch("/api/cotizaciones", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as QuoteData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar las cotizaciones.");
        if (active) {
          setData(result);
          setBranchId(String(result.branches[0]?.id ?? ""));
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Error al cargar cotizaciones.");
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

  function whatsappQuote(quote: Quote) {
    const customer = data.customers.find((item) => item.id === quote.idCliente);
    const phone = customer?.telefono?.replace(/\D/g, "");
    const text = [
      `Cotización ${quote.nroCotizacion ?? `COT-${quote.id}`}`,
      `Cliente: ${quote.nombreCliente ?? "Consumidor final"}`,
      `Total: ${money.format(quote.total)}`,
      quote.ofertaValida ? `Oferta válida: ${quote.ofertaValida}` : "",
      quote.glosa ? `Observación: ${quote.glosa}` : "",
    ].filter(Boolean).join("\n");
    const url = phone
      ? `https://wa.me/${phone.startsWith("591") ? phone : `591${phone}`}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function convertQuoteToSale(quote: Quote) {
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`/api/cotizaciones/${quote.id}`, { method: "POST" });
      const result = (await response.json()) as { error?: string; success?: boolean };
      if (!response.ok || !result.success) throw new Error(result.error || "No se pudo convertir la cotización.");
      window.sessionStorage.setItem("orbix_quote_to_sale", String(quote.id));
      router.push("/ventas");
    } catch (conversionError) {
      setError(conversionError instanceof Error ? conversionError.message : "No se pudo convertir la cotización.");
    }
  }

  async function createQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!lines.length) {
      setError("Agrega al menos un producto.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/cotizaciones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId: Number(branchId),
          customerId: customerId ? Number(customerId) : null,
          nitCi,
          customerName,
          glosa,
          discount: Number(discount),
          exchangeRate: Number(exchangeRate),
          paymentTerms,
          offerValidity,
          deliveryTerms,
          deliveryLocation,
          items: lines,
        }),
      });
      const result = (await response.json()) as { quote?: { id: number; nroCotizacion: string }; error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar la cotización.");
      setSuccess(`Cotización ${result.quote?.nroCotizacion ?? ""} creada. No es una factura y no descuenta inventario.`);
      setLines([]);
      setGlosa("");
      const refreshed = await load();
      const savedQuote = refreshed.quotes.find((quote) => quote.id === result.quote?.id);
      if (savedQuote) {
        setQuoteToPrint(savedQuote);
        window.setTimeout(() => window.print(), 0);
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar la cotización.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Ventas</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Cotizaciones</h1>
        <p className="mt-2 text-sm text-slate-500">Propuestas de venta con precios actuales; no son comprobantes fiscales ni reservan stock.</p>
      </header>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Cargando cotizaciones…</div>
      ) : (
        <>
          <form onSubmit={createQuote} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="grid gap-3 md:grid-cols-3">
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Sucursal
                <select required value={branchId} onChange={(event) => setBranchId(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                  {data.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Cliente registrado (opcional)
                <select value={customerId} onChange={(event) => {
                  const selectedId = event.target.value;
                  const selectedCustomer = data.customers.find((customer) => String(customer.id) === selectedId);
                  setCustomerId(selectedId);
                  if (selectedCustomer) {
                    setNitCi(selectedCustomer.nitCi ?? "");
                    setCustomerName(selectedCustomer.nombre);
                  }
                }} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                  <option value="">Cliente libre / consumidor final</option>
                  {data.customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.nombre}{customer.nitCi ? ` · ${customer.nitCi}` : ""}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                NIT / CI / CEX
                <input maxLength={50} value={nitCi} onChange={(event) => { setCustomerId(""); setNitCi(event.target.value); }} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Nombre / razón social
                <input maxLength={200} value={customerName} onChange={(event) => { setCustomerId(""); setCustomerName(event.target.value); }} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Tipo de cambio
                <input type="number" min="0.01" step="0.01" required value={exchangeRate} onChange={(event) => setExchangeRate(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Forma de pago
                <select value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                  <option value="">Seleccionar…</option>
                  <option>Contado</option><option>Crédito 15 días</option><option>Crédito 30 días</option><option>Crédito 60 días</option><option>Transferencia</option>
                </select>
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Oferta válida
                <input maxLength={100} value={offerValidity} onChange={(event) => setOfferValidity(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" placeholder="Ej.: 7 días" />
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Disposición de entrega
                <input maxLength={200} value={deliveryTerms} onChange={(event) => setDeliveryTerms(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" placeholder="Ej.: Inmediata" />
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Lugar de entrega
                <input maxLength={250} value={deliveryLocation} onChange={(event) => setDeliveryLocation(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600 md:col-span-3">
                Glosa / observación
                <input maxLength={500} value={glosa} onChange={(event) => setGlosa(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              </label>
            </div>
            <div className="grid items-end gap-3 md:grid-cols-[1fr_150px_auto]">
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Producto
                <select value={productId} onChange={(event) => setProductId(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                  <option value="">Seleccionar producto</option>
                  {data.products.map((product) => <option key={product.id} value={product.id}>{product.codigo ? `${product.codigo} · ` : ""}{product.nombre} — {money.format(product.precioVenta)}</option>)}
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
                {lines.map((line) => {
                  const product = data.products.find((item) => item.id === line.productId);
                  return (
                    <div key={line.productId} className="flex items-center gap-3 px-4 py-3 text-sm">
                      <span className="flex-1">{product?.nombre} · {line.quantity}</span>
                      <span className="font-semibold">{money.format((product?.precioVenta ?? 0) * line.quantity)}</span>
                      <button type="button" aria-label={`Quitar ${product?.nombre ?? "producto"}`} onClick={() => setLines((current) => current.filter((item) => item.productId !== line.productId))} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"><Trash2 size={16} /></button>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="flex flex-wrap items-end justify-end gap-3 border-t border-slate-100 pt-4">
              <p className="mr-auto text-sm text-slate-600">Importe: <strong>{money.format(subtotal)}</strong></p>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Descuento
                <input type="number" min="0" max={subtotal} step="0.01" value={discount} onChange={(event) => setDiscount(event.target.value)} className="h-10 w-32 rounded-xl border border-slate-200 px-3 text-right text-sm" />
              </label>
              <p className="px-2 text-lg font-bold text-slate-900">Total: {money.format(total)}</p>
              <button disabled={saving || !branchId || Number(discount) > subtotal} className="h-10 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{saving ? "Guardando…" : "Guardar cotización"}</button>
            </div>
          </form>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center"><div className="flex flex-1 items-center gap-2"><FileText size={17} className="text-emerald-700" /><h2 className="font-semibold text-slate-900">Cotizaciones recientes</h2></div><input aria-label="Buscar cotizaciones" value={quoteSearch} onChange={(event) => setQuoteSearch(event.target.value)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm" placeholder="Nro., NIT/CI o cliente" /></div>
            {filteredQuotes.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">{data.quotes.length ? "No hay cotizaciones que coincidan con la búsqueda." : "Todavía no hay cotizaciones."}</p> : (
              <div className="divide-y divide-slate-100">
                {filteredQuotes.map((quote) => (
                  <article key={quote.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-800">{quote.nroCotizacion ?? `COT-${quote.id}`} · {quote.nombreCliente ?? "Consumidor final"}</p>
                      <p className="mt-1 text-xs text-slate-500">{quote.nitCi ? `${quote.nitCi} · ` : ""}{quote.sucursal.nombre} · {new Date(quote.createdAt).toLocaleString("es-BO")} · {quote.estado} · {quote.detalles.length} productos</p>
                    </div>
                    <span className="text-sm font-bold text-slate-900">{money.format(quote.total)}</span>
                    {quote.estado === "VIGENTE" && (
                      <button type="button" onClick={() => void convertQuoteToSale(quote)} className="h-9 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800">Pasar a venta</button>
                    )}
                    <button type="button" onClick={() => whatsappQuote(quote)} className="h-9 rounded-lg border border-emerald-200 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">WhatsApp</button>
                    <button type="button" onClick={() => { setQuotePrintFormat("letter"); setQuoteToPrint(quote); window.setTimeout(() => window.print(), 0); }} className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Hoja</button>
                    <button type="button" onClick={() => { setQuotePrintFormat("thermal"); setQuoteToPrint(quote); window.setTimeout(() => window.print(), 0); }} className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Térmica</button>
                  </article>
                ))}
              </div>
            )}
          </section>
          <style>{`
            .quote-print-sheet { display: none; }
            @media print {
              body * { visibility: hidden !important; }
              .quote-print-sheet, .quote-print-sheet * { visibility: visible !important; }
              .quote-print-sheet { display: block !important; position: absolute; inset: 0; width: 100%; padding: 28px; color: #111827; background: white; }
              .quote-print-sheet.thermal { width: 80mm; max-width: 80mm; padding: 5mm; font-family: monospace; font-size: 9px; }
              .quote-print-sheet.thermal table { font-size: 8px; }
              @page { size: auto; margin: 8mm; }
            }
          `}</style>
          {quoteToPrint && (
            <article className={`quote-print-sheet ${quotePrintFormat}`}>
              <h1 className="text-2xl font-bold">Cotización {quoteToPrint.nroCotizacion ?? `COT-${quoteToPrint.id}`}</h1>
              <p className="mt-2 text-sm">{new Date(quoteToPrint.createdAt).toLocaleString("es-BO")} · {quoteToPrint.sucursal.nombre}</p>
              <div className="mt-5 grid grid-cols-2 gap-2 text-sm">
                <p><strong>Cliente:</strong> {quoteToPrint.nombreCliente ?? "Consumidor final"}</p>
                <p><strong>NIT/CI/CEX:</strong> {quoteToPrint.nitCi ?? "—"}</p>
                <p><strong>Forma de pago:</strong> {quoteToPrint.formaPago ?? "—"}</p>
                <p><strong>Oferta válida:</strong> {quoteToPrint.ofertaValida ?? "—"}</p>
                <p><strong>Disposición de entrega:</strong> {quoteToPrint.disposicionEntrega ?? "—"}</p>
                <p><strong>Lugar de entrega:</strong> {quoteToPrint.lugarEntrega ?? "—"}</p>
              </div>
              <table className="mt-6 w-full border-collapse text-sm">
                <thead><tr className="border-b border-slate-400 text-left"><th className="py-2">Producto</th><th className="py-2 text-right">Cantidad</th><th className="py-2 text-right">Precio unitario</th><th className="py-2 text-right">Subtotal</th></tr></thead>
                <tbody>{quoteToPrint.detalles.map((detail, index) => <tr key={`${detail.idProducto}-${index}`} className="border-b border-slate-200"><td className="py-2">{detail.producto.nombre}</td><td className="py-2 text-right">{detail.cantidad}</td><td className="py-2 text-right">{money.format(detail.precioUnitario)}</td><td className="py-2 text-right">{money.format(detail.subtotal)}</td></tr>)}</tbody>
              </table>
              <div className="ml-auto mt-5 w-64 space-y-1 text-right text-sm">
                <p>Importe: {money.format(quoteToPrint.importe)}</p>
                <p>Descuento: {money.format(quoteToPrint.descuento)}</p>
                <p className="border-t border-slate-400 pt-2 text-lg font-bold">Total: {money.format(quoteToPrint.total)}</p>
              </div>
              {quoteToPrint.glosa && <p className="mt-6 whitespace-pre-wrap text-sm"><strong>Observaciones:</strong> {quoteToPrint.glosa}</p>}
              <p className="mt-8 border-t border-slate-200 pt-3 text-xs text-slate-500">Cotización sujeta a disponibilidad de stock. Precios en Bolivianos (Bs). No constituye factura.</p>
            </article>
          )}
        </>
      )}
    </div>
  );
}
