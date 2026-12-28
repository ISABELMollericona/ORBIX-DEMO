"use client";

import { desktopApi, shareWhatsappDocument, savedTicketPrinter } from "@/lib/desktop";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Barcode, Eye, Minus, Pencil, Plus, ShoppingCart, Trash2, UserRound } from "lucide-react";
import { ModalDialog } from "@/components/modal-dialog";
import { ProductDetailsDialog } from "@/components/product-details-dialog";
import { ProductEditDialogLauncher } from "@/components/product-edit-dialog-launcher";
import { useRowContextMenu } from "@/components/row-context-menu";
import { PrintPreview } from "@/components/print-preview";
import { empresaActual, fetchEmpresaImpresion } from "@/lib/impresion/empresa-cliente";
import { quotePrintHtml, quoteTicketHtml } from "./quote-print";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { BotonesExportar } from "@/components/exportar";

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
  marca: string | null;
  vencimiento: string | null;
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
const draftKey = "orbix_cotizacion_borrador";
const paymentOptions = ["Contado", "Crédito 15 días", "Crédito 30 días", "Crédito 60 días", "Transferencia"];
// Los mismos límites que guarda el servidor, para que nada se corte sin avisar.
const termLimits = { paymentTerms: 100, offerValidity: 100, deliveryTerms: 200, deliveryLocation: 250 };

