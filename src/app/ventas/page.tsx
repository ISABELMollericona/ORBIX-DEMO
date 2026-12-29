"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Barcode,
  Banknote,
  Eye,
  MapPin,
  Pencil,
  Search,
  Store,
} from "lucide-react";
import { ModalDialog } from "@/components/modal-dialog";
import { ProductDetailsDialog } from "@/components/product-details-dialog";
import { ProductEditDialogLauncher } from "@/components/product-edit-dialog-launcher";
import { useRowContextMenu } from "@/components/row-context-menu";
import { SalesTable, type SalesTableColumn } from "./sales-table";
import { PaymentDialog, type PaymentResult } from "./payment-dialog";
import { TicketDialog, type Ticket } from "./ticket-dialog";
import { TouchPos } from "./touch-pos";
import { useTouchLayout } from "@/lib/use-touch-layout";
import {
  buscarProductos, descontarStock, leerCatalogo, pedir, sinRed,
  type Lot, type Product, type SalesConfiguration,
  loteVencido,
} from "@/lib/offline/ventas-catalogo";
import { useCopiaVentas } from "@/lib/offline/ventas-conexion";
import { ticketProvisionalHtml } from "@/lib/offline/ventas-ticket-provisional";

type CartLine = {
  lotId?: number;
  product: Product;
  quantity: number;
  discountMode: "PORCENTAJE" | "MONTO";
  discountValue: number;
};
type ProductAvailability = {
  producto: { id: number; nombre: string; codigo: string | null; codigoBarras: string | null; precioVenta: number };
  ubicaciones: Array<{
    id: number;
    nombre: string;
    tipo: string;
    disponible: number;
    lotes: Array<{ id: number; numero: string; vence: string | null; cantidad: number }>;
  }>;
  stockTotal: number;
};
const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const noCopyMessage = "Sin internet y este equipo todavía no guardó los productos. Se guardarán solos al volver la conexión.";
const defaultSalesConfiguration: SalesConfiguration = {
  productDiscountEnabled: false,
  purchasePriceEnabled: false,
  exchangeRate: 1,
  company: { nombre: "", nit: "", direccion: "", telefono: "" },
};
const cartKey = "orbix_detalle_venta";
const quoteKey = "orbix_quote_to_sale";
const chargeKey = "orbix_cobro";
const customerKey = "orbix_cliente_venta";
const discountKey = "orbix_descuento_venta";

// Identifica esta pestaña: dos cajas iguales cobrando a la vez son dos ventas.
let tabMark = "";

// Marca de un cobro. Si falla la señal y se vuelve a cobrar lo mismo (hasta 10 minutos
// después), se manda la misma marca y el servidor no crea otra venta.
function chargeId(sale: string) {
  tabMark ||= String(Math.random());
  try {
    const last = JSON.parse(window.localStorage.getItem(chargeKey) ?? "null") as { sale: string; id: string; at: number; tab?: string; busy?: boolean } | null;
    // La marca de otra pestaña solo se reutiliza si aquel cobro ya no está en curso.
    if (last && last.sale === sale && Date.now() - last.at < 600_000 && (!last.busy || last.tab === tabMark)) {
      window.localStorage.setItem(chargeKey, JSON.stringify({ ...last, tab: tabMark, busy: true }));
      return last.id;
    }
  } catch {
    // Si lo guardado no se entiende, se crea una marca nueva.
  }
  // randomUUID no existe cuando se entra por la red local sin https.
  const id = window.crypto.randomUUID?.() ?? [Date.now(), Math.random(), Math.random()].map((part) => part.toString(36).replace(".", "")).join("-");
  window.localStorage.setItem(chargeKey, JSON.stringify({ sale, id, at: Date.now(), tab: tabMark, busy: true }));
  return id;
}

/** El cobro de esta pestaña terminó sin éxito: se puede reintentar con la misma marca. */
function releaseCharge() {
  try {
    const last = JSON.parse(window.localStorage.getItem(chargeKey) ?? "null") as { tab?: string } | null;
    if (last && last.tab === tabMark) window.localStorage.setItem(chargeKey, JSON.stringify({ ...last, busy: false }));
  } catch {
    // Sin marca legible no hay nada que liberar.
  }
}
// Si se recarga o cierra la pestaña a media venta, el reintento usa la misma marca.
if (typeof window !== "undefined") window.addEventListener("pagehide", releaseCharge);
const daysUntil = (date: string) => Math.ceil((new Date(`${date}T12:00:00`).getTime() - Date.now()) / 86_400_000);

