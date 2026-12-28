"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronUp, CreditCard, FileText, MoreHorizontal, Pause, Printer, Receipt, Save, X } from "lucide-react";
import { ChevronDown, Minus, PackagePlus, Plus } from "lucide-react";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { BranchViewSelect } from "@/components/branch-view-select";
import { ModalDialog } from "@/components/modal-dialog";
import { PrintPreview } from "@/components/print-preview";
import {
  convertCurrencyAmount,
  isPurchaseCurrency,
  isValidPurchaseExchangeRate,
  type PurchaseCurrency,
} from "@/lib/purchase-currency";
import { LotModal } from "./lot-modal";
import { PurchasePanel } from "./purchase-panel";
import { purchasePrintHtml, type PrintPurchase } from "./purchase-print";
import {
  isActivePurchase,
  isShippingPending,
  isWithinEditWindow,
  type Line,
  type OrderSummary,
  type Product,
  type PurchaseSummary,
  type Supplier,
} from "./purchase-types";

type PageData = {
  company: string;
  selectedBranchId: number | null;
  consolidated?: boolean;
  branches: Array<{ id: number; nombre: string }>;
  suppliers: Supplier[];
  products: Product[];
  purchases: PurchaseSummary[];
};

type PurchaseDetail = {
  id: number;
  idProveedor: number | null;
  nitProveedor: string | null;
  razonSocial: string | null;
  nroFactura: string | null;
  fechaFactura: string | null;
  codigoAutorizacion: string | null;
  nroDuiDim: string | null;
  glosa: string | null;
  codigoControl: string | null;
  conFactura: boolean | null;
  nroDocProveedor: string | null;
  descuento: number;
  giftCard: number;
  moneda: string;
  tipoCambio: number;
  detalles: Array<{
    quantity: number;
    unitCost: number;
    salePrice: number;
    product: { id: number; codigo: string | null; codigoBarras: string | null; nombre: string; marca: string | null };
    lote: { number: string; expiryDate: string | null } | null;
  }>;
};

const draftKey = "orbix_compra_temporal";

function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());
}

const emptyForm = () => ({
  supplierId: null as number | null,
  // Pedido que se está recibiendo: al guardar la compra deja de estar pendiente.
  orderId: null as number | null,
  // Nombre y NIT del proveedor elegido: si el usuario los cambia, se deja de usar su id.
  pickedName: "",
  pickedNit: "",
  nit: "",
  name: "",
  invoiceChecked: false,
  invoiceNumber: "",
  invoiceDate: today(),
  authorizationCode: "",
  customsDocument: "0",
  supplierDocument: "",
  observation: "",
  controlCode: "0",
  discount: "0.00",
  giftCard: "0.00",
});

const round = (value: number) => Math.round(value * 100) / 100;
const underline = "h-7 border-0 border-b border-slate-400 bg-transparent px-2 text-sm outline-none focus:border-[var(--orbix-brand)]";
const star = <span className="text-red-600">*</span>;
const cellInput = "h-7 w-20 rounded border border-slate-400 px-1.5 text-right text-xs font-semibold";