export function QuoteWorkspace() {
  const router = useRouter();
  const touchLayout = useTouchLayout();
  const isMobile = touchLayout === "mobile";
  const isTouch = touchLayout !== "desktop";
  const [data, setData] = useState<QuoteData>({ branches: [], customers: [], products: [], quotes: [], seller: "" });
  const [branchId, setBranchId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [nitCi, setNitCi] = useState("");
  const [customerName, setCustomerName] = useState("");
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
  const [quoteView, setQuoteView] = useState<{ quote: Quote; format: "letter" | "thermal"; emp: ReturnType<typeof empresaActual> } | null>(null);
  const [quotePrintFormat, setQuotePrintFormat] = useState<"letter" | "thermal">("letter");
  const [ticketWidthMm, setTicketWidthMm] = useState<58 | 80>(80);
  const [ticketHorizontalOffsetMm, setTicketHorizontalOffsetMm] = useState(0);
  const [documentNumber, setDocumentNumber] = useState("");
  const [showPanel, setShowPanel] = useState(false);
  const [panelColumn, setPanelColumn] = useState<"nombre" | "codigo" | "marca">("nombre");
  const [panelRefine, setPanelRefine] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [paramsOpen, setParamsOpen] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [param, setParam] = useState<"paymentTerms" | "offerValidity" | "deliveryTerms" | "deliveryLocation" | null>(null);
  const [paramValue, setParamValue] = useState("");
  const [preview, setPreview] = useState<Quote | null>(null);
  const [whatsapp, setWhatsapp] = useState<{ number: string; message: string; quote: Quote } | null>(null);
  const [percentDiscount, setPercentDiscount] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const [panelTab, setPanelTab] = useState<QuotePanelTab>("productos");
  const [panelSearch, setPanelSearch] = useState("");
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
  const discountAmount = percentDiscount
    ? Math.round(subtotal * Math.min(Number(discount) || 0, 100)) / 100
    : Number(discount) || 0;
  const total = Math.max(0, subtotal - discountAmount);
  const quantityTotal = lines.reduce((sum, line) => sum + (line.quantity || 0), 0);
  const filteredQuotes = data.quotes.filter((quote) => {
    const query = panelSearch.trim().toLocaleLowerCase();
    return !query || [
      quote.nroCotizacion,
      quote.nitCi,
      quote.nombreCliente,
    ].some((value) => value?.toLocaleLowerCase().includes(query));
  });
  const panelQuery = panelSearch.trim().toLocaleLowerCase("es");
  const refineQuery = panelRefine.trim().toLocaleLowerCase("es");
  const panelProducts = data.products.filter((product) => {
    // En celular no hay selector de columna: se busca por nombre, código y marca a la vez.
    const column = isMobile
      ? `${product.nombre} ${product.codigo ?? ""} ${product.codigoBarras ?? ""} ${product.marca ?? ""}`
      : panelColumn === "codigo"
        ? `${product.codigo ?? ""} ${product.codigoBarras ?? ""}`
        : panelColumn === "marca" ? product.marca ?? "" : product.nombre;
    return column.toLocaleLowerCase("es").includes(panelQuery) &&
      `${product.nombre} ${product.codigo ?? ""} ${product.marca ?? ""}`.toLocaleLowerCase("es").includes(refineQuery);
  });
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

  // Borrador: la cotización en curso se conserva, como en CHAVIX.
  useEffect(() => {
    const restore = window.setTimeout(() => {
      try {
        const draft = JSON.parse(window.localStorage.getItem(draftKey) ?? "null") as null | Record<string, unknown>;
        if (draft) {
          setCustomerId(String(draft.customerId ?? ""));
          setExchangeRate(String(draft.exchangeRate ?? "6.96"));
          setNitCi(String(draft.nitCi ?? ""));
          setCustomerName(String(draft.customerName ?? ""));
          setGlosa(String(draft.glosa ?? ""));
          setDiscount(String(draft.discount ?? "0.00"));
          setPercentDiscount(Boolean(draft.percentDiscount));
          setPaymentTerms(String(draft.paymentTerms ?? ""));
          setOfferValidity(String(draft.offerValidity ?? ""));
          setDeliveryTerms(String(draft.deliveryTerms ?? ""));
          setDeliveryLocation(String(draft.deliveryLocation ?? ""));
          setLines((draft.lines as QuoteLine[] | undefined) ?? []);
        }
      } catch {
        window.localStorage.removeItem(draftKey);
      }
      setDraftReady(true);
    }, 0);
    return () => window.clearTimeout(restore);
  }, []);

  const hasDraft = Boolean(lines.length || nitCi || customerName || glosa);
  useEffect(() => {
    if (!draftReady) return;
    if (!hasDraft) {
      window.localStorage.removeItem(draftKey);
      return;
    }
    window.localStorage.setItem(draftKey, JSON.stringify({
      customerId, exchangeRate, nitCi, customerName, glosa, discount, percentDiscount, paymentTerms, offerValidity, deliveryTerms, deliveryLocation, lines,
    }));
  }, [draftReady, hasDraft, customerId, exchangeRate, nitCi, customerName, glosa, discount, percentDiscount, paymentTerms, offerValidity, deliveryTerms, deliveryLocation, lines]);

  function newQuote() {
    setCustomerId("");
    setNitCi("");
    setCustomerName("");
    setGlosa("");
    setDiscount("0.00");
    setPercentDiscount(false);
    setPaymentTerms("");
    setOfferValidity("");
    setDeliveryTerms("");
    setDeliveryLocation("");
    setLines([]);
    setDocumentNumber("");
    setError("");
    setSuccess("");
  }

  // Como CHAVIX, el NIT se busca en toda la base y no solo en los clientes ya cargados.
  async function findCustomerByDocument() {
    const documentValue = nitCi.trim().toLowerCase();
    if (!documentValue) return;
    const matches = (item: { nitCi: string | null }) => item.nitCi?.toLowerCase() === documentValue;
    let customer: { id: number; nombre: string; nitCi: string | null } | undefined = data.customers.find(matches);
    if (!customer) {
      const response = await fetch(`/api/clientes?q=${encodeURIComponent(documentValue)}&column=nitCi`, { cache: "no-store" }).catch(() => null);
      if (!response?.ok) return;
      customer = ((await response.json()) as { customers: { id: number; nombre: string; nitCi: string | null }[] }).customers.find(matches);
    }
    if (!customer) return;
    setCustomerId(String(customer.id));
    setCustomerName(customer.nombre);
  }

  // Cotización aún sin guardar, para la vista preliminar y el PDF.
  function currentQuote(): Quote | null {
    if (!lines.length) {
      setError("Agrega al menos un producto.");
      return null;
    }
    return {
      id: 0,
      nroCotizacion: "(sin guardar)",
      idCliente: customerId ? Number(customerId) : null,
      nitCi: nitCi || null,
      nombreCliente: customerName || null,
      glosa: glosa || null,
      importe: subtotal,
      descuento: discountAmount,
      estado: "BORRADOR",
      tipoCambio: Number(exchangeRate),
      formaPago: paymentTerms || null,
      ofertaValida: offerValidity || null,
      disposicionEntrega: deliveryTerms || null,
      lugarEntrega: deliveryLocation || null,
      total,
      createdAt: new Date().toISOString(),
      sucursalId: Number(branchId),
      sucursal: { nombre: data.branches.find((branch) => String(branch.id) === branchId)?.nombre ?? "" },
      detalles: lines.flatMap((line) => {
        const product = data.products.find((item) => item.id === line.productId);
        return product ? [{
          idProducto: product.id,
          cantidad: line.quantity,
          precioUnitario: product.precioVenta,
          subtotal: Math.round(product.precioVenta * 100 * line.quantity) / 100,
          producto: { nombre: product.nombre },
        }] : [];
      }),
    };
  }

  function printQuote(quote: Quote, format: "letter" | "thermal") {
    void fetchEmpresaImpresion().then((emp) => setQuoteView({ quote, format, emp: emp ?? empresaActual() }));
  }

  function quoteViewHtml({ quote, format, emp }: NonNullable<typeof quoteView>) {
    if (format === "letter") return quotePrintHtml(quote, emp);
    const local = savedTicketPrinter();
    // Con impresora propia del equipo, printDocument aplica su calibración; si no, la general.
    return quoteTicketHtml(quote, emp, { widthMm: local?.widthMm ?? ticketWidthMm, offsetMm: local ? 0 : ticketHorizontalOffsetMm });
  }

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
    // La impresora de este equipo manda; si no tiene, se usa el ancho general.
    const local = savedTicketPrinter();
    if (local) {
      void Promise.resolve().then(() => {
        if (!active) return;
        setTicketWidthMm(local.widthMm);
        setTicketHorizontalOffsetMm(local.offsetMm);
      });
      return () => { active = false; };
    }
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
    const amount = 1;
    if (!match) {
      setError(productSuggestions.length > 1
        ? "Elige un producto de los resultados."
        : "Escanea un código o busca un producto.");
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
    // En táctil, agregar desde el panel no abre el teclado ni mueve el scroll.
    if (!isTouch || !product) barcodeInputRef.current?.focus();
  }

  function whatsappQuote(quote: Quote) {
    const customer = data.customers.find((item) => item.id === quote.idCliente);
    setPreview(null);
    setWhatsapp({
      quote,
      number: customer?.telefono?.replace(/\D/g, "") ?? "",
      message: [
        `Cotización ${quote.nroCotizacion ?? `COT-${quote.id}`}`,
        `Cliente: ${quote.nombreCliente ?? "Consumidor final"}`,
        `Total: ${money.format(quote.total)}`,
        quote.ofertaValida ? `Oferta válida: ${quote.ofertaValida}` : "",
        quote.glosa ? `Observación: ${quote.glosa}` : "",
      ].filter(Boolean).join("\n"),
    });
  }

  function openWhatsapp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!whatsapp) return;
    const digits = whatsapp.number.replace(/\D/g, "");
    const phone = digits.length === 8 ? `591${digits}` : digits;
    const quote = whatsapp.quote;
    if (desktopApi()) {
      // En el escritorio se adjunta el PDF: primero se pinta la hoja carta de la cotización.
      setQuotePrintFormat("letter");
      setQuoteToPrint(quote);
      setWhatsapp(null);
      window.setTimeout(() => void shareWhatsappDocument({
        nombre: `Cotizacion ${quote.nroCotizacion ?? quote.id}`,
        telefono: phone,
        mensaje: whatsapp.message,
      }), 300);
      return;
    }
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(whatsapp.message)}`, "_blank", "noopener,noreferrer");
    setWhatsapp(null);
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
          discount: discountAmount,
          exchangeRate: Number(exchangeRate),
          paymentTerms,
          offerValidity,
          deliveryTerms,
          deliveryLocation,
          items: lines,
        }),
      });
      const result = (await response.json()) as { quote?: { id: number; nroCotizacion: string }; error?: string; message?: string; offline?: boolean };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar la cotización.");
      newQuote();
      if (result.offline) {
        setSuccess(result.message ?? "");
        return;
      }
      setSuccess(`Cotización ${result.quote?.nroCotizacion ?? ""} guardada.`);
      const refreshed = await load();
      const savedQuote = refreshed.quotes.find((quote) => quote.id === result.quote?.id);
      if (savedQuote) setPreview(savedQuote);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar la cotización.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`gd-quote flex h-[calc(100vh-148px)] min-h-[620px] flex-col overflow-hidden bg-white${isTouch ? " rounded-lg border border-slate-300 shadow-sm" : ""}`}>
      <header className={`flex flex-wrap items-center gap-3 border-b border-slate-300 px-3 py-2 ${isTouch ? "justify-between bg-slate-50" : "justify-end bg-white"}`}>
        {isTouch && <h1 className="text-sm font-bold uppercase tracking-wide text-slate-800">Ventas — Cotización</h1>}
        <div className="flex items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600">
            {showPanel ? "Ocultar panel" : "Mostrar panel"}
            <input type="checkbox" role="switch" checked={showPanel} onChange={() => setShowPanel((shown) => !shown)} className="size-4 accent-[var(--orbix-brand)]" />
          </label>
          <div className="relative">
            <button type="button" title="Opciones" aria-expanded={menuOpen} onClick={() => { setMenuOpen((open) => !open); setParamsOpen(false); }} className="h-8 rounded border border-slate-300 bg-white px-3 text-base leading-none">⋯</button>
            {menuOpen && (
              <div className="absolute right-0 top-full z-40 mt-1 w-60 rounded-md border border-slate-200 bg-white py-1 text-xs shadow-lg">
                <button type="button" onClick={() => { setMenuOpen(false); const quote = currentQuote(); if (quote) setPreview(quote); }} className="block w-full px-3 py-2 text-left hover:bg-slate-100">Vista preliminar</button>
                <button type="button" onClick={() => { setMenuOpen(false); const quote = currentQuote(); if (quote) printQuote(quote, "letter"); }} className="block w-full px-3 py-2 text-left hover:bg-slate-100">Exportar PDF</button>
                <button type="button" onClick={() => { setMenuOpen(false); setTermsOpen(true); }} className="block w-full px-3 py-2 text-left hover:bg-slate-100">Forma de Pago y Condiciones</button>
                <button type="button" aria-expanded={paramsOpen} onClick={() => setParamsOpen((open) => !open)} className="flex w-full justify-between px-3 py-2 text-left hover:bg-slate-100">
                  <span>Parámetros</span><span>▸</span>
                </button>
                {paramsOpen && ([
                  ["paymentTerms", "Forma de Pago", paymentTerms],
                  ["offerValidity", "Oferta Válida", offerValidity],
                  ["deliveryTerms", "Disposición de Entrega", deliveryTerms],
                  ["deliveryLocation", "Lugar de Entrega", deliveryLocation],
                ] as const).map(([key, label, value]) => (
                  <button key={key} type="button" onClick={() => { setMenuOpen(false); setParam(key); setParamValue(value); }} className="block w-full py-2 pl-7 pr-3 text-left hover:bg-slate-100">{label}</button>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>

      {error && <p role="alert" className="border-b border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
      {success && <p role="status" className="border-b border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">{success}</p>}

      {loading ? (
        <div className="flex flex-1 items-center justify-center text-sm text-slate-500">Cargando cotizaciones…</div>
      ) : (
        <div className="gd-body flex min-h-0 flex-1 flex-col lg:flex-row">
          {isMobile && (
            <div role="tablist" aria-label="Secciones de cotización" className="gd-tabs">
              {([
                ["cotizacion", "Cotización"],
                ["productos", "Productos"],
                ["cotizaciones", "Historial"],
                ["clientes", "Clientes"],
              ] as const).map(([tab, label]) => {
                const active = (showPanel ? panelTab : "cotizacion") === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className="gd-tab"
                    onClick={() => {
                      if (tab === "cotizacion") { setShowPanel(false); return; }
                      setShowPanel(true);
                      setPanelTab(tab);
                      setPanelSearch("");
                    }}
                  >
                    {label}
                    {tab === "cotizacion" && lines.length > 0 && <span className="gd-tab-badge">{lines.length}</span>}
                  </button>
                );
              })}
            </div>
          )}
          <form onSubmit={createQuote} className="gd-form flex min-h-0 min-w-0 flex-1 flex-col bg-white">
            <div className="shrink-0 space-y-2 border-b border-slate-200 p-3">
              <div className="flex flex-wrap items-end gap-3">
                <UserRound size={28} className="shrink-0 text-[var(--orbix-brand)]" />
                <label className="flex w-36 flex-col gap-1 text-[10px] font-semibold uppercase text-slate-500">
                  NIT/CI/CEX:
                  <input maxLength={50} value={nitCi} onBlur={findCustomerByDocument} onChange={(event) => { setCustomerId(""); setNitCi(event.target.value); setDocumentNumber(""); }} className="h-8 rounded border border-slate-300 px-2 text-xs font-normal normal-case text-slate-800 outline-none focus:border-[var(--orbix-brand)]" />
                </label>
                <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-[10px] font-semibold uppercase text-slate-500">
                  Nombre/Razón Social:
                  <input maxLength={200} value={customerName} onChange={(event) => { setCustomerId(""); setCustomerName(event.target.value); setDocumentNumber(""); }} className="h-8 rounded border border-slate-300 px-2 text-xs font-normal normal-case text-slate-800 outline-none focus:border-[var(--orbix-brand)]" />
                </label>
                <label className="flex w-20 flex-col gap-1 text-[10px] font-semibold uppercase text-slate-500">
                  T.C. *:
                  <input type="number" step="0.01" value={exchangeRate} onChange={(event) => setExchangeRate(event.target.value)} className="h-8 rounded border border-slate-300 px-2 text-xs font-normal normal-case text-slate-800 outline-none focus:border-[var(--orbix-brand)]" />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
                <p><span className="mr-1 text-[10px] font-semibold uppercase text-slate-500">Vendedor</span>{data.seller || "—"}</p>
                <p><span className="mr-1 text-[10px] font-semibold uppercase text-slate-500">Nro. Doc.:</span>{documentNumber || "—"}</p>
              </div>
              <label className="block text-[10px] font-semibold uppercase text-slate-500">
                Glosa / Observación:
                <textarea maxLength={500} rows={2} value={glosa} onChange={(event) => setGlosa(event.target.value)} className="mt-1 block w-full resize-y rounded border border-slate-300 px-2 py-1.5 text-xs font-normal normal-case text-slate-800 outline-none focus:border-[var(--orbix-brand)]" />
              </label>
              <div className="relative max-w-md">
                <input
                  ref={barcodeInputRef}
                  value={productSearch}
                  onChange={(event) => setProductSearch(event.target.value)}
                  onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addLine(); } }}
                  placeholder="Código de barras... (F9)"
                  aria-label="Código de barras"
                  autoComplete="off"
                  className="h-8 w-full rounded border border-slate-300 px-2 pr-8 text-xs text-slate-800 outline-none focus:border-[var(--orbix-brand)]"
                />
                <Barcode size={14} className="pointer-events-none absolute right-2 top-2 text-[var(--orbix-brand)]" />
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
                        <span className="min-w-0 flex-1 truncate text-slate-800"><span className="mr-2 text-slate-500">{product.codigoBarras || product.codigo || "—"}</span>{product.nombre}</span>
                        <span className="shrink-0 font-semibold text-slate-700">{money.format(product.precioVenta)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="gd-lines-wrap min-h-0 flex-1 overflow-auto">
              <table className="gd-table w-full min-w-[900px] border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-[var(--orbix-brand)] text-white">
                  <tr>
                    {["Código", "Nombre comercial", "Cantidad *", "Unidad", "P. unit.", "Sub total", "Existencia", ""].map((heading) => (
                      <th key={heading || "acciones"} className="border-r border-white/30 px-2 py-2 text-left font-semibold uppercase tracking-wide last:border-r-0">{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {lines.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="h-20 px-3 text-center text-slate-400">
                        Escanea un código de barras o haz doble clic en un producto del panel.
                      </td>
                    </tr>
                  ) : lines.map((line) => {
                    const product = data.products.find((item) => item.id === line.productId);
                    if (!product) return null;
                    const available = product.stockByBranch.find((stock) => stock.sucursalId === Number(branchId))?.disponible ?? 0;
                    const lineTotal = Math.round(product.precioVenta * 100 * line.quantity) / 100;
                    return (
                      <tr key={line.productId} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap border-r border-slate-100 px-2 py-2">{product.codigo || product.codigoBarras || "—"}</td>
                        <td className="border-r border-slate-100 px-2 py-2 font-medium text-slate-800">{product.nombre}</td>
                        <td className="border-r border-slate-100 px-2 py-1">
                          <input
                            type="number"
                            min={product.granel ? "0.01" : "1"}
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
              {isMobile && (
                <ul className="gd-cards gd-line-cards">
                  {lines.length === 0 && <li className="gd-empty">Aún no hay productos. Ve a la pestaña Productos y toca uno para agregarlo.</li>}
                  {lines.map((line) => {
                    const product = data.products.find((item) => item.id === line.productId);
                    if (!product) return null;
                    const step = product.granel ? 0.01 : 1;
                    const available = product.stockByBranch.find((stock) => stock.sucursalId === Number(branchId))?.disponible ?? 0;
                    const lineTotal = Math.round(product.precioVenta * 100 * line.quantity) / 100;
                    const changeQuantity = (nextQuantity: number) => {
                      setLines((current) => current.map((item) => item.productId === line.productId ? { ...item, quantity: nextQuantity } : item));
                      setDocumentNumber("");
                    };
                    return (
                      <li key={line.productId} className="gd-card">
                        <div className="gd-card-head">
                          <div className="gd-card-title">
                            <strong>{product.nombre}</strong>
                            <span>{product.codigoBarras || product.codigo || "Sin código"} · {money.format(product.precioVenta)} / {product.unidad}</span>
                          </div>
                          <button
                            type="button"
                            className="gd-card-menu"
                            aria-label={`Quitar ${product.nombre}`}
                            onClick={() => { setLines((current) => current.filter((item) => item.productId !== line.productId)); setDocumentNumber(""); }}
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                        <div className="gd-line-row">
                          <div className="gd-stepper">
                            <button type="button" aria-label="Disminuir cantidad" disabled={line.quantity <= step} onClick={() => changeQuantity(Math.max(step, Math.round((line.quantity - step) * 100) / 100))}><Minus size={18} /></button>
                            <input
                              type="number"
                              inputMode="decimal"
                              min={product.granel ? "0.01" : "1"}
                              step={product.granel ? "0.01" : "1"}
                              value={line.quantity || ""}
                              aria-label={`Cantidad de ${product.nombre}`}
                              onChange={(event) => changeQuantity(Number(event.target.value))}
                            />
                            <button type="button" aria-label="Aumentar cantidad" onClick={() => changeQuantity(Math.round((line.quantity + step) * 100) / 100)}><Plus size={18} /></button>
                          </div>
                          <div className="gd-line-total">
                            <strong>{money.format(lineTotal)}</strong>
                            <span>Existencia: {product.controlInventario ? available.toLocaleString("es-BO", { maximumFractionDigits: 2 }) : "—"}</span>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="gd-foot contents">
            <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-slate-200 bg-slate-50 px-3 py-2">
              <p className="mr-auto text-xs text-slate-600">Importe: <strong className="text-slate-800">{subtotal.toFixed(2)}</strong></p>
              <button type="button" aria-pressed={percentDiscount} onClick={() => setPercentDiscount((value) => !value)} className={`h-8 rounded border px-2 text-xs font-semibold ${percentDiscount ? "border-[var(--orbix-brand)] text-[var(--orbix-brand)]" : "border-slate-300 text-slate-600"}`}>% Descuento</button>
              <input type="number" min="0" step="0.01" max={percentDiscount ? 100 : subtotal} value={discount} aria-label="Descuento" onChange={(event) => setDiscount(event.target.value)} className="h-8 w-24 rounded border border-slate-300 bg-white px-2 text-right text-xs" />
            </div>
            <div className="flex shrink-0 items-center justify-between border-t border-slate-200 px-3 py-1.5">
              <span className="text-xs text-slate-600">Cantidad: <strong>{quantityTotal.toFixed(2)}</strong></span>
              <span className="text-sm font-bold text-slate-900">Total Bs: <span className="text-xl text-[var(--orbix-brand)]">{total.toFixed(2)}</span></span>
            </div>
            <div className="flex shrink-0 items-center justify-between border-t border-slate-200 px-3 py-2">
              <button type="button" onClick={newQuote} className="h-9 rounded border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50">+ Nuevo</button>
              {hasDraft && <span className="text-[11px] text-slate-400">Borrador guardado</span>}
              <button disabled={saving} className="h-9 rounded bg-[var(--orbix-brand)] px-5 text-xs font-semibold text-white disabled:opacity-50">{saving ? "Guardando…" : "Guardar"}</button>
            </div>
            </div>
          </form>

          {showPanel && (
            <aside className="gd-aside flex max-h-[55vh] min-h-0 min-w-0 flex-col border-t border-slate-300 bg-white lg:max-h-none lg:w-[420px] lg:shrink-0 lg:border-l lg:border-t-0">
              <div role="tablist" aria-label="Panel de cotizaciones" className="flex shrink-0 overflow-x-auto border-b border-slate-200 bg-slate-50">
                {([
                  ["productos", "Productos"],
                  ["cotizaciones", "Cotización"],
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
              </div>
              <div className="shrink-0 border-b border-slate-200 p-3">
                <p className="mb-1 text-[11px] font-semibold text-slate-500">
                  {panelTab === "productos" ? (isMobile ? "Buscar producto" : "Selecciona la columna que deseas buscar") : panelTab === "cotizaciones" ? "Cotizaciones guardadas" : "Buscar clientes"}
                </p>
                <div className="flex gap-2">
                  {!isMobile && panelTab === "productos" && (
                    <select value={panelColumn} aria-label="Columna" onChange={(event) => setPanelColumn(event.target.value as typeof panelColumn)} className="h-9 rounded border border-slate-300 bg-white px-2 text-xs">
                      <option value="nombre">Nombre</option>
                      <option value="codigo">Código</option>
                      <option value="marca">Marca</option>
                    </select>
                  )}
                  <input
                    value={panelSearch}
                    onChange={(event) => setPanelSearch(event.target.value)}
                    className="h-9 min-w-0 flex-1 rounded border border-slate-300 bg-white px-3 text-xs"
                    placeholder={panelTab === "productos" ? (isMobile ? "Nombre, código o marca" : "Buscar") :panelTab === "cotizaciones" ? "Buscar por NIT o nombre..." : "NIT/CI o nombre..."}
                  />
                  {panelTab === "productos" && (
                    <input value={panelRefine} onChange={(event) => setPanelRefine(event.target.value)} placeholder="Buscar en resultados..." className="h-9 min-w-0 flex-1 rounded border border-slate-300 bg-white px-3 text-xs" />
                  )}
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-auto">
                {panelTab === "productos" && (
                  <table className="gd-table w-full min-w-[640px] text-left text-xs">
                    <thead className="sticky top-0 bg-[var(--orbix-brand)] text-white">
                      <tr>{["Código", "Nombre", "Marca", "Precio", "Existencia", "Unidad", "Vencimiento"].map((heading) => <th key={heading} className="px-2 py-2.5">{heading}</th>)}</tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {panelProducts.map((product) => {
                        const available = product.stockByBranch.find((stock) => stock.sucursalId === Number(branchId))?.disponible ?? 0;
                        return (
                          <tr key={product.id} onDoubleClick={() => addLine(product)} onContextMenu={(event) => productContextMenu.openContextMenu(event, product)} title="Doble clic para añadir" className="cursor-pointer select-none odd:bg-white even:bg-slate-50/70 hover:bg-[var(--orbix-brand-soft)]">
                            <td className="px-2 py-2 text-slate-500">{product.codigo || "—"}</td>
                            <td className="px-2 py-2 font-medium text-slate-800">{product.nombre}</td>
                            <td className="px-2 py-2">{product.marca || "—"}</td>
                            <td className="px-2 py-2 text-right tabular-nums">{product.precioVenta.toFixed(2)}</td>
                            <td className="px-2 py-2 text-right tabular-nums">{product.controlInventario ? available.toLocaleString("es-BO", { maximumFractionDigits: 2 }) : "—"}</td>
                            <td className="px-2 py-2">{product.unidad}</td>
                            <td className="px-2 py-2">{product.vencimiento || "—"}</td>
                          </tr>
                        );
                      })}
                      {panelProducts.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">No se encontraron productos.</td></tr>}
                    </tbody>
                  </table>
                )}
                {isTouch && panelTab === "productos" && (
                  <ul className="gd-cards gd-product-cards">
                    {panelProducts.map((product) => {
                      const available = product.stockByBranch.find((stock) => stock.sucursalId === Number(branchId))?.disponible ?? 0;
                      return (
                        <li key={product.id} className="gd-card">
                          <div className="gd-card-head">
                            <div className="gd-card-title">
                              <strong>{product.nombre}</strong>
                              <span>{product.codigo || product.codigoBarras || "Sin código"}{product.marca ? ` · ${product.marca}` : ""}</span>
                            </div>
                            <button
                              type="button"
                              className="gd-add-btn"
                              aria-label={`Agregar ${product.nombre}`}
                              onClick={() => addLine(product)}
                            >
                              <Plus size={18} /> Agregar
                            </button>
                          </div>
                          <dl className="gd-card-grid">
                            <div><dt>Precio</dt><dd className="gd-strong">{money.format(product.precioVenta)}</dd></div>
                            <div><dt>Existencia</dt><dd>{product.controlInventario ? available.toLocaleString("es-BO", { maximumFractionDigits: 2 }) : "—"}</dd></div>
                            <div><dt>Unidad</dt><dd>{product.unidad}</dd></div>
                          </dl>
                        </li>
                      );
                    })}
                    {panelProducts.length === 0 && <li className="gd-empty">No se encontraron productos.</li>}
                  </ul>
                )}
                {panelTab === "cotizaciones" && (
                  <BotonesExportar className="justify-end px-2 py-1" informe={() => ({
                    title: "Cotizaciones",
                    tables: [{ headers: ["N.º cotización", "Cliente", "Fecha", "Estado", "Total"], rows: filteredQuotes.map((quote) => [quote.nroCotizacion ?? `COT-${quote.id}`, quote.nombreCliente ?? "Consumidor final", new Date(quote.createdAt).toLocaleDateString("es-BO"), quote.estado, quote.total.toFixed(2)]) }],
                    summary: [["Cotizaciones", String(filteredQuotes.length)]],
                  })} />
                )}
                {panelTab === "cotizaciones" && (
                  <table className="gd-table w-full min-w-[680px] text-left text-xs">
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
                            <button type="button" onClick={() => setPreview(quote)} className="rounded border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-700">Imprimir</button>
                          </div></td>
                        </tr>
                      ))}
                      {filteredQuotes.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">{data.quotes.length ? "No hay cotizaciones que coincidan." : "Todavía no hay cotizaciones."}</td></tr>}
                    </tbody>
                  </table>
                )}
                {isMobile && panelTab === "cotizaciones" && (
                  <ul className="gd-cards">
                    {filteredQuotes.map((quote) => (
                      <li key={quote.id} className="gd-card">
                        <div className="gd-card-head">
                          <div className="gd-card-title">
                            <strong>{quote.nroCotizacion ?? `COT-${quote.id}`}</strong>
                            <span>{quote.nombreCliente ?? "Consumidor final"} · {new Date(quote.createdAt).toLocaleDateString("es-BO")}</span>
                          </div>
                          <span className="gd-badge gd-badge-ok">{quote.estado}</span>
                        </div>
                        <dl className="gd-card-grid">
                          <div className="gd-span-2"><dt>Total</dt><dd className="gd-strong">{money.format(quote.total)}</dd></div>
                        </dl>
                        <div className="gd-card-actions">
                          {quote.estado === "VIGENTE" && <button type="button" onClick={() => void convertQuoteToSale(quote)} className="gd-card-action gd-primary">Venta</button>}
                          <button type="button" onClick={() => whatsappQuote(quote)} className="gd-card-action">WhatsApp</button>
                          <button type="button" onClick={() => setPreview(quote)} className="gd-card-action">Imprimir</button>
                        </div>
                      </li>
                    ))}
                    {filteredQuotes.length === 0 && <li className="gd-empty">{data.quotes.length ? "No hay cotizaciones que coincidan." : "Todavía no hay cotizaciones."}</li>}
                  </ul>
                )}
                {panelTab === "clientes" && (
                  <table className="gd-table w-full min-w-[420px] text-left text-xs">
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
                {isMobile && panelTab === "clientes" && (
                  <ul className="gd-cards">
                    {panelCustomers.map((customer) => (
                      <li key={customer.id} className="gd-card">
                        <button
                          type="button"
                          className="gd-card-tap"
                          onClick={() => { setCustomerId(String(customer.id)); setNitCi(customer.nitCi ?? ""); setCustomerName(customer.nombre); setShowPanel(false); }}
                        >
                          <strong>{customer.nombre}</strong>
                          <span>{customer.nitCi || "Sin NIT/CI"} · {customer.telefono || "Sin teléfono"}</span>
                        </button>
                      </li>
                    ))}
                    {panelCustomers.length === 0 && <li className="gd-empty">No se encontraron clientes.</li>}
                  </ul>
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
      {quoteView && (
        <PrintPreview
          title="Cotización"
          html={quoteViewHtml(quoteView)}
          onClose={() => setQuoteView(null)}
          toolbar={([["thermal", "Ticket"], ["letter", "Hoja carta"]] as const).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={quoteView.format === value} onClick={() => setQuoteView({ ...quoteView, format: value })} className={`h-9 rounded-md px-5 text-sm font-semibold ${quoteView.format === value ? "bg-[var(--orbix-brand)] text-white" : "border border-slate-300 bg-white text-slate-700"}`}>{label}</button>
          ))}
        />
      )}
      {preview && (
        <ModalDialog title="Cotización" description={`${preview.nroCotizacion ?? `COT-${preview.id}`} · ${preview.nombreCliente ?? "Consumidor final"}`} size="lg" scrollable onClose={() => setPreview(null)}>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-300"><tr><th className="py-1">Producto</th><th className="py-1 text-right">Cantidad</th><th className="py-1 text-right">P. unit.</th><th className="py-1 text-right">Subtotal</th></tr></thead>
            <tbody>{preview.detalles.map((detail, index) => <tr key={index} className="border-b border-slate-100"><td className="py-1">{detail.producto.nombre}</td><td className="py-1 text-right">{detail.cantidad}</td><td className="py-1 text-right">{money.format(detail.precioUnitario)}</td><td className="py-1 text-right">{money.format(detail.subtotal)}</td></tr>)}</tbody>
          </table>
          <p className="mt-3 text-right text-sm">Descuento: {money.format(preview.descuento)} · <strong>Total: {money.format(preview.total)}</strong></p>
          <div className="mt-4 flex flex-wrap justify-end gap-2 text-sm font-semibold">
            <button type="button" onClick={() => printQuote(preview, "letter")} className="h-9 rounded-md bg-emerald-600 px-4 text-white">Imprimir</button>
            <button type="button" onClick={() => printQuote(preview, "thermal")} className="h-9 rounded-md border border-slate-300 px-4">Ticket</button>
            <button type="button" onClick={() => printQuote(preview, "letter")} className="h-9 rounded-md border border-slate-300 px-4">PDF</button>
            <button type="button" onClick={() => whatsappQuote(preview)} className="h-9 rounded-md border border-slate-300 px-4">WhatsApp</button>
            {preview.estado === "VIGENTE" && <button type="button" onClick={() => void convertQuoteToSale(preview)} className="h-9 rounded-md bg-[var(--orbix-brand)] px-4 text-white">Pasar a venta</button>}
            <button type="button" onClick={() => setPreview(null)} className="h-9 rounded-md border border-slate-300 px-4">Cerrar</button>
          </div>
        </ModalDialog>
      )}
      {whatsapp && (
        <ModalDialog title="Enviar cotización por WhatsApp" description="Se abrirá el chat del número con el mensaje. Tú revisas y presionas Enviar." onClose={() => setWhatsapp(null)}>
          <form onSubmit={openWhatsapp} className="space-y-3 text-sm">
            <label className="block font-semibold">Número de WhatsApp
              <input type="tel" required maxLength={25} value={whatsapp.number} placeholder="Ej.: 71234567 o 59171234567" onChange={(event) => setWhatsapp({ ...whatsapp, number: event.target.value })} className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2 font-normal" />
              <span className="text-xs font-normal text-slate-500">Celulares de Bolivia de 8 dígitos se completan con 591.</span>
            </label>
            <label className="block font-semibold">Mensaje
              <textarea rows={4} maxLength={1500} value={whatsapp.message} onChange={(event) => setWhatsapp({ ...whatsapp, message: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 p-2 font-normal" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setWhatsapp(null)} className="h-9 rounded-md border border-slate-300 px-4 font-semibold">Cancelar</button>
              <button type="submit" className="h-9 rounded-md bg-emerald-600 px-4 font-semibold text-white">Abrir WhatsApp</button>
            </div>
          </form>
        </ModalDialog>
      )}
      {termsOpen && (
        <ModalDialog title="Forma de Pago y Condiciones" description="Condiciones que se imprimen en la cotización." onClose={() => setTermsOpen(false)}>
          <form
            className="space-y-3 text-sm"
            onSubmit={(event) => {
              event.preventDefault();
              const values = new FormData(event.currentTarget);
              setPaymentTerms(String(values.get("paymentTerms") ?? ""));
              setOfferValidity(String(values.get("offerValidity") ?? ""));
              setDeliveryTerms(String(values.get("deliveryTerms") ?? ""));
              setDeliveryLocation(String(values.get("deliveryLocation") ?? ""));
              setTermsOpen(false);
            }}
          >
            <label className="block font-semibold">Forma de Pago:
              <select name="paymentTerms" defaultValue={paymentTerms} className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2 font-normal">
                <option value="">Seleccionar...</option>
                {[...paymentOptions, ...(paymentTerms && !paymentOptions.includes(paymentTerms) ? [paymentTerms] : [])].map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
            {([
              ["offerValidity", "Oferta Válida:", offerValidity, "Ej: 7 días"],
              ["deliveryTerms", "Disposición de Entrega:", deliveryTerms, "Ej: Inmediata"],
              ["deliveryLocation", "Lugar de Entrega:", deliveryLocation, "Dirección de entrega"],
            ] as const).map(([name, label, value, placeholder]) => (
              <label key={name} className="block font-semibold">{label}
                <input name={name} defaultValue={value} maxLength={termLimits[name]} placeholder={placeholder} className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2 font-normal" />
              </label>
            ))}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTermsOpen(false)} className="h-9 rounded-md border border-slate-300 px-4 font-semibold">Cancelar</button>
              <button type="submit" className="h-9 rounded-md bg-[var(--orbix-brand)] px-4 font-semibold text-white">Aplicar</button>
            </div>
          </form>
        </ModalDialog>
      )}
      {param && (
        <ModalDialog title={{ paymentTerms: "Forma de Pago", offerValidity: "Oferta Válida", deliveryTerms: "Disposición de Entrega", deliveryLocation: "Lugar de Entrega" }[param]} description="Valor para esta cotización." onClose={() => setParam(null)}>
          <form
            className="space-y-3 text-sm"
            onSubmit={(event) => {
              event.preventDefault();
              ({ paymentTerms: setPaymentTerms, offerValidity: setOfferValidity, deliveryTerms: setDeliveryTerms, deliveryLocation: setDeliveryLocation })[param](paramValue);
              setParam(null);
            }}
          >
            <label className="block font-semibold">Valor:
              <input value={paramValue} maxLength={termLimits[param]} onChange={(event) => setParamValue(event.target.value)} className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2 font-normal" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setParam(null)} className="h-9 rounded-md border border-slate-300 px-4 font-semibold">Cancelar</button>
              <button type="submit" className="h-9 rounded-md bg-[var(--orbix-brand)] px-4 font-semibold text-white">Guardar</button>
            </div>
          </form>
        </ModalDialog>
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
