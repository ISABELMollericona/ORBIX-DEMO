"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Barcode, ChevronDown, Eye, Pencil, Plus, ShoppingCart, Trash2, UserRound } from "lucide-react";
import { ModuleToolbar } from "@/components/module-toolbar";
import { ProductDetailsDialog } from "@/components/product-details-dialog";
import { ProductEditDialogLauncher } from "@/components/product-edit-dialog-launcher";
import { useRowContextMenu } from "@/components/row-context-menu";

type Branch = { id: number; nombre: string };
type Customer = { id: number; nombre: string; nitCi: string | null; telefono: string | null };
type Product = {
  id: number;
  nombre: string;
  codigo: string | null;
  codigoBarras: string | null;
  granel: boolean;
  controlInventario: boolean;
  precioVenta: number;
  unidad: string;
  stockByBranch: Array<{ sucursalId: number | null; disponible: number }>;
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
  seller: string;
};
type QuoteLine = { productId: number; quantity: number };
type QuotePanelTab = "productos" | "cotizaciones" | "clientes";

const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });

export function QuoteWorkspace() {
  const router = useRouter();
  const [data, setData] = useState<QuoteData>({ branches: [], customers: [], products: [], quotes: [], seller: "" });
  const [branchId, setBranchId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [nitCi, setNitCi] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [productSearch, setProductSearch] = useState("");
  const [glosa, setGlosa] = useState("");
  const [discount, setDiscount] = useState("0.00");
  const [exchangeRate, setExchangeRate] = useState("6.96");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [offerValidity, setOfferValidity] = useState("");
  const [deliveryTerms, setDeliveryTerms] = useState("");
  const [deliveryLocation, setDeliveryLocation] = useState("");
  const [quoteToPrint, setQuoteToPrint] = useState<Quote | null>(null);
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [quotePrintFormat, setQuotePrintFormat] = useState<"letter" | "thermal">("letter");
  const [ticketWidthMm, setTicketWidthMm] = useState<58 | 80>(80);
  const [ticketHorizontalOffsetMm, setTicketHorizontalOffsetMm] = useState(0);
  const [documentNumber, setDocumentNumber] = useState("");
  const [showPanel, setShowPanel] = useState(true);
  const [panelTab, setPanelTab] = useState<QuotePanelTab>("productos");
  const [panelSearch, setPanelSearch] = useState("");
  const [showDetails, setShowDetails] = useState(false);
  const [formCollapsed, setFormCollapsed] = useState(false);
  const [lines, setLines] = useState<QuoteLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [detailsProduct, setDetailsProduct] = useState<Product | null>(null);
  const barcodeInputRef = useRef<HTMLInputElement>(null);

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
    const query = panelSearch.trim().toLocaleLowerCase();
    return !query || [
      quote.nroCotizacion,
      quote.nitCi,
      quote.nombreCliente,
    ].some((value) => value?.toLocaleLowerCase().includes(query));
  });
  const panelQuery = panelSearch.trim().toLocaleLowerCase("es");
  const panelProducts = data.products.filter((product) =>
    `${product.nombre} ${product.codigo ?? ""} ${product.codigoBarras ?? ""}`.toLocaleLowerCase("es").includes(panelQuery),
  );
  const panelCustomers = data.customers.filter((customer) =>
    `${customer.nombre} ${customer.nitCi ?? ""}`.toLocaleLowerCase("es").includes(panelQuery),
  );
  const productSuggestions = useMemo(() => {
    const query = productSearch.trim().toLocaleLowerCase("es");
    if (!query) return [];
    return data.products
      .filter((product) =>
        [product.nombre, product.codigo, product.codigoBarras]
          .some((value) => value?.toLocaleLowerCase("es").includes(query)),
      )
      .slice(0, 8);
  }, [data.products, productSearch]);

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

  useEffect(() => {
    function focusBarcodeSearch(event: KeyboardEvent) {
      if (event.key === "F9") {
        event.preventDefault();
        barcodeInputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", focusBarcodeSearch);
    return () => window.removeEventListener("keydown", focusBarcodeSearch);
  }, []);

  useEffect(() => {
    let active = true;
    void fetch("/api/configuraciones/impresoras?defaultWidth=1", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { widthMm?: 58 | 80; horizontalOffsetMm?: number; error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo cargar el ancho del ticket.");
        if (result.widthMm !== 58 && result.widthMm !== 80) throw new Error("El ancho de papel configurado no es válido.");
        const horizontalOffsetMm = result.horizontalOffsetMm ?? 0;
        if (
          !Number.isFinite(horizontalOffsetMm) ||
          horizontalOffsetMm < -4 ||
          horizontalOffsetMm > 4
        ) {
          throw new Error("La calibración horizontal configurada no es válida.");
        }
        if (active) {
          setTicketWidthMm(result.widthMm);
          setTicketHorizontalOffsetMm(horizontalOffsetMm);
        }
      })
      .catch((widthError: unknown) => {
        if (active) setError(widthError instanceof Error ? widthError.message : "No se pudo cargar el ancho del ticket.");
      });
    return () => { active = false; };
  }, []);

  function addLine(product?: Product) {
    const query = productSearch.trim().toLocaleLowerCase("es");
    const match = product ?? data.products.find((item) =>
      [item.codigoBarras, item.codigo].some((code) => code?.toLocaleLowerCase("es") === query),
    ) ?? (productSuggestions.length === 1 ? productSuggestions[0] : undefined);
    const amount = Number(quantity);
    if (!match) {
      setError(productSuggestions.length > 1
        ? "Elige un producto de los resultados."
        : "Escanea un código o busca un producto.");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0 || (!match.granel && !Number.isInteger(amount))) {
      setError(match.granel
        ? "Ingresa una cantidad válida."
        : "Este producto se cotiza en unidades enteras.");
      return;
    }
    setError("");
    setDocumentNumber("");
    setLines((current) => {
      const existing = current.find((line) => line.productId === match.id);
      return existing
        ? current.map((line) => line.productId === match.id ? { ...line, quantity: line.quantity + amount } : line)
        : [...current, { productId: match.id, quantity: amount }];
    });
    setProductSearch("");
    setQuantity("1");
    barcodeInputRef.current?.focus();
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

  const productContextMenu = useRowContextMenu<Product>((product) => [
    {
      label: "Agregar a la cotización",
      icon: <ShoppingCart size={14} />,
      onSelect: () => addLine(product),
    },
    {
      label: "Editar producto",
      icon: <Pencil size={14} />,
      onSelect: () => setEditingProductId(product.id),
    },
    {
      label: "Ver detalles",
      icon: <Eye size={14} />,
      onSelect: () => setDetailsProduct(product),
    },
  ]);

  async function createQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!lines.length) {
      setError("Agrega al menos un producto.");
      return;
    }
    const invalidLine = lines.find((line) => {
      const product = data.products.find((item) => item.id === line.productId);
      return !product || !Number.isFinite(line.quantity) || line.quantity <= 0 ||
        (!product.granel && !Number.isInteger(line.quantity));
    });
    if (invalidLine) {
      setError("Revisa las cantidades de los productos antes de guardar.");
      return;
    }
    setDocumentNumber("");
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
      setDocumentNumber(result.quote?.nroCotizacion ?? "");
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
    <div className="flex h-[calc(100vh-148px)] min-h-[620px] flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-300 bg-slate-50 px-3 py-2">
        <div>
          <h1 className="text-sm font-bold uppercase tracking-wide text-slate-800">Ventas — Cotización</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">Propuesta comercial; no es factura ni reserva inventario.</p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-[11px] font-semibold uppercase text-slate-600">
            Sucursal
            <select
              required
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
              className="h-8 min-w-36 rounded border border-slate-300 bg-white px-2 text-xs font-medium normal-case"
            >
              {data.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
            </select>
          </label>
          <ModuleToolbar
            links={[
              { label: "Productos", href: "/productos" },
              { label: "Compras", href: "/compras" },
              { label: "Pedidos", href: "/compras/pedidos" },
              { label: "Proveedores", href: "/proveedores" },
              { label: "Notas de crédito/débito", href: "/ventas/notas-credito-debito" },
              { label: "Inventario", href: "/inventario" },
            ]}
            actions={[{
              label: showDetails ? "Ocultar datos adicionales" : "Mostrar datos adicionales",
              onSelect: () => setShowDetails((shown) => !shown),
            }]}
            panelVisible={showPanel}
            onTogglePanel={() => setShowPanel((shown) => !shown)}
            collapsed={formCollapsed}
            onToggleCollapse={() => setFormCollapsed((collapsed) => !collapsed)}
            collapseLabel="formulario de cotización"
            exchangeRate={exchangeRate}
            onExchangeRateChange={setExchangeRate}
          />
        </div>
      </header>

      {error && <p role="alert" className="border-b border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
      {success && <p role="status" className="border-b border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">{success}</p>}

      {loading ? (
        <div className="flex flex-1 items-center justify-center text-sm text-slate-500">Cargando cotizaciones…</div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <form onSubmit={createQuote} className={`${formCollapsed ? "hidden" : "flex"} min-h-0 min-w-0 flex-1 flex-col bg-white`}>
            <div className="shrink-0 space-y-2 border-b border-slate-200 p-3">
              <div className="grid gap-x-3 gap-y-2 sm:grid-cols-2 xl:grid-cols-6">
                <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase text-slate-500">
                  NIT / CI / CEX
                  <input
                    maxLength={50}
                    value={nitCi}
                    onChange={(event) => { setCustomerId(""); setNitCi(event.target.value); setDocumentNumber(""); }}
                    className="h-8 rounded border border-slate-300 px-2 text-xs font-normal normal-case text-slate-800 outline-none focus:border-[var(--orbix-brand)]"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase text-slate-500 xl:col-span-2">
                  Nombre / razón social
                  <input
                    maxLength={200}
                    value={customerName}
                    onChange={(event) => { setCustomerId(""); setCustomerName(event.target.value); setDocumentNumber(""); }}
                    className="h-8 rounded border border-slate-300 px-2 text-xs font-normal normal-case text-slate-800 outline-none focus:border-[var(--orbix-brand)]"
                  />
                </label>
                <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-2">
                  <UserRound size={18} className="mb-1 shrink-0 text-[var(--orbix-brand)]" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold uppercase text-slate-500">Vendedor</p>
                    <p className="mt-1 truncate border-b border-slate-300 pb-1 text-xs text-slate-700">{data.seller || "—"}</p>
                  </div>
                  <div className="min-w-24">
                    <p className="text-[10px] font-semibold uppercase text-slate-500">Nro. doc.</p>
                    <p className="mt-1 truncate border-b border-slate-300 pb-1 text-xs text-slate-700">{documentNumber || "Se genera al guardar"}</p>
                  </div>
                </div>
              </div>

              <label className="block text-[10px] font-semibold uppercase text-slate-500">
                Glosa / observación
                <textarea
                  maxLength={500}
                  rows={2}
                  value={glosa}
                  onChange={(event) => setGlosa(event.target.value)}
                  className="mt-1 block w-full resize-y rounded border border-slate-300 px-2 py-1.5 text-xs font-normal normal-case text-slate-800 outline-none focus:border-[var(--orbix-brand)]"
                />
              </label>

              {showDetails && (
                <div className="grid gap-2 rounded border border-slate-200 bg-slate-50 p-2 sm:grid-cols-2 xl:grid-cols-5">
                  <label className="flex flex-col gap-1 text-[10px] font-semibold text-slate-600">
                    Cliente registrado (opcional)
                    <select
                      value={customerId}
                      onChange={(event) => {
                        const selectedId = event.target.value;
                        const selectedCustomer = data.customers.find((customer) => String(customer.id) === selectedId);
                        setCustomerId(selectedId);
                        if (selectedCustomer) {
                          setNitCi(selectedCustomer.nitCi ?? "");
                          setCustomerName(selectedCustomer.nombre);
                        }
                      }}
                      className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-normal"
                    >
                      <option value="">Cliente libre / consumidor final</option>
                      {data.customers.map((customer) => (
                        <option key={customer.id} value={customer.id}>{customer.nombre}{customer.nitCi ? ` · ${customer.nitCi}` : ""}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[10px] font-semibold text-slate-600">
                    Forma de pago
                    <select value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)} className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-normal">
                      <option value="">Seleccionar…</option>
                      <option>Contado</option><option>Crédito 15 días</option><option>Crédito 30 días</option><option>Crédito 60 días</option><option>Transferencia</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[10px] font-semibold text-slate-600">
                    Oferta válida
                    <input maxLength={100} value={offerValidity} onChange={(event) => setOfferValidity(event.target.value)} placeholder="Ej.: 7 días" className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-normal" />
                  </label>
                  <label className="flex flex-col gap-1 text-[10px] font-semibold text-slate-600">
                    Disposición de entrega
                    <input maxLength={200} value={deliveryTerms} onChange={(event) => setDeliveryTerms(event.target.value)} placeholder="Ej.: Inmediata" className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-normal" />
                  </label>
                  <label className="flex flex-col gap-1 text-[10px] font-semibold text-slate-600">
                    Lugar de entrega
                    <input maxLength={250} value={deliveryLocation} onChange={(event) => setDeliveryLocation(event.target.value)} className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-normal" />
                  </label>
                </div>
              )}

              <div className="flex flex-wrap items-end gap-2">
                <label className="relative min-w-[220px] flex-1 text-[10px] font-semibold text-slate-600">
                  Código de barras / buscar producto (F9)
                  <input
                    ref={barcodeInputRef}
                    value={productSearch}
                    onChange={(event) => setProductSearch(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        addLine();
                      }
                    }}
                    placeholder="Escanea el código o escribe nombre / código"
                    autoComplete="off"
                    className="mt-1 h-8 w-full rounded border border-slate-300 px-2 pr-8 text-xs font-normal text-slate-800 outline-none focus:border-[var(--orbix-brand)]"
                  />
                  <Barcode size={14} className="absolute bottom-2 right-2 text-[var(--orbix-brand)]" />
                  {productSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-auto rounded border border-slate-200 bg-white shadow-lg">
                      {productSuggestions.map((product) => (
                        <button
                          key={product.id}
                          type="button"
                          onClick={() => addLine(product)}
                          onContextMenu={(event) => productContextMenu.openContextMenu(event, product)}
                          className="flex w-full items-center gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs hover:bg-[var(--orbix-brand-soft)]"
                        >
                          <span className="min-w-0 flex-1 truncate text-slate-800">
                            <span className="mr-2 text-slate-500">{product.codigoBarras || product.codigo || "—"}</span>
                            {product.nombre}
                          </span>
                          <span className="shrink-0 font-semibold text-slate-700">{money.format(product.precioVenta)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </label>
                <label className="w-24 text-[10px] font-semibold text-slate-600">
                  Cantidad
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={quantity}
                    onChange={(event) => setQuantity(event.target.value)}
                    className="mt-1 h-8 w-full rounded border border-slate-300 px-2 text-xs font-normal"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => addLine()}
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded border border-[var(--orbix-brand)] bg-[var(--orbix-brand)] px-3 text-xs font-semibold text-white hover:bg-[var(--orbix-brand-dark)]"
                >
                  <Plus size={14} /> Agregar
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full min-w-[900px] border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-[var(--orbix-brand)] text-white">
                  <tr>
                    {["Código", "Nombre comercial", "Cantidad", "Unidad", "P. unit.", "Sub total", "Existencia", ""].map((heading) => (
                      <th key={heading || "acciones"} className="border-r border-white/30 px-2 py-2 text-left font-semibold uppercase tracking-wide last:border-r-0">{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {lines.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="h-20 px-3 text-center text-slate-400">
                        Escanea un código de barras o busca un producto para añadirlo a la cotización.
                      </td>
                    </tr>
                  ) : lines.map((line) => {
                    const product = data.products.find((item) => item.id === line.productId);
                    if (!product) return null;
                    const available = product.stockByBranch.find((stock) => stock.sucursalId === Number(branchId))?.disponible ?? 0;
                    const lineTotal = Math.round(product.precioVenta * 100 * line.quantity) / 100;
                    return (
                      <tr key={line.productId} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap border-r border-slate-100 px-2 py-2">{product.codigoBarras || product.codigo || "—"}</td>
                        <td className="border-r border-slate-100 px-2 py-2 font-medium text-slate-800">{product.nombre}</td>
                        <td className="border-r border-slate-100 px-2 py-1">
                          <input
                            type="number"
                            min="0.01"
                            step={product.granel ? "0.01" : "1"}
                            value={line.quantity || ""}
                            required
                            onChange={(event) => {
                              const nextQuantity = Number(event.target.value);
                              setLines((current) => current.map((item) => item.productId === line.productId ? { ...item, quantity: nextQuantity } : item));
                              setDocumentNumber("");
                            }}
                            className="h-7 w-20 rounded border border-slate-200 px-2 text-right text-xs"
                          />
                        </td>
                        <td className="border-r border-slate-100 px-2 py-2">{product.unidad}</td>
                        <td className="whitespace-nowrap border-r border-slate-100 px-2 py-2 text-right tabular-nums">{money.format(product.precioVenta)}</td>
                        <td className="whitespace-nowrap border-r border-slate-100 px-2 py-2 text-right font-semibold tabular-nums">{money.format(lineTotal)}</td>
                        <td className="border-r border-slate-100 px-2 py-2 text-right tabular-nums">{product.controlInventario ? available.toLocaleString("es-BO", { maximumFractionDigits: 2 }) : "—"}</td>
                        <td className="px-2 py-1 text-center">
                          <button
                            type="button"
                            aria-label={`Quitar ${product.nombre}`}
                            onClick={() => { setLines((current) => current.filter((item) => item.productId !== line.productId)); setDocumentNumber(""); }}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-slate-200 bg-slate-50 px-3 py-2.5">
              <p className="mr-auto text-xs text-slate-600">Importe: <strong className="text-slate-800">{money.format(subtotal)}</strong></p>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                Descuento
                <input
                  type="number"
                  min="0"
                  max={subtotal}
                  step="0.01"
                  value={discount}
                  onChange={(event) => setDiscount(event.target.value)}
                  className="h-8 w-24 rounded border border-slate-300 bg-white px-2 text-right text-xs"
                />
              </label>
              <p className="text-sm font-bold text-slate-900">Total: {money.format(total)}</p>
              <button
                disabled={saving || !branchId || !lines.length || Number(discount) > subtotal}
                className="h-8 rounded bg-rose-700 px-4 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
              >
                {saving ? "Guardando…" : "Guardar cotización"}
              </button>
            </div>
          </form>

          {showPanel && (
            <aside className="flex max-h-[55vh] min-h-0 min-w-0 flex-col border-t border-slate-300 bg-white lg:max-h-none lg:w-[58%] lg:shrink-0 lg:border-l lg:border-t-0">
              <div role="tablist" aria-label="Panel de cotizaciones" className="flex shrink-0 overflow-x-auto border-b border-slate-200 bg-slate-50">
                {([
                  ["productos", "Productos"],
                  ["cotizaciones", "Cotizaciones"],
                  ["clientes", "Clientes"],
                ] as const).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={panelTab === tab}
                    onClick={() => { setPanelTab(tab); setPanelSearch(""); }}
                    className={`flex-1 whitespace-nowrap border-b-2 px-3 py-3 text-xs font-semibold ${panelTab === tab ? "border-[var(--orbix-brand)] bg-white text-[var(--orbix-brand)]" : "border-transparent text-slate-500 hover:bg-white hover:text-slate-800"}`}
                  >
                    {label}
                  </button>
                ))}
                <button type="button" aria-label="Ocultar panel" onClick={() => setShowPanel(false)} className="shrink-0 px-3 text-slate-500 hover:bg-slate-100">
                  <ChevronDown size={15} className="lg:-rotate-90" />
                </button>
              </div>
              <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 p-3">
                <input
                  aria-label={`Buscar ${panelTab}`}
                  value={panelSearch}
                  onChange={(event) => setPanelSearch(event.target.value)}
                  className="h-9 min-w-0 flex-1 rounded border border-slate-300 bg-white px-3 text-xs"
                  placeholder={panelTab === "productos" ? "Buscar producto, código..." : panelTab === "cotizaciones" ? "Buscar por NIT o cliente..." : "Buscar cliente o NIT..."}
                />
              </div>
              <div className="min-h-0 flex-1 overflow-auto">
                {panelTab === "productos" && (
                  <table className="w-full min-w-[560px] text-left text-xs">
                    <thead className="sticky top-0 bg-[var(--orbix-brand)] text-white">
                      <tr><th className="px-3 py-2.5">Nombre comercial</th><th className="px-3 py-2.5">Código</th><th className="px-3 py-2.5 text-right">Precio venta</th><th className="px-3 py-2.5 text-right">Existencia</th><th className="px-3 py-2.5 text-center">Añadir</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {panelProducts.map((product) => {
                        const available = product.stockByBranch.find((stock) => stock.sucursalId === Number(branchId))?.disponible ?? 0;
                        return (
                          <tr key={product.id} className="odd:bg-white even:bg-slate-50/70">
                            <td className="px-3 py-2 font-medium text-slate-800">{product.nombre}</td>
                            <td className="px-3 py-2 text-slate-500">{product.codigoBarras || product.codigo || "—"}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{money.format(product.precioVenta)}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{product.controlInventario ? available.toLocaleString("es-BO", { maximumFractionDigits: 2 }) : "—"}</td>
                            <td className="px-3 py-1.5 text-center"><button type="button" onClick={() => addLine(product)} className="rounded px-2 py-1 font-semibold text-[var(--orbix-brand)] hover:bg-[var(--orbix-brand-soft)]">Añadir</button></td>
                          </tr>
                        );
                      })}
                      {panelProducts.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No se encontraron productos.</td></tr>}
                    </tbody>
                  </table>
                )}
                {panelTab === "cotizaciones" && (
                  <table className="w-full min-w-[680px] text-left text-xs">
                    <thead className="sticky top-0 bg-[var(--orbix-brand)] text-white">
                      <tr><th className="px-3 py-2.5">N.º cotización</th><th className="px-3 py-2.5">Cliente</th><th className="px-3 py-2.5">Fecha</th><th className="px-3 py-2.5">Estado</th><th className="px-3 py-2.5 text-right">Total</th><th className="px-3 py-2.5">Acciones</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredQuotes.map((quote) => (
                        <tr key={quote.id} className="odd:bg-white even:bg-slate-50/70">
                          <td className="px-3 py-2 font-medium">{quote.nroCotizacion ?? `COT-${quote.id}`}</td>
                          <td className="px-3 py-2">{quote.nombreCliente ?? "Consumidor final"}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{new Date(quote.createdAt).toLocaleDateString("es-BO")}</td>
                          <td className="px-3 py-2">{quote.estado}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{money.format(quote.total)}</td>
                          <td className="px-3 py-1.5"><div className="flex gap-1">
                            {quote.estado === "VIGENTE" && <button type="button" onClick={() => void convertQuoteToSale(quote)} className="rounded bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white">Venta</button>}
                            <button type="button" onClick={() => whatsappQuote(quote)} className="rounded border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-700">WhatsApp</button>
                            <button type="button" onClick={() => { setQuotePrintFormat("letter"); setQuoteToPrint(quote); window.setTimeout(() => window.print(), 0); }} className="rounded border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-700">Imprimir</button>
                          </div></td>
                        </tr>
                      ))}
                      {filteredQuotes.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">{data.quotes.length ? "No hay cotizaciones que coincidan." : "Todavía no hay cotizaciones."}</td></tr>}
                    </tbody>
                  </table>
                )}
                {panelTab === "clientes" && (
                  <table className="w-full min-w-[420px] text-left text-xs">
                    <thead className="sticky top-0 bg-[var(--orbix-brand)] text-white">
                      <tr><th className="px-3 py-2.5">Cliente</th><th className="px-3 py-2.5">NIT / CI</th><th className="px-3 py-2.5">Teléfono</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {panelCustomers.map((customer) => (
                        <tr key={customer.id} onClick={() => { setCustomerId(String(customer.id)); setNitCi(customer.nitCi ?? ""); setCustomerName(customer.nombre); }} className="cursor-pointer odd:bg-white even:bg-slate-50/70 hover:bg-[var(--orbix-brand-soft)]">
                          <td className="px-3 py-2 font-medium">{customer.nombre}</td><td className="px-3 py-2">{customer.nitCi || "—"}</td><td className="px-3 py-2">{customer.telefono || "—"}</td>
                        </tr>
                      ))}
                      {panelCustomers.length === 0 && <tr><td colSpan={3} className="px-4 py-8 text-center text-slate-500">No se encontraron clientes.</td></tr>}
                    </tbody>
                  </table>
                )}
              </div>
            </aside>
          )}
        </div>
      )}

      <style>{`
        .quote-print-sheet { display: none; }
        @media print {
          body * { visibility: hidden !important; }
          .quote-print-sheet, .quote-print-sheet * { visibility: visible !important; }
          .quote-print-sheet { display: block !important; position: absolute; inset: 0; width: 100%; padding: 28px; color: #111827; background: white; }
          .quote-print-sheet.thermal { width: ${ticketWidthMm}mm; max-width: ${ticketWidthMm}mm; padding: 3mm; font-family: monospace; font-size: 8px; transform: translateX(${ticketHorizontalOffsetMm}mm); }
          .quote-print-sheet.thermal h1 { font-size: 14px; }
          .quote-print-sheet.thermal .grid-cols-2 { grid-template-columns: 1fr; }
          .quote-print-sheet.thermal table { table-layout: fixed; font-size: 7px; }
          .quote-print-sheet.thermal th, .quote-print-sheet.thermal td { padding: 1mm 0.5mm; overflow-wrap: anywhere; }
          .quote-print-sheet.thermal .w-64 { width: 100%; }
          @page { size: ${quotePrintFormat === "thermal" ? `${ticketWidthMm}mm auto` : "auto"}; margin: ${quotePrintFormat === "thermal" ? "0" : "8mm"}; }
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
      {productContextMenu.contextMenu}
      {editingProductId !== null && (
        <ProductEditDialogLauncher
          productId={editingProductId}
          onClose={() => {
            setEditingProductId(null);
            void load().catch((loadError: unknown) => {
              setError(loadError instanceof Error ? loadError.message : "No se pudieron actualizar las cotizaciones.");
            });
          }}
        />
      )}
      {detailsProduct && (
        <ProductDetailsDialog
          name={detailsProduct.nombre}
          description="Datos del producto disponible para cotizar."
          onClose={() => setDetailsProduct(null)}
          fields={[
            { label: "Código", value: detailsProduct.codigo ?? "—" },
            { label: "Código de barras", value: detailsProduct.codigoBarras ?? "—" },
            { label: "Presentación", value: detailsProduct.unidad },
            { label: "Precio de venta", value: money.format(detailsProduct.precioVenta) },
            {
              label: "Stock asignado",
              value: detailsProduct.stockByBranch
                .map((stock) => `${data.branches.find((branch) => branch.id === stock.sucursalId)?.nombre ?? "Sucursal"}: ${stock.disponible}`)
                .join(" · ") || "Sin existencias registradas",
            },
          ]}
        />
      )}
    </div>
  );
}