export default function PointOfSalePage() {
  const touchLayout = useTouchLayout();
  const { conectado, hora } = useCopiaVentas();
  const [query, setQuery] = useState("");
  const [searchColumn, setSearchColumn] = useState("");
  const [resultFilter, setResultFilter] = useState("");
  const [barcodeQuery, setBarcodeQuery] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartRestored, setCartRestored] = useState(false);
  const [cashClosed, setCashClosed] = useState(false);
  const [stockAlert, setStockAlert] = useState("");
  const [lotProduct, setLotProduct] = useState<Product | null>(null);
  const [, setSelectedCatalogProduct] = useState<Product | null>(null);
  const [salesConfiguration, setSalesConfiguration] = useState(defaultSalesConfiguration);
  const [defaultQuantity, setDefaultQuantity] = useState(1);
  const [discountMode, setDiscountMode] = useState<"PORCENTAJE" | "MONTO">("PORCENTAJE");
  const [discountValue, setDiscountValue] = useState("");
  const [paymentOpen, setPaymentOpen] = useState(false);
  // NIT y nombre que vienen de "Pasar a venta", para no volver a escribirlos al cobrar.
  const [quoteCustomer, setQuoteCustomer] = useState<{ nit: string; name: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [selling, setSelling] = useState(false);
  const [error, setError] = useState("");
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [detailsProduct, setDetailsProduct] = useState<Product | null>(null);
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [availabilityProduct, setAvailabilityProduct] = useState<Product | null>(null);
  const [availability, setAvailability] = useState<ProductAvailability | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const barcodeInput = useRef<HTMLInputElement>(null);
  const availabilityRequestId = useRef(0);
  const sellingRef = useRef(false);

  const subtotal = useMemo(
    () =>
      cart.reduce((sum, line) => {
        const grossCents = Math.round(line.product.precioVenta * 100) * line.quantity;
        const discountCents =
          !salesConfiguration.productDiscountEnabled
            ? 0
            : line.discountMode === "PORCENTAJE"
              ? Math.round(grossCents * Math.min(line.discountValue, 100) / 100)
              : Math.round(Math.min(line.discountValue, grossCents / 100) * 100);
        return sum + Math.max(0, Math.round(grossCents - discountCents));
      }, 0) / 100,
    [cart, salesConfiguration.productDiscountEnabled],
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

  useEffect(() => {
    void loadProducts("");
    void restoreCart();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "F9") {
        event.preventDefault();
        barcodeInput.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // Solo al abrir la pantalla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // El carrito se conserva al salir de la pantalla, como en CHAVIX.
  useEffect(() => {
    if (!cartRestored) return;
    if (cart.length) window.localStorage.setItem(cartKey, JSON.stringify(cart));
    else {
      window.localStorage.removeItem(cartKey);
      window.localStorage.removeItem(chargeKey);
      window.localStorage.removeItem(customerKey);
    }
  }, [cart, cartRestored]);

  // El descuento de la venta se conserva junto con el carrito.
  useEffect(() => {
    if (!cartRestored) return;
    if (cart.length && discountValue) window.localStorage.setItem(discountKey, JSON.stringify([discountMode, discountValue]));
    else window.localStorage.removeItem(discountKey);
  }, [cart.length, cartRestored, discountMode, discountValue]);

  async function fetchByIds(ids: number[]) {
    const response = await pedir(`/api/ventas/productos?ids=${ids.join(",")}`);
    if (!response) {
      const copy = await leerCatalogo();
      return copy ? copy.products.filter((product) => ids.includes(product.id)) : null;
    }
    if (!response.ok) return null;
    return ((await response.json()) as { products: Product[] }).products;
  }

  async function restoreCart() {
    try {
      const quoteId = window.sessionStorage.getItem(quoteKey);
      // Sin internet la cotización queda esperando y se conserva el carrito.
      if (quoteId && !sinRed()) {
        // "Pasar a venta" desde Cotización.
        const response = await fetch(`/api/cotizaciones/${quoteId}`, { cache: "no-store" });
        const result = (await response.json()) as {
          error?: string;
          quote?: { nitCi: string | null; nombreCliente: string | null; descuento: number; detalles: Array<{ productId: number; quantity: number }> };
        };
        if (!response.ok || !result.quote) throw new Error(result.error || "No se pudo cargar la cotización.");
        const fresh = await fetchByIds(result.quote.detalles.map((line) => line.productId));
        if (fresh) {
          setCart(result.quote.detalles.flatMap((line) => {
            const product = fresh.find((item) => item.id === line.productId);
            return product ? [{ product, quantity: line.quantity, discountMode: "MONTO" as const, discountValue: 0 }] : [];
          }));
          const fromQuote = {
            nit: result.quote.nitCi ?? "",
            name: result.quote.nombreCliente?.toUpperCase() === "CONSUMIDOR FINAL" ? "" : result.quote.nombreCliente ?? "",
          };
          setQuoteCustomer(fromQuote);
          window.localStorage.setItem(customerKey, JSON.stringify(fromQuote));
          if (result.quote.descuento > 0) {
            setDiscountMode("MONTO");
            setDiscountValue(String(result.quote.descuento));
          }
          window.sessionStorage.removeItem(quoteKey);
        }
      } else {
        const saved = JSON.parse(window.localStorage.getItem(cartKey) ?? "[]") as CartLine[];
        if (saved.length) {
          setQuoteCustomer(JSON.parse(window.localStorage.getItem(customerKey) ?? "null"));
          const discount = JSON.parse(window.localStorage.getItem(discountKey) ?? "null") as ["PORCENTAJE" | "MONTO", string] | null;
          if (discount) {
            setDiscountMode(discount[0]);
            setDiscountValue(discount[1]);
          }
          const fresh = await fetchByIds(saved.map((line) => line.product.id));
          setCart(fresh
            ? saved.flatMap((line) => {
                const product = fresh.find((item) => item.id === line.product.id);
                return product ? [{ ...line, product }] : [];
              })
            : saved);
        }
      }
    } catch (restoreError) {
      setError(restoreError instanceof Error ? restoreError.message : "No se pudo recuperar el carrito.");
    }
    setCartRestored(true);
  }

  const filteredProducts = useMemo(() => {
    const fields: Record<string, (product: Product) => Array<string | null>> = {
      codigo: (product) => [product.codigo, product.codigoBarras],
      nombre_comercial: (product) => [product.nombre],
      nombre_generico: (product) => [product.nombreGenerico],
      presentacion: (product) => [product.presentacion],
      marca: (product) => [product.marca],
    };
    const all = (product: Product) => [
      product.nombre, product.codigo, product.codigoBarras, product.ubicacion,
      product.nombreGenerico, product.presentacion, product.marca,
    ];
    const matches = (values: Array<string | null>, text: string) =>
      !text || values.some((value) => value?.toLowerCase().includes(text));
    const search = query.trim().toLowerCase();
    const refine = resultFilter.trim().toLowerCase();
    return products.filter((product) =>
      matches((fields[touchLayout === "mobile" ? "" : searchColumn] ?? all)(product), search) && matches(all(product), refine),
    );
  }, [products, query, searchColumn, resultFilter, touchLayout]);

  const catalogColumns: SalesTableColumn<Product>[] = [
    { id: "codigo", title: "CÓD", width: 75, render: (product) => product.codigo || "-" },
    { id: "nombre", title: "NOMBRE COMERCIAL", width: 220, render: (product) => product.nombre, className: "font-medium text-slate-800" },
    { id: "generico", title: "NOMBRE GENÉRICO", width: 150, render: (product) => product.nombreGenerico || "-" },
    { id: "presentacion", title: "PRESENTACIÓN", width: 150, render: (product) => product.presentacion || "-" },
    { id: "ubicacion", title: "UBICACIÓN", width: 130, render: (product) => product.ubicacion || "-", className: "text-center" },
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
      render: (product) => product.vencimiento ? daysUntil(product.vencimiento) : "-",
      className: "text-center",
    },
  ];

  const detailColumns: SalesTableColumn<CartLine>[] = [
    { id: "codigo", title: "CÓDIGO", width: 75, render: ({ product }) => product.codigo || "-" },
    { id: "nombre", title: "NOMBRE COMERCIAL", width: 145, render: (line) => <>{line.product.nombre}{lineNotice(line) && <span className="aviso-lote block whitespace-normal text-xs font-bold text-rose-600">⚠ {lineNotice(line)}</span>}</>, className: "font-semibold" },
    { id: "marca", title: "MARCA", width: 90, render: ({ product }) => product.marca || "-" },
    {
      id: "cantidad",
      title: "CANTIDAD",
      width: 80,
      render: ({ product, quantity }) => (
        <input
          type="number"
          min={product.granel ? "0.001" : "1"}
          step={product.granel ? "0.001" : "1"}
          value={quantity}
          onChange={(event) => changeQuantity(product.id, Number(event.target.value))}
          className="w-16 rounded border border-slate-200 px-1 py-1 text-center"
          aria-label={`Cantidad de ${product.nombre}`}
        />
      ),
    },
    { id: "precio", title: "PRECIO UNIT.", width: 88, render: ({ product }) => money.format(product.precioVenta), className: "text-right" },
    ...(salesConfiguration.productDiscountEnabled
      ? [{
          id: "descuento",
          title: "DESCUENTO",
          width: 160,
          render: ({ product, discountMode: lineMode, discountValue: lineValue }: CartLine) => (
            <div className="flex items-center gap-1">
              <div className="flex overflow-hidden rounded border border-slate-200">
                <button
                  type="button"
                  title="Descuento en porcentaje"
                  aria-label="Descuento en porcentaje"
                  aria-pressed={lineMode === "PORCENTAJE"}
                  onClick={() => setCart((current) => current.map((line) => line.product.id === product.id ? { ...line, discountMode: "PORCENTAJE" } : line))}
                  className={`px-1 py-1 ${lineMode === "PORCENTAJE" ? "bg-[var(--orbix-brand)] text-white" : "bg-white"}`}
                >
                  %
                </button>
                <button
                  type="button"
                  title="Descuento en bolivianos"
                  aria-label="Descuento en bolivianos"
                  aria-pressed={lineMode === "MONTO"}
                  onClick={() => setCart((current) => current.map((line) => line.product.id === product.id ? { ...line, discountMode: "MONTO" } : line))}
                  className={`px-1 py-1 ${lineMode === "MONTO" ? "bg-[var(--orbix-brand)] text-white" : "bg-white"}`}
                >
                  Bs
                </button>
              </div>
              <span className="text-[10px] font-medium text-slate-500">Valor</span>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="0"
                value={lineValue || ""}
                onFocus={(event) => event.currentTarget.select()}
                onChange={(event) => setCart((current) => current.map((line) => line.product.id === product.id ? { ...line, discountValue: Math.max(0, Number(event.target.value) || 0) } : line))}
                className="w-14 rounded border border-slate-300 bg-white px-1 py-1 text-right focus:border-[var(--orbix-brand)] focus:outline-none focus:ring-1 focus:ring-[var(--orbix-brand)]"
                aria-label={`Valor del descuento de ${product.nombre}`}
              />
            </div>
          ),
        } satisfies SalesTableColumn<CartLine>]
      : []),
    ...(salesConfiguration.purchasePriceEnabled
      ? [{
          id: "costo",
          title: "PRECIO DE COMPRA",
          width: 100,
          render: ({ product, quantity }: CartLine) => money.format(product.precioCompra * quantity),
          className: "text-right",
        }]
      : []),
    {
      id: "subtotal",
      title: "SUB TOTAL",
      width: 90,
      render: (line) => {
        const gross = line.product.precioVenta * line.quantity;
        const discount = !salesConfiguration.productDiscountEnabled
          ? 0
          : line.discountMode === "PORCENTAJE"
            ? gross * Math.min(line.discountValue, 100) / 100
            : Math.min(line.discountValue, gross);
        return money.format(gross - discount);
      },
      className: "text-right font-bold text-emerald-700",
    },
    { id: "vencimiento", title: "VENCIMIENTO", width: 88, render: ({ product, lotId }) => (lotId ? product.lotes.find((lot) => lot.id === lotId)?.vence : product.vencimiento) || "-", className: "text-center" },
    { id: "lote", title: "LOTE", width: 78, render: ({ product, lotId }) => product.lotes.find((lot) => lot.id === lotId)?.numero ?? (product.lote || "-"), className: "text-center" },
    { id: "stock", title: "STOCK", width: 55, render: ({ product }) => product.controlInventario ? product.disponible : "Sin control", className: "text-center" },
    {
      id: "acciones",
      title: "ACCIONES",
      width: 55,
      render: ({ product }) => (
        <button type="button" onClick={() => changeQuantity(product.id, 0)} className="rounded bg-rose-600 px-2 py-1 font-bold text-white" aria-label={`Eliminar ${product.nombre}`}>X</button>
      ),
    },
  ];

  async function loadProducts(search: string) {
    setLoading(true);
    setError("");
    try {
      const column = touchLayout === "mobile" ? "" : searchColumn;
      const response = await pedir(`/api/ventas/productos?q=${encodeURIComponent(search)}&column=${column}`);
      if (!response) {
        const copy = await leerCatalogo();
        if (!copy) throw new Error(noCopyMessage);
        setCashClosed(copy.cajaCerrada);
        setProducts(copy.cajaCerrada ? [] : buscarProductos(copy.products, search, column));
        setSalesConfiguration(copy.salesConfig);
        return;
      }
      const result = (await response.json()) as {
        error?: string;
        products?: Product[];
        salesConfig?: SalesConfiguration;
      };
      // El 409 es «sin caja», salvo cuando la caja está abierta en otra sucursal: ese aviso se muestra tal cual.
      const sinCaja = response.status === 409 && !result.error?.includes("otra sucursal");
      setCashClosed(sinCaja);
      if (sinCaja) return;
      if (!response.ok) throw new Error(result.error || "No se pudieron cargar los productos.");
      setProducts(result.products ?? []);
      if (result.salesConfig) setSalesConfiguration(result.salesConfig);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los productos.");
    } finally {
      setLoading(false);
    }
  }

  function searchProducts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSelectedCatalogProduct(null);
    void loadProducts(query.trim());
  }

  async function addBarcodeProduct(value: string) {
    const barcode = value.trim();
    if (!barcode) return;
    const loadedProduct = products.find((product) => product.codigoBarras === barcode);
    if (loadedProduct) {
      addToCart(loadedProduct);
      setBarcodeQuery("");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const response = await pedir(`/api/ventas/productos?barcode=${encodeURIComponent(barcode)}`);
      let result: { error?: string; products?: Product[] };
      if (response) {
        result = (await response.json()) as typeof result;
        if (!response.ok) throw new Error(result.error || "No se pudo buscar el código de barras.");
      } else {
        const copy = await leerCatalogo();
        if (!copy) throw new Error(noCopyMessage);
        result = { products: copy.products.filter((item) => item.codigoBarras === barcode) };
      }
      const product = result.products?.find((item) => item.codigoBarras === barcode);
      if (!product) {
        setError(`No se encontró un producto con el código de barras ${barcode}.`);
        return;
      }
      setProducts((current) => current.some((item) => item.id === product.id) ? current : [...current, product]);
      addToCart(product);
      setBarcodeQuery("");
    } catch (barcodeError) {
      setError(barcodeError instanceof Error ? barcodeError.message : "No se pudo buscar el código de barras.");
    } finally {
      setLoading(false);
    }
  }

  function addToCart(product: Product, quantity = defaultQuantity, lot?: Lot) {
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setError("Ingresa una cantidad válida para agregar el producto.");
      return;
    }
    if (!product.granel && !Number.isInteger(quantity)) {
      setError(`${product.nombre} solo se vende en unidades enteras.`);
      return;
    }
    const existing = cart.find((line) => line.product.id === product.id);
    const currentQuantity = existing?.quantity ?? 0;
    if (product.controlInventario) {
      if (product.disponible <= 0) {
        setStockAlert("No hay stock disponible.");
        return;
      }
      const available = lot ? lot.cantidad : product.lotes.find((item) => item.id === existing?.lotId)?.cantidad ?? product.disponible;
      if (currentQuantity + quantity > available) {
        setStockAlert(existing
          ? `No puedes agregar más de la existencia disponible (${available}).`
          : `No hay suficiente stock. Disponible: ${available}`);
        return;
      }
    }
    // Con varios lotes se elige de cuál vender.
    if (!lot && !existing && product.controlInventario && product.lotes.length > 1) {
      setLotProduct(product);
      return;
    }
    setError("");
    setCart((current) => current.some((line) => line.product.id === product.id)
      ? current.map((line) => line.product.id === product.id ? { ...line, quantity: line.quantity + quantity } : line)
      : [...current, { product, quantity, lotId: lot?.id, discountMode: "MONTO", discountValue: 0 }]);
  }

  /** Aviso de la línea cuando su lote (o el producto) ya no tiene las unidades pedidas. */
  function lotShortage({ product, lotId, quantity }: CartLine) {
    if (!product.controlInventario) return "";
    const lot = product.lotes.find((item) => item.id === lotId);
    const available = lotId ? lot?.cantidad ?? 0 : product.disponible;
    if (quantity <= available) return "";
    return `Stock ${lotId ? `del lote ${lot?.numero ?? product.lote ?? ""}`.trim() : "del producto"} insuficiente: quedan ${available}`;
  }

  // Otra caja puede vender mientras el carrito está abierto: se vuelve a consultar el stock cada pocos segundos.
  const cartIds = cart.map((line) => line.product.id).join(",");
  const refreshCartStock = useCallback(async () => {
    if (!cartIds) return;
    const fresh = await fetchByIds(cartIds.split(",").map(Number)).catch(() => null);
    if (!fresh) return;
    setCart((current) => current.map((line) => {
      const product = fresh.find((item) => item.id === line.product.id);
      return product ? { ...line, product } : line;
    }));
    setProducts((current) => current.map((item) => fresh.find((product) => product.id === item.id) ?? item));
  // fetchByIds solo consulta; no depende del estado.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartIds]);
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) void refreshCartStock(); }, 10000);
    return () => window.clearInterval(timer);
  }, [refreshCartStock]);

  /** Aviso cuando lo que se va a cobrar sale de un lote vencido. */
  function expiredNotice({ product, lotId, quantity }: CartLine) {
    if (!product.controlInventario) return "";
    const lot = product.lotes.find((item) => item.id === lotId);
    if (lot) return loteVencido(lot) ? `LOTE ${lot.numero} VENCIDO` : "";
    // Sin lote elegido salen primero las unidades vigentes.
    const expired = product.lotes.filter(loteVencido).reduce((sum, item) => sum + item.cantidad, 0);
    return expired && quantity > product.disponible - expired ? "Incluye un lote VENCIDO" : "";
  }
  const lineNotice = (line: CartLine) => [expiredNotice(line), lotShortage(line)].filter(Boolean).join(" · ");

  function openPayment() {
    if (!cart.length) return;
    setError("");
    const short = cart.map((line) => [line.product.nombre, lotShortage(line)]).find(([, text]) => text);
    if (short) {
      setStockAlert(`${short[0]}: ${short[1]}.`);
      return;
    }
    setPaymentOpen(true);
  }

  function changeQuantity(productId: number, quantity: number) {
    quantity = Math.round(quantity * 1000) / 1000;
    const line = cart.find((item) => item.product.id === productId);
    if (line && quantity > 0) {
      if (!line.product.granel && !Number.isInteger(quantity)) {
        setError(`${line.product.nombre} solo se vende en unidades enteras.`);
        return;
      }
      const available = line.product.lotes.find((lot) => lot.id === line.lotId)?.cantidad ?? line.product.disponible;
      if (line.product.controlInventario && quantity > available) {
        const lot = line.product.lotes.find((item) => item.id === line.lotId);
        setStockAlert(lot
          ? `El stock del lote ${lot.numero} no es suficiente: solo hay ${available}.`
          : `No puedes agregar más de la existencia disponible (${available}).`);
        return;
      }
    }
    setError("");
    if (quantity <= 0 && cart.length === 1) setQuoteCustomer(null);
    setCart((current) =>
      quantity <= 0
        ? current.filter((line) => line.product.id !== productId)
        : current.map((line) => (line.product.id === productId ? { ...line, quantity } : line)),
    );
  }

  async function openAvailability(product: Product) {
    const requestId = ++availabilityRequestId.current;
    setAvailabilityProduct(product);
    setAvailability(null);
    setAvailabilityError("");
    setAvailabilityLoading(true);
    try {
      const response = await pedir(`/api/ventas/productos/${product.id}/disponibilidad`);
      if (!response) throw new Error("Sin internet: no se pueden consultar las sucursales.");
      const result = await response.json() as ProductAvailability & { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo consultar la disponibilidad.");
      if (requestId === availabilityRequestId.current) setAvailability(result);
    } catch (loadError) {
      if (requestId === availabilityRequestId.current) {
        setAvailabilityError(loadError instanceof Error ? loadError.message : "No se pudo consultar la disponibilidad.");
      }
    } finally {
      if (requestId === availabilityRequestId.current) setAvailabilityLoading(false);
    }
  }

  const productContextMenu = useRowContextMenu<Product>((product) => [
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
    {
      label: "Ver disponibilidad en sucursales",
      icon: <Store size={14} />,
      onSelect: () => { void openAvailability(product); },
    },
  ]);

  function newSale() {
    setQuoteCustomer(null);
    setCart([]);
    setDiscountValue("");
    setTicket(null);
    setError("");
    setPaymentOpen(false);
    searchInput.current?.focus();
  }

  async function finishSale(payment: PaymentResult) {
    // Enter o clic repetido mientras se está cobrando.
    if (sellingRef.current) return;
    sellingRef.current = true;
    setError("");
    setSelling(true);
    try {
      const requestId = chargeId(JSON.stringify([
        cart.map((line) => [line.product.id, line.quantity, line.lotId ?? 0, line.discountMode, line.discountValue]),
        payment.customerId,
        payment.customerName,
        discountMode,
        Number(discountValue) || 0,
      ]));
      if (sinRed() && (await leerCatalogo())?.cajaCerrada) throw new Error("No hay caja abierta.");
      const method =
        payment.cash > 0 && payment.qr > 0
          ? "MIXTO"
          : payment.qr > 0
            ? "TRANSFERENCIA"
            : "EFECTIVO";
      const items = cart.map(({ product, quantity, lotId, discountMode, discountValue }) => ({
        productId: product.id,
        quantity,
        ...(lotId ? { lotId } : {}),
        discountMode: salesConfiguration.productDiscountEnabled ? discountMode : "MONTO",
        discountValue: salesConfiguration.productDiscountEnabled ? discountValue : 0,
      }));
      const response = await fetch("/api/ventas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId,
          items,
          total,
          customerDocument: payment.customerDocument,
          documentType: payment.documentType,
          customerId: payment.customerId,
          customerName: payment.customerName,
          method,
          paid: Math.round((payment.cash + payment.qr) * 100) / 100,
          cashAmount: payment.cash,
          qrAmount: payment.qr,
          cashUsd: payment.cashUsd,
          qrUsd: payment.qrUsd,
          exchangeRate: salesConfiguration.exchangeRate,
          discountMode,
          discountValue: Number(discountValue) || 0,
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        offline?: boolean;
        sale?: { id: number; fecha: string; total: number; cambio: number };
      };
      if (!response.ok || (!result.sale && !result.offline)) throw new Error(result.error || "No se pudo registrar la venta.");
      window.localStorage.removeItem(chargeKey);
      // Que no se pueda vender dos veces lo mismo mientras no hay internet.
      await descontarStock(items);
      if (result.sale) {
        setTicket({ id: result.sale.id, change: result.sale.cambio });
      } else {
        const html = await ticketProvisionalHtml({
          nombreCliente: payment.customerName || "Consumidor final",
          nitCi: payment.customerDocument || null,
          metodoPago: method,
          montoTotal: total,
          detalles: cart.map((line) => {
            const gross = Math.round(line.product.precioVenta * 100 * line.quantity) / 100;
            const discount = !salesConfiguration.productDiscountEnabled
              ? 0
              : line.discountMode === "PORCENTAJE"
                ? gross * Math.min(line.discountValue, 100) / 100
                : Math.min(line.discountValue, gross);
            return {
              cantidad: line.quantity,
              precioUnitario: line.product.precioVenta,
              subtotal: Math.round((gross - discount) * 100) / 100,
              esBonificacion: false,
              producto: { nombre: line.product.nombre, codigo: line.product.codigo },
              lote: null,
            };
          }),
        }, salesConfiguration.company);
        setTicket({ id: 0, change: Math.max(0, Math.round((payment.cash + payment.qr - total) * 100) / 100), html });
      }
      setPaymentOpen(false);
      setQuoteCustomer(null);
      setCart([]);
      setDiscountValue("");
      await loadProducts("");
    } catch (saleError) {
      setError(saleError instanceof Error ? saleError.message : "No se pudo registrar la venta.");
    } finally {
      releaseCharge();
      sellingRef.current = false;
      setSelling(false);
    }
  }

  return (
    <div className="pos-screen flex h-[calc(100vh-148px)] min-h-[620px] flex-col overflow-hidden max-lg:h-auto max-lg:min-h-[760px] rounded-lg border border-slate-200 bg-white shadow-sm">
      {!conectado && (
        <p role="status" className="border-b border-amber-200 bg-amber-50 px-3 py-1 text-[11px] text-amber-800">
          {hora ? `Sin internet: datos de las ${hora}` : "Sin internet"}
        </p>
      )}
      {touchLayout !== "desktop" ? (
        <TouchPos
          products={filteredProducts}
          cart={cart}
          loading={loading}
          error={error}
          cashClosed={cashClosed}
          searchColumn={searchColumn}
          onSearchColumnChange={setSearchColumn}
          query={query}
          onQueryChange={setQuery}
          onSearch={searchProducts}
          barcode={barcodeQuery}
          barcodeRef={barcodeInput}
          onBarcodeChange={setBarcodeQuery}
          onBarcodeSubmit={() => void addBarcodeProduct(barcodeQuery)}
          defaultQuantity={defaultQuantity}
          onDefaultQuantityChange={setDefaultQuantity}
          onAdd={(product) => addToCart(product)}
          onProductActions={(event, product) => productContextMenu.openContextMenu(event, product)}
          onQuantityChange={changeQuantity}
          onLineDiscountChange={(productId, patch) => setCart((current) => current.map((line) => line.product.id === productId ? { ...line, ...patch } : line))}
          lineTotal={(line) => detailColumns.find((column) => column.id === "subtotal")?.render(line)}
          productDiscountEnabled={salesConfiguration.productDiscountEnabled}
          purchasePriceEnabled={salesConfiguration.purchasePriceEnabled}
          discountMode={discountMode}
          onDiscountModeChange={setDiscountMode}
          discountValue={discountValue}
          onDiscountValueChange={setDiscountValue}
          quantityTotal={quantityTotal}
          subtotal={subtotal}
          total={total}
          onNewSale={newSale}
          onCheckout={openPayment}
          lineWarning={lineNotice}
        />
      ) : (
      <>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2">
        <select
          value={searchColumn}
          onChange={(event) => setSearchColumn(event.target.value)}
          aria-label="Buscar en"
          className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs outline-none focus:border-[var(--orbix-brand)]"
        >
          <option value="">Todos los productos</option>
          <option value="codigo">Código</option>
          <option value="nombre_comercial">Nombre Comercial</option>
          <option value="nombre_generico">Nombre Genérico</option>
          <option value="presentacion">Presentación</option>
          <option value="marca">Marca</option>
        </select>
        <form onSubmit={searchProducts} className="relative w-[220px]">
          <input
            ref={searchInput}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedCatalogProduct(null);
            }}
            placeholder="Buscar producto..."
            className="h-9 w-full rounded-md border border-slate-200 pl-3 pr-9 text-xs outline-none focus:border-[var(--orbix-brand)]"
          />
          <button aria-label="Buscar producto" className="absolute right-2 top-2 text-slate-400"><Search size={18} /></button>
        </form>
        <input
          value={resultFilter}
          onChange={(event) => setResultFilter(event.target.value)}
          placeholder="Filtrar resultados..."
          title="Filtra dentro de los resultados ya cargados (sin nueva búsqueda al servidor)"
          className="h-9 w-[200px] rounded-md border border-blue-300 bg-blue-50 px-3 text-xs outline-none"
        />
        <div className="relative w-[200px]">
          <input
            ref={barcodeInput}
            value={barcodeQuery}
            onChange={(event) => setBarcodeQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void addBarcodeProduct(barcodeQuery);
              }
            }}
            placeholder="Código de barras... (F9)"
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
      {cashClosed && (
        <p className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-[13px] font-semibold text-amber-700">
          No hay caja abierta. Abra una sesión en Caja y Arqueo antes de realizar ventas.
        </p>
      )}

      <section className="flex min-h-0 flex-[1.1] flex-col max-lg:h-[340px] max-lg:flex-none">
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
          onRowClick={setSelectedCatalogProduct}
          onRowDoubleClick={(product) => addToCart(product)}
          onRowContextMenu={(event, product) => {
            setSelectedCatalogProduct(product);
            productContextMenu.openContextMenu(event, product);
          }}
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
          emptyMessage="Carrito vacío. Agregue productos del catálogo haciendo doble clic."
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
          <button type="button" className="h-10 rounded-md border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Guardar</button>
        </div>
        <button
          onClick={openPayment}
          disabled={cart.length === 0}
          className="flex h-11 items-center gap-2 rounded-md bg-[var(--orbix-brand)] px-8 text-sm font-bold text-white disabled:opacity-50"
        >
          <Banknote size={18} /> Cobrar
        </button>
      </div>
      </>
      )}

      {paymentOpen && (
        <PaymentDialog
          initialDocument={quoteCustomer?.nit}
          initialName={quoteCustomer?.name}
          total={total}
          exchangeRate={salesConfiguration.exchangeRate}
          selling={selling}
          error={error}
          onCancel={() => setPaymentOpen(false)}
          onConfirm={(payment) => void finishSale(payment)}
        />
      )}
      {ticket && <TicketDialog ticket={ticket} onClose={newSale} />}
      {stockAlert && (
        <ModalDialog title="Stock insuficiente" description="Existencia del producto en esta sucursal." onClose={() => setStockAlert("")}>
          <p className="text-sm text-slate-700">{stockAlert}</p>
          <div className="mt-4 flex justify-end">
            <button type="button" onClick={() => setStockAlert("")} className="h-9 rounded-md bg-rose-600 px-4 text-sm font-semibold text-white">Aceptar</button>
          </div>
        </ModalDialog>
      )}
      {lotProduct && (
        <ModalDialog title="Seleccionar Lote" description={lotProduct.nombre} onClose={() => setLotProduct(null)}>
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-100 text-xs">
              <tr><th className="p-2">Lote</th><th className="p-2">Vencimiento</th><th className="p-2">Días</th><th className="p-2">Cantidad</th></tr>
            </thead>
            <tbody>
              {lotProduct.lotes.map((lot) => {
                const days = lot.vence ? daysUntil(lot.vence) : null;
                const expired = loteVencido(lot);
                const blocked = expired && !salesConfiguration.sellExpired;
                return (
                  <tr
                    key={lot.id}
                    aria-disabled={blocked}
                    onClick={() => {
                      if (blocked) { setStockAlert("Ese lote está vencido y no se puede vender."); return; }
                      setLotProduct(null);
                      addToCart(lotProduct, defaultQuantity, lot);
                    }}
                    className={`border-b border-slate-100 ${blocked ? "cursor-not-allowed bg-rose-50" : `cursor-pointer hover:bg-[var(--orbix-brand-soft)] ${expired ? "bg-rose-50" : ""}`}`}
                  >
                    <td className="p-2">{lot.numero}</td>
                    <td className="p-2">{lot.vence ?? "-"}</td>
                    <td className={`p-2 font-semibold ${expired ? "text-rose-600" : days !== null && days <= 90 ? "text-amber-600" : "text-emerald-600"}`}>
                      {days === null ? "-" : expired ? `${days} días (VENCIDO)` : `${days} días`}
                    </td>
                    <td className="p-2">{lot.cantidad}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="mt-4 flex justify-end">
            <button type="button" onClick={() => setLotProduct(null)} className="h-9 rounded-md border border-slate-300 px-4 text-sm font-semibold">Cancelar</button>
          </div>
        </ModalDialog>
      )}
      {productContextMenu.contextMenu}
      {editingProductId !== null && (
        <ProductEditDialogLauncher
          productId={editingProductId}
          onClose={() => {
            setEditingProductId(null);
            void loadProducts(query.trim());
          }}
        />
      )}
      {detailsProduct && (
        <ProductDetailsDialog
          name={detailsProduct.nombre}
          description="Datos del producto en el catálogo de ventas."
          onClose={() => setDetailsProduct(null)}
          fields={[
            { label: "Código", value: detailsProduct.codigo ?? "—" },
            { label: "Código de barras", value: detailsProduct.codigoBarras ?? "—" },
            { label: "Nombre genérico", value: detailsProduct.nombreGenerico ?? "—" },
            { label: "Presentación", value: detailsProduct.presentacion ?? "—" },
            { label: "Marca", value: detailsProduct.marca ?? "—" },
            { label: "Categoría", value: detailsProduct.categoria ?? "—" },
            { label: "Precio de venta", value: money.format(detailsProduct.precioVenta) },
            { label: "Stock en esta sucursal", value: detailsProduct.controlInventario ? String(detailsProduct.disponible) : "Sin control de inventario" },
            { label: "Ubicación", value: detailsProduct.ubicacion ?? "—" },
            { label: "Vencimiento próximo", value: detailsProduct.vencimiento ?? "—" },
            { label: "Lote", value: detailsProduct.lote },
          ]}
        />
      )}
      {availabilityProduct && (
        <ModalDialog
          title={availability?.producto.nombre ?? `Disponibilidad: ${availabilityProduct.nombre}`}
          description={availability
            ? `Precio general ${money.format(availability.producto.precioVenta)} · Stock total ${availability.stockTotal.toLocaleString("es-BO")}. Los precios por ubicación no están diferenciados en ORBIX.`
            : "Existencias y lotes en las sucursales a las que tienes acceso."}
          size="lg"
          scrollable
          onClose={() => {
            availabilityRequestId.current += 1;
            setAvailabilityProduct(null);
            setAvailability(null);
            setAvailabilityLoading(false);
            setAvailabilityError("");
          }}
        >
          {availabilityLoading ? (
            <p className="text-sm text-slate-500">Consultando sucursales…</p>
          ) : availabilityError ? (
            <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {availabilityError}
            </p>
          ) : availability ? (
            <div className="space-y-3">
              {availability.ubicaciones.map((location) => (
                <section key={location.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-semibold text-slate-800">
                      {location.nombre}
                      {location.tipo === "ALMACEN" ? <span className="ml-2 text-[10px] font-medium text-amber-700">Almacén</span> : null}
                    </p>
                    <p className="text-sm font-semibold tabular-nums text-emerald-800">
                      {location.disponible.toLocaleString("es-BO")} disponible
                    </p>
                  </div>
                  {location.lotes.length > 0 ? (
                    <ul className="mt-2 divide-y divide-slate-100 text-xs text-slate-600">
                      {location.lotes.map((lot) => (
                        <li key={lot.id} className="flex items-center justify-between gap-2 py-1.5">
                          <span className="flex items-center gap-1"><MapPin size={12} /> Lote {lot.numero}</span>
                          <span>{lot.cantidad.toLocaleString("es-BO")} · vence {lot.vence ?? "sin fecha"}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-xs text-slate-500">Sin lotes con existencia.</p>
                  )}
                </section>
              ))}
              {availability.ubicaciones.length === 0 && (
                <p className="text-sm text-slate-500">No tienes sucursales disponibles para consultar.</p>
              )}
            </div>
          ) : null}
        </ModalDialog>
      )}
    </div>
  );
}