export default function PurchasesPage() {
  const touchLayout = useTouchLayout();
  const [data, setData] = useState<PageData>({ company: "ORBIX", selectedBranchId: null, branches: [], suppliers: [], products: [], purchases: [] });
  const [form, setForm] = useState(emptyForm);
  const [lines, setLines] = useState<Line[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [currency, setCurrency] = useState<PurchaseCurrency>("BOB");
  const [exchangeRate, setExchangeRate] = useState("6.96");
  const [panelVisible, setPanelVisible] = useState(false);
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [formVisible, setFormVisible] = useState(true);
  const [barcode, setBarcode] = useState("");
  const [lotIndex, setLotIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");
  const [view, setView] = useState("");
  const [draftActive, setDraftActive] = useState(false);
  const [draftBanner, setDraftBanner] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const [printing, setPrinting] = useState<PrintPurchase | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<{ id: number; message: string } | null>(null);
  const [cancelCode, setCancelCode] = useState("");
  const [cancelError, setCancelError] = useState("");
  const barcodeRef = useRef<HTMLInputElement>(null);
  const collapsedForMobile = useRef(false);

  useEffect(() => {
    // En móvil el formulario del proveedor empieza plegado (se abre desde su encabezado).
    if (touchLayout === "mobile" && !collapsedForMobile.current) {
      collapsedForMobile.current = true;
      setFormVisible(false);
    }
  }, [touchLayout]);

  const rate = Number(exchangeRate);
  const subtotal = round(lines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0));
  const discount = Number(form.discount) || 0;
  const giftCard = Number(form.giftCard) || 0;
  const total = round(Math.max(0, subtotal - discount - giftCard));
  const dollars = currency === "USD" ? total : total / (rate || 6.96);
  const currencyLabel = currency === "USD" ? "USD" : "Bs";

  const field = (key: keyof ReturnType<typeof emptyForm>) => ({
    value: form[key] as string,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setForm((current) => ({ ...current, [key]: event.target.value })),
  });

  async function load(branch = view) {
    try {
      const response = await fetch(`/api/compras?branch=${branch}`, { cache: "no-store" });
      const result = (await response.json()) as PageData & { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo cargar el módulo de compras.");
      setData(result);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "No se pudo cargar el módulo de compras.");
    }
  }

  async function loadOrders() {
    const response = await fetch("/api/pedidos", { cache: "no-store" });
    const result = (await response.json()) as { orders?: OrderSummary[] };
    setOrders((result.orders ?? []).filter((order) => order.estado === "PENDIENTE"));
  }

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 4000);
  }

  useEffect(() => {
    // Carga inicial y borrador guardado (7 días, como CHAVIX).
    const timer = window.setTimeout(() => {
      void load();
      try {
        const draft = JSON.parse(window.localStorage.getItem(draftKey) ?? "null") as
          | { form: ReturnType<typeof emptyForm>; lines: Line[]; editingId: number | null; currency: PurchaseCurrency; exchangeRate: string; ts: number }
          | null;
        if (draft && Date.now() - draft.ts < 7 * 24 * 3600 * 1000 && draft.lines.length) {
          setForm(draft.form);
          setLines(draft.lines);
          setEditingId(draft.editingId);
          setCurrency(draft.currency);
          setExchangeRate(draft.exchangeRate);
          setDraftBanner(true);
          setDraftActive(true);
        } else if (draft) {
          window.localStorage.removeItem(draftKey);
        }
      } catch {
        window.localStorage.removeItem(draftKey);
      }
      setDraftReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!draftReady || lines.length === 0) return;
    window.localStorage.setItem(draftKey, JSON.stringify({ form, lines, editingId, currency, exchangeRate, ts: Date.now() }));
  }, [draftReady, form, lines, editingId, currency, exchangeRate]);

  useEffect(() => {
    function focusBarcode(event: KeyboardEvent) {
      if (event.key === "F9") {
        event.preventDefault();
        barcodeRef.current?.focus();
      }
    }
    window.addEventListener("keydown", focusBarcode);
    return () => window.removeEventListener("keydown", focusBarcode);
  }, []);

  const fromBob = (value: number) =>
    currency === "USD" && isValidPurchaseExchangeRate(rate) ? convertCurrencyAmount(value, "BOB", "USD", rate) : value;

  function addProduct(product: Product) {
    setLines((current) => {
      const index = current.findIndex((line) => line.productId === product.id);
      if (index >= 0) {
        return current.map((line, position) =>
          position === index
            ? { ...line, quantity: line.quantity + 1, lots: line.lots.map((lot, i) => (i === 0 ? { ...lot, quantity: lot.quantity + 1 } : lot)) }
            : line,
        );
      }
      return [...current, {
        productId: product.id,
        name: product.nombre,
        brand: product.marca ?? "",
        barcode: product.codigoBarras || product.codigo || "",
        quantity: 1,
        unitCost: fromBob(product.precioCompra),
        salePrice: product.precioVenta,
        lots: [],
      }];
    });
  }

  function addByBarcode() {
    const code = barcode.trim().toLocaleLowerCase("es");
    if (!code) return;
    const product = data.products.find((item) =>
      [item.codigoBarras, item.codigo].some((value) => value?.trim().toLocaleLowerCase("es") === code));
    if (product) addProduct(product);
    else window.alert("Producto no encontrado");
    setBarcode("");
  }

  const updateLine = (index: number, patch: Partial<Line>) =>
    setLines((current) => current.map((line, position) => (position === index ? { ...line, ...patch } : line)));

  function changeQuantity(index: number, value: string) {
    const quantity = Math.max(1, Math.trunc(Number(value)) || 1);
    const line = lines[index];
    updateLine(index, { quantity, lots: line.lots.length === 1 ? [{ ...line.lots[0], quantity }] : line.lots });
  }

  function openLots(index: number) {
    if (lines[index].lots.length === 0) {
      updateLine(index, { lots: [{ number: "", expiryDate: "", quantity: lines[index].quantity }] });
    }
    setLotIndex(index);
  }

  function changeCurrency(next: PurchaseCurrency) {
    if (next === currency) return;
    if (!isValidPurchaseExchangeRate(rate)) {
      window.alert("Ingresa un tipo de cambio válido antes de cambiar la moneda.");
      return;
    }
    const convert = (value: number) => convertCurrencyAmount(value, currency, next, rate);
    setLines((current) => current.map((line) => ({ ...line, unitCost: convert(line.unitCost) })));
    setForm((current) => ({
      ...current,
      discount: convert(Number(current.discount) || 0).toFixed(2),
      giftCard: convert(Number(current.giftCard) || 0).toFixed(2),
    }));
    setCurrency(next);
  }

  function newPurchase() {
    window.localStorage.removeItem(draftKey);
    // El T.C. de la compra editada no pasa a la compra nueva.
    if (editingId) setExchangeRate("6.96");
    setForm(emptyForm());
    setLines([]);
    setEditingId(null);
    setCurrency("BOB");
    setLotIndex(null);
    setDraftActive(false);
    setDraftBanner(false);
  }

  function pause() {
    if (lines.length) {
      window.localStorage.setItem(draftKey, JSON.stringify({ form, lines, editingId, currency, exchangeRate, ts: Date.now() }));
    }
    setDraftActive(true);
    notify("Compra pausada y guardada como borrador. Puedes salir con seguridad.");
  }

  function print() {
    if (!lines.length) {
      window.alert("No hay artículos en la compra.");
      return;
    }
    setPrinting({
      company: data.company,
      nit: form.nit,
      supplier: form.name,
      invoiceNumber: form.invoiceNumber,
      invoiceDate: form.invoiceDate,
      discount,
      total,
      observation: form.observation,
      lines,
    });
  }

  async function save() {
    if (lines.length === 0) return window.alert("Agrega al menos un artículo.");
    if (!form.invoiceDate) return window.alert("La fecha de factura es requerida.");
    if (total <= 0) return window.alert("El total debe ser mayor a 0.");
    if (!isValidPurchaseExchangeRate(rate)) return window.alert("Ingresa un tipo de cambio válido entre 0.01 y 10,000.");

    const lotErrors: string[] = [];
    const items = lines.map((line) => {
      let inLots = 0;
      let withoutLot = 0;
      const lots = line.lots.filter((lot, index) => {
        const number = lot.number.trim();
        if (number && lot.expiryDate) {
          inLots += lot.quantity;
          return true;
        }
        if (!number && !lot.expiryDate) {
          withoutLot += lot.quantity;
          inLots += lot.quantity;
        } else {
          lotErrors.push(`${line.name}, lote ${index + 1}: ${number ? "falta la fecha de vencimiento." : "falta el número de lote."}`);
        }
        return false;
      });
      withoutLot += Math.max(0, line.quantity - inLots);
      if (withoutLot > 0) lotErrors.push(`${line.name}: ${withoutLot} unidad(es) sin lote. Registre número de lote y vencimiento.`);
      return {
        productId: line.productId,
        quantity: lots.reduce((sum, lot) => sum + lot.quantity, 0),
        unitCost: line.unitCost,
        salePrice: line.salePrice,
        lots,
      };
    });
    if (lotErrors.length) {
      return window.alert(`Revise los lotes. Cada producto debe entrar con número de lote Y fecha de vencimiento:\n\n${lotErrors.join("\n")}`);
    }

    // Lo escrito en pantalla manda sobre el proveedor elegido antes.
    const samePicked = form.supplierId && form.name.trim() === form.pickedName && form.nit.trim() === form.pickedNit;
    setSaving(true);
    try {
      const response = await fetch(editingId ? `/api/compras/${editingId}` : "/api/compras", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId: data.selectedBranchId,
          supplierId: samePicked ? form.supplierId : null,
          orderId: editingId ? null : form.orderId,
          supplierNit: form.nit,
          supplierName: form.name,
          invoiceNumber: form.invoiceNumber,
          invoiceDate: form.invoiceDate,
          authorizationCode: form.authorizationCode,
          customsDocument: form.customsDocument,
          withInvoice: form.invoiceChecked,
          supplierDocumentNumber: form.supplierDocument,
          observation: form.observation,
          controlCode: form.controlCode,
          discount: round(discount),
          giftCard: round(giftCard),
          currency,
          exchangeRate: rate,
          items,
        }),
      });
      const result = (await response.json()) as { error?: string; message?: string; offline?: boolean; supplierCreated?: boolean; purchase?: { id: number } };
      if (response.ok && result.offline) {
        notify(result.message ?? "");
        newPurchase();
        return;
      }
      if (!response.ok || !result.purchase) throw new Error(result.error || "Error desconocido al guardar");
      let message = editingId
        ? `Compra actualizada correctamente. ID: ${result.purchase.id}`
        : `Compra registrada correctamente. ID: ${result.purchase.id}`;
      if (result.supplierCreated) message += " — Proveedor creado en PROVEEDORES";
      notify(message);
      newPurchase();
      await load();
    } catch (error) {
      window.alert(`Error al guardar la compra:\n${error instanceof Error ? error.message : "Error desconocido"}`);
    } finally {
      setSaving(false);
    }
  }

  async function editPurchase(purchase: PurchaseSummary) {
    if (!isActivePurchase(purchase)) return window.alert("Esta compra está anulada y solo se puede consultar desde el historial.");
    if (!isShippingPending(purchase)) return window.alert("El estado de envío al SIAT ya cambió; no se puede editar localmente.");
    if (!isWithinEditWindow(purchase)) {
      return window.alert("Esta compra ya tiene más de 24 horas.\n\nNo se puede editar compras después de 24 horas de su creación.\n\nSolo puedes ver sus detalles.");
    }
    const response = await fetch(`/api/compras/${purchase.id}`, { cache: "no-store" });
    const result = (await response.json()) as { purchase?: PurchaseDetail; error?: string };
    if (!response.ok || !result.purchase) return window.alert(result.error || "No se pudo abrir la compra.");
    const detail = result.purchase;
    const purchaseCurrency: PurchaseCurrency = detail.moneda === "USD" ? "USD" : "BOB";
    const purchaseRate = isValidPurchaseExchangeRate(detail.tipoCambio) ? detail.tipoCambio : 1;
    const convert = (value: number) => convertCurrencyAmount(value, "BOB", purchaseCurrency, purchaseRate);
    setCurrency(purchaseCurrency);
    // El tipo de cambio guardado vuelve a la pantalla (1 = compra antigua en Bs sin tipo de cambio).
    if (purchaseCurrency === "USD" || purchaseRate !== 1) setExchangeRate(purchaseRate.toFixed(2));
    setForm({
      ...emptyForm(),
      supplierId: detail.idProveedor,
      pickedName: detail.razonSocial ?? "",
      pickedNit: detail.nitProveedor ?? "",
      nit: detail.nitProveedor ?? "",
      name: detail.razonSocial ?? "",
      invoiceNumber: detail.nroFactura ?? "",
      invoiceDate: detail.fechaFactura?.slice(0, 10) ?? today(),
      authorizationCode: detail.codigoAutorizacion ?? "",
      customsDocument: detail.nroDuiDim ?? "0",
      invoiceChecked: detail.conFactura ?? false,
      supplierDocument: detail.nroDocProveedor ?? "",
      observation: detail.glosa ?? "",
      controlCode: detail.codigoControl ?? "0",
      discount: convert(detail.descuento).toFixed(2),
      giftCard: convert(detail.giftCard).toFixed(2),
    });
    setLines(detail.detalles.map((item) => ({
      productId: item.product.id,
      name: item.product.nombre,
      brand: item.product.marca ?? "",
      barcode: item.product.codigoBarras || item.product.codigo || "",
      quantity: item.quantity,
      unitCost: convert(item.unitCost),
      salePrice: item.salePrice,
      lots: item.lote ? [{ number: item.lote.number, expiryDate: item.lote.expiryDate ?? "", quantity: item.quantity }] : [],
    })));
    setEditingId(detail.id);
  }

  async function requestCancel(purchase: PurchaseSummary) {
    if (!window.confirm(`¿Solicitar anulación de la compra #${purchase.id}? Se enviará un código de 6 dígitos por correo. El sistema verificará el stock antes de aplicar cambios.`)) return;
    const response = await fetch(`/api/compras/${purchase.id}`, { method: "POST" });
    const result = (await response.json()) as { success?: boolean; message?: string; error?: string };
    if (!response.ok || !result.success) return window.alert(result.error || "No se pudo enviar el código.");
    setCancelCode("");
    setCancelError("");
    setCancelling({ id: purchase.id, message: `${result.message ?? "Código enviado por correo."} Ingresa aquí el código recibido para confirmar la anulación.` });
  }

  async function confirmCancel() {
    if (!cancelling) return;
    if (!/^\d{6}$/.test(cancelCode)) return setCancelError("Escribe los 6 dígitos que recibiste por correo.");
    const response = await fetch(`/api/compras/${cancelling.id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: cancelCode }),
    });
    const result = (await response.json()) as { success?: boolean; error?: string };
    if (!response.ok || !result.success) return setCancelError(result.error || "No se pudo anular la compra.");
    setCancelling(null);
    notify(`Compra #${cancelling.id} anulada.`);
    await load();
  }

  function pickOrder(order: OrderSummary) {
    setForm((current) => ({ ...current, orderId: order.id, name: order.proveedor === "Sin proveedor" ? "" : order.proveedor }));
    // Solo lo que todavía no llegó del pedido.
    const missing = order.detalles
      .map((detail) => ({ ...detail, cantidad: detail.pendiente ?? detail.cantidad }))
      .filter((detail) => detail.cantidad > 0);
    setLines(missing.map((detail) => {
      const product = data.products.find((item) => item.id === detail.idProducto);
      return {
        productId: detail.idProducto,
        name: product?.nombre ?? detail.producto,
        brand: product?.marca ?? "",
        barcode: product?.codigoBarras || product?.codigo || "",
        quantity: detail.cantidad,
        unitCost: fromBob(detail.precioUnitario),
        salePrice: product?.precioVenta ?? 0,
        lots: [],
      };
    }));
    setEditingId(null);
  }

  function pickSupplier(supplier: Supplier) {
    const nit = supplier.numeroDocumento ?? "";
    setForm((current) => ({
      ...current,
      supplierId: supplier.id,
      pickedName: supplier.nombreFiscal,
      pickedNit: nit,
      nit,
      name: supplier.nombreFiscal,
      supplierDocument: nit,
    }));
  }

  const viewValue = view || (data.consolidated ? "todas" : String(data.selectedBranchId ?? ""));
  const activeBranchName = data.branches.find((branch) => branch.id === data.selectedBranchId)?.nombre ?? "la sucursal activa";

  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      {touchLayout === "desktop" && (
      <div className="flex flex-wrap items-center gap-2">
        <BranchViewSelect branches={data.branches} value={viewValue} onChange={(value) => { setView(value); void load(value); }} />
        {viewValue !== String(data.selectedBranchId ?? "") && (
          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs text-amber-800">Solo lectura · lo que registres se guarda en {activeBranchName}</span>
        )}
      </div>
      )}
    <div className="gc-reg flex h-[calc(100vh-156px)] min-h-[520px] overflow-hidden border border-slate-200 bg-white">
      <div className="gc-reg-main flex min-w-0 flex-1 flex-col overflow-y-auto">
        <div className="gc-reg-bar flex shrink-0 flex-wrap items-center justify-end gap-3 bg-[var(--orbix-brand)] px-4 py-1.5 text-sm text-white">
          <button type="button" role="switch" aria-checked={panelVisible} onClick={() => setPanelVisible((visible) => !visible)} className="flex items-center gap-1.5">
            {panelVisible ? "Ocultar panel" : "Mostrar panel"}
            <span className={`relative inline-block h-5 w-9 rounded-full ${panelVisible ? "bg-white" : "bg-white/30"}`}>
              <span className={`absolute top-0.5 size-4 rounded-full shadow ${panelVisible ? "left-[18px] bg-[var(--orbix-brand)]" : "left-0.5 bg-white"}`} />
            </span>
          </button>
          <div className="relative">
            <button type="button" aria-label="Opciones" title="Opciones" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)} className="grid size-7 place-items-center"><MoreHorizontal size={20} /></button>
            {menuOpen && (
              <div className="absolute right-0 top-full z-40 min-w-44 overflow-hidden rounded-md border border-slate-200 bg-white text-slate-700 shadow-lg">
                {[["Productos", "/productos"], ["Pedidos", "/compras/pedidos"], ["Proveedores", "/proveedores"]].map(([label, href]) => (
                  <Link key={href} href={href} className="block border-b border-slate-100 px-4 py-2.5 hover:bg-slate-50">{label}</Link>
                ))}
              </div>
            )}
          </div>
          <label className="flex items-center gap-1">
            Moneda
            <select value={currency} onChange={(event) => { if (isPurchaseCurrency(event.target.value)) changeCurrency(event.target.value); }} className="h-7 rounded border border-white/40 bg-[var(--orbix-brand)] px-1">
              <option value="BOB">Bs</option>
              <option value="USD">USD</option>
            </select>
          </label>
          <label className="flex items-center gap-1">
            T.C.: *
            <input aria-label="Tipo de cambio" type="number" step="0.01" value={exchangeRate} onChange={(event) => setExchangeRate(event.target.value)} className="h-7 w-16 rounded border border-white/40 bg-white/15 text-center" />
          </label>
          <button type="button" aria-label="Colapsar" title="Colapsar" onClick={() => setFormVisible((visible) => !visible)} className="rounded border border-white/30 bg-white/20 px-3 py-1"><ChevronUp size={14} /></button>
        </div>

        {touchLayout === "mobile" && (
          <button type="button" aria-expanded={formVisible} onClick={() => setFormVisible((visible) => !visible)} className="gc-sec">
            <span>Proveedor y factura{form.name ? ` · ${form.name}` : ""}</span>
            <ChevronDown size={18} className={formVisible ? "gc-rot" : ""} />
          </button>
        )}

        {formVisible && (
          <div className="gc-reg-form shrink-0 space-y-2 border-b border-slate-200 px-4 py-2.5 text-sm text-slate-600">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <label className="flex items-center gap-2 whitespace-nowrap">NIT Proveedor:<input {...field("nit")} maxLength={50} className={`${underline} w-36`} /></label>
              <label className="flex min-w-64 flex-1 items-center gap-2 whitespace-nowrap">Nombre Fiscal / Razón Social:<input {...field("name")} maxLength={200} className={`${underline} min-w-0 flex-1`} /></label>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <div className="flex items-center gap-2 whitespace-nowrap">
                Nro. de Factura:
                <input aria-label="Con factura" type="checkbox" checked={form.invoiceChecked} onChange={(event) => setForm((current) => ({ ...current, invoiceChecked: event.target.checked }))} />
                <input aria-label="Número de factura" {...field("invoiceNumber")} maxLength={100} className={`${underline} w-24`} />
              </div>
              <label className="flex items-center gap-2 whitespace-nowrap"><span>Fecha de Factura: {star}</span><input type="date" {...field("invoiceDate")} className="h-7 rounded border border-slate-300 px-2" /></label>
              <label className="flex min-w-60 flex-1 items-center gap-2 whitespace-nowrap">Código de Autorización:<input {...field("authorizationCode")} maxLength={100} className={`${underline} min-w-0 flex-1`} /></label>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <label className="flex items-center gap-2 whitespace-nowrap">Nro. DUI/DIM:<input {...field("customsDocument")} maxLength={100} className={`${underline} w-20`} /></label>
              <label className="flex items-center gap-2 whitespace-nowrap">Nro. Doc. Proveedor<input {...field("supplierDocument")} maxLength={100} className={`${underline} w-32`} /></label>
              <label className="flex min-w-60 flex-1 items-center gap-2 whitespace-nowrap">Glosa / Observación:<input {...field("observation")} maxLength={500} className={`${underline} min-w-0 flex-1`} /></label>
            </div>
          </div>
        )}

        {touchLayout !== "desktop" && (
          <div className="gc-products-head">
            <span className="gc-sec-title">Productos</span>
            <button type="button" onClick={() => setPanelVisible(true)} className="gc-add-products"><PackagePlus size={18} /> Agregar productos</button>
          </div>
        )}
        <div className="gc-reg-barcode flex shrink-0 items-center gap-2.5 border-b border-[var(--orbix-brand)] bg-[var(--orbix-brand-soft)] px-4 py-1.5">
          <input ref={barcodeRef} value={barcode} onChange={(event) => setBarcode(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") addByBarcode(); }} placeholder="Código de barras... (F9)" className="h-8 w-56 rounded border border-slate-300 bg-white px-2.5 text-sm" />
          <div className="h-6 flex-1 rounded bg-[var(--orbix-brand)]" />
        </div>

        <div className="gc-lines min-h-32 flex-1 overflow-auto">
          {lines.length === 0 ? (
            <p className="p-5 text-center text-sm text-slate-400">Sin artículos. Agrega productos desde el panel o por código de barras.</p>
          ) : (
            <table className="gc-lines-table w-full min-w-[840px] border-collapse text-sm">
              <thead className="sticky top-0 bg-[var(--orbix-brand)] text-white">
                <tr>
                  {["Nombre Comercial", "Marca", "Lote", "Cantidad", `P. Unit ${currencyLabel}`, `P. Total ${currencyLabel}`, "P. Venta Bs", "Vencimiento *", "Acciones"].map((header) => (
                    <th key={header} className="px-2 py-2 text-left font-bold">{header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => (
                  <tr key={`${line.productId}-${index}`} className="border-b border-slate-200 even:bg-slate-50">
                    <td className="px-2 py-2 font-semibold">{line.name}</td>
                    <td className="px-2 py-2">{line.brand || "—"}</td>
                    <td className="px-2 py-2 font-mono text-xs">{line.lots[0]?.number || "—"}</td>
                    <td className="px-2 py-2"><input aria-label={`Cantidad de ${line.name}`} type="number" min="1" step="1" value={line.quantity} onChange={(event) => changeQuantity(index, event.target.value)} className={`${cellInput} !w-16 text-center`} /></td>
                    <td className="px-2 py-2"><input aria-label={`Precio unitario de ${line.name}`} type="number" min="0" step="0.01" value={line.unitCost} onChange={(event) => updateLine(index, { unitCost: Math.max(0, round(Number(event.target.value) || 0)) })} className={cellInput} /></td>
                    <td className="px-2 py-2 text-right font-bold tabular-nums text-green-600">{(line.quantity * line.unitCost).toFixed(2)}</td>
                    <td className="px-2 py-2"><input aria-label={`Precio de venta de ${line.name}`} type="number" min="0" step="0.01" value={line.salePrice} onChange={(event) => updateLine(index, { salePrice: Math.max(0, round(Number(event.target.value) || 0)) })} className={cellInput} /></td>
                    <td className="px-2 py-2"><button type="button" title="Editar vencimiento y lotes" onClick={() => openLots(index)} className="w-24 rounded border border-blue-300 bg-blue-50 px-1.5 py-1 text-xs font-semibold text-blue-700">{line.lots[0]?.expiryDate || "SIN LOTE"}</button></td>
                    <td className="px-2 py-2 text-center"><button type="button" aria-label="Quitar artículo" title="Quitar artículo" onClick={() => setLines((current) => current.filter((_, position) => position !== index))} className="rounded bg-red-600 px-2.5 py-1 text-white"><X size={13} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {touchLayout !== "desktop" && lines.length > 0 && (
            <div className="gc-cards">
              {lines.map((line, index) => (
                <article key={`${line.productId}-${index}`} className="gc-card">
                  <header className="gc-card-head">
                    <div>
                      <strong>{line.name}</strong>
                      <span>{[line.brand, line.barcode].filter(Boolean).join(" · ") || "—"}</span>
                    </div>
                    <button type="button" aria-label="Quitar artículo" onClick={() => setLines((current) => current.filter((_, position) => position !== index))} className="gc-card-remove"><X size={18} /></button>
                  </header>
                  <div className="gc-card-grid">
                    <div className="gc-field">
                      <span>Cantidad</span>
                      <div className="gc-stepper">
                        <button type="button" aria-label={`Menos ${line.name}`} onClick={() => changeQuantity(index, String(line.quantity - 1))}><Minus size={16} /></button>
                        <input aria-label={`Cantidad de ${line.name}`} type="number" inputMode="numeric" min="1" step="1" value={line.quantity} onChange={(event) => changeQuantity(index, event.target.value)} />
                        <button type="button" aria-label={`Más ${line.name}`} onClick={() => changeQuantity(index, String(line.quantity + 1))}><Plus size={16} /></button>
                      </div>
                    </div>
                    <label className="gc-field">
                      <span>P. Unit {currencyLabel}</span>
                      <input aria-label={`Precio unitario de ${line.name}`} type="number" inputMode="decimal" min="0" step="0.01" value={line.unitCost} onChange={(event) => updateLine(index, { unitCost: Math.max(0, round(Number(event.target.value) || 0)) })} />
                    </label>
                    <label className="gc-field">
                      <span>P. Venta Bs</span>
                      <input aria-label={`Precio de venta de ${line.name}`} type="number" inputMode="decimal" min="0" step="0.01" value={line.salePrice} onChange={(event) => updateLine(index, { salePrice: Math.max(0, round(Number(event.target.value) || 0)) })} />
                    </label>
                    <div className="gc-field">
                      <span>P. Total {currencyLabel}</span>
                      <strong className="gc-card-total">{(line.quantity * line.unitCost).toFixed(2)}</strong>
                    </div>
                  </div>
                  <button type="button" onClick={() => openLots(index)} className="gc-lot-btn">Lote y vencimiento *: <strong>{line.lots[0]?.expiryDate || "SIN LOTE"}</strong></button>
                </article>
              ))}
            </div>
          )}
        </div>

        {touchLayout === "mobile" && <div className="gc-sec-static">Totales</div>}
        <div className="gc-totals flex shrink-0 justify-end gap-8 px-4 py-1.5 text-sm font-bold">
          <span>Total: {subtotal.toFixed(2)}</span>
          <span>Importe: {subtotal.toFixed(2)}</span>
        </div>
        <div className="gc-totals-form flex shrink-0 items-start justify-between border-t border-slate-200 px-4 py-1.5 text-sm text-slate-600">
          <label>Código de Control:<br /><input {...field("controlCode")} maxLength={100} className={`${underline} w-20`} /></label>
          <div className="flex flex-col items-end gap-1">
            <label className="flex items-center gap-2">
              <span className="font-semibold text-red-600">Descuento General</span>
              <input type="number" min="0" step="0.01" {...field("discount")} className="h-7 w-20 rounded border border-slate-300 px-1.5 text-right" />
              <span className="w-12 text-right">{discount.toFixed(2)}</span>
            </label>
            <label className="flex items-center gap-2">Gift Card:<input type="number" min="0" step="0.01" {...field("giftCard")} className="h-7 w-20 rounded border border-slate-300 px-1.5 text-right" /></label>
          </div>
        </div>
        <div className="gc-totals-sum flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-2 text-sm">
          <div className="flex gap-5">
            <span>Cantidad: <strong>{lines.reduce((sum, line) => sum + line.quantity, 0).toFixed(2)}</strong></span>
            <span>Saldo: <strong className="text-red-600">0.00</strong></span>
            <span className="text-green-600">$us: <strong>{dollars.toFixed(2)}</strong></span>
          </div>
          <div className="text-lg font-bold">Total a pagar: <span className="text-xl">{total.toFixed(2)}</span></div>
        </div>
        <div className="gc-actions flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-2 text-sm font-semibold text-white">
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={newPurchase} className="h-9 rounded bg-slate-800 px-5">+ Nuevo</button>
            <button type="button" onClick={() => window.alert("Función de pago en desarrollo.")} className="inline-flex h-9 items-center gap-1.5 rounded bg-amber-500 px-5"><CreditCard size={14} /> Pagar</button>
            <button type="button" onClick={pause} className="inline-flex h-9 items-center gap-1.5 rounded bg-violet-700 px-5"><Pause size={14} /> Pausar</button>
            {draftActive && <span className="rounded-full bg-amber-400 px-2.5 py-1 text-xs font-bold text-slate-900">BORRADOR ACTIVO</span>}
          </div>
          <div className="flex gap-2.5">
            <button type="button" onClick={print} className="inline-flex h-9 items-center gap-1.5 rounded bg-slate-500 px-5"><Printer size={14} /> Imprimir</button>
            <button type="button" onClick={() => void save()} disabled={saving} className="gc-save-inline inline-flex h-10 items-center gap-1.5 rounded bg-[var(--orbix-brand)] px-10 text-base font-bold disabled:opacity-60"><Save size={16} /> {saving ? "Guardando..." : "Guardar"}</button>
          </div>
        </div>
      </div>

      {panelVisible && touchLayout !== "desktop" && <div className="gc-panel-backdrop" onClick={() => setPanelVisible(false)} aria-hidden="true" />}
      {panelVisible && (
        <PurchasePanel
          onClose={touchLayout !== "desktop" ? () => setPanelVisible(false) : undefined}
          products={data.products}
          suppliers={data.suppliers}
          purchases={data.purchases}
          orders={orders}
          onOpen={(tab) => { if (tab === "pedidos") void loadOrders(); else void load(); }}
          onRefreshProducts={() => void load()}
          onPickProduct={addProduct}
          onPickOrder={pickOrder}
          onPickSupplier={pickSupplier}
          onEditPurchase={(purchase) => void editPurchase(purchase)}
          onCancelPurchase={(purchase) => void requestCancel(purchase)}
        />
      )}

      {touchLayout === "mobile" && (
        <div className="gc-savebar">
          <div>
            <span>Total a pagar</span>
            <strong>{currencyLabel} {total.toFixed(2)}</strong>
          </div>
          <button type="button" onClick={() => void save()} disabled={saving}><Save size={18} /> {saving ? "Guardando..." : "Guardar"}</button>
        </div>
      )}

      {lotIndex !== null && lines[lotIndex] && (
        <LotModal
          line={lines[lotIndex]}
          onChange={(lots) => updateLine(lotIndex, { lots, quantity: lots.reduce((sum, lot) => sum + lot.quantity, 0) })}
          onClose={() => setLotIndex(null)}
        />
      )}

      {draftBanner && (
        <div className="gc-draft fixed inset-x-0 top-0 z-[70] flex items-center justify-between gap-3 border-b-2 border-amber-300 bg-amber-100 px-5 py-3 text-sm text-amber-900 shadow">
          <span><strong>Encontramos una compra en borrador.</strong> Puedes continuar desde donde la dejaste.</span>
          <span className="flex gap-2">
            <button type="button" onClick={newPurchase} className="rounded bg-slate-500 px-3 py-1.5 font-semibold text-white">Descartar</button>
            <button type="button" onClick={() => { setDraftBanner(false); notify("Continuando con el borrador guardado..."); }} className="rounded bg-blue-600 px-3 py-1.5 font-semibold text-white">Continuar</button>
          </span>
        </div>
      )}

      {toast && <div role="status" className="fixed right-5 top-5 z-[90] rounded-lg border-l-4 border-green-600 bg-green-100 px-5 py-3 text-sm font-semibold text-green-900 shadow-lg">{toast}</div>}

      {printing && (
        <ModalDialog title="Seleccionar Formato de Impresión" description="Elige el formato en el que deseas imprimir el documento:" onClose={() => setPrinting(null)}>
          <div className="space-y-3">
            {([["letter", "Hoja Carta", "Formato estándar 8.5\" × 11\"", FileText], ["thermal", "Ticket", "Papel térmico de 80 mm", Receipt]] as const).map(([format, title, detail, Icon]) => (
              <button key={format} type="button" onClick={() => { setPreview(purchasePrintHtml(printing, format)); setPrinting(null); }} className="flex w-full items-center gap-4 rounded-md border-2 border-slate-200 bg-slate-50 p-4 text-left hover:border-emerald-600">
                <Icon size={26} className="text-emerald-700" />
                <span><span className="block text-sm font-bold">{title}</span><span className="text-xs text-slate-500">{detail}</span></span>
              </button>
            ))}
            <button type="button" onClick={() => setPrinting(null)} className="ml-auto block h-9 rounded bg-slate-500 px-5 text-sm font-semibold text-white">Cancelar</button>
          </div>
        </ModalDialog>
      )}
      {preview && <PrintPreview title="Registro de compra" html={preview} onClose={() => setPreview(null)} />}

      {cancelling && (
        <div className="orbix-modal-overlay fixed inset-0 z-[70] grid place-items-center bg-black/50 p-4">
          <section role="dialog" aria-modal="true" aria-label="Verificar código de anulación" className="orbix-modal w-full max-w-[420px] rounded-xl bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-semibold">Verificar código de anulación</h3>
            <p className="mt-2 text-sm text-slate-600">{cancelling.message}</p>
            <label className="mt-3 block text-sm font-semibold">
              Código de seguridad
              <input autoFocus inputMode="numeric" maxLength={6} placeholder="000000" value={cancelCode} onChange={(event) => setCancelCode(event.target.value.trim())} onKeyDown={(event) => { if (event.key === "Enter") void confirmCancel(); if (event.key === "Escape") setCancelling(null); }} className="mt-1 w-full rounded border border-slate-400 px-3 py-2.5 text-center text-xl tracking-[6px]" />
            </label>
            {cancelError && <p role="alert" className="mt-2 text-sm text-red-700">{cancelError}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setCancelling(null)} className="rounded border border-slate-300 px-3.5 py-2 text-sm">Cancelar</button>
              <button type="button" onClick={() => void confirmCancel()} className="rounded bg-red-700 px-3.5 py-2 text-sm font-semibold text-white">Verificar y anular</button>
            </div>
          </section>
        </div>
      )}
    </div>
    </div>
  );
}
