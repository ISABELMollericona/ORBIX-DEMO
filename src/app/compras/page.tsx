"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowDownToLine, LoaderCircle, Search, Trash2 } from "lucide-react";
import { ModalDialog } from "@/components/modal-dialog";
import { ModuleToolbar } from "@/components/module-toolbar";
import {
  amountToBobCents,
  convertCurrencyAmount,
  isValidPurchaseExchangeRate,
  type PurchaseCurrency,
} from "@/lib/purchase-currency";

type Branch = { id: number; nombre: string };
type Supplier = { id: number; nombreFiscal: string; numeroDocumento: string | null };
type Product = {
  id: number;
  codigo: string | null;
  nombre: string;
  precioCompra: number;
};
type PurchaseBatch = { number: string; expiryDate: string; quantity: number };
type PurchaseLine = {
  product: Product;
  quantity: number;
  unitCost: number;
  batches: PurchaseBatch[];
};
type PurchaseData = {
  branches: Branch[];
  suppliers: Supplier[];
  products: Product[];
  purchases: PurchaseHistory[];
};
type PurchaseHistory = {
  id: number;
  nroFactura: string | null;
  razonSocial: string | null;
  fechaFactura?: string | null;
  nitProveedor?: string | null;
  nit?: string | null;
  estado: string;
  createdAt: string;
  canEdit?: boolean;
  totalPagar: number;
  moneda?: PurchaseCurrency;
  tipoCambio?: number;
  sucursal: { nombre: string } | null;
};
type PurchaseOrderSummary = {
  id: number;
  nroPedido: string | null;
  proveedor: string;
  fechaPedido: string;
  estado: string;
  total: number;
};
type PurchasePanelTab = "productos" | "pedidos" | "compras" | "proveedores";

const money = new Intl.NumberFormat("es-BO", {
  style: "currency",
  currency: "BOB",
});

function getBoliviaDateValue(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/La_Paz",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((value) => value.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export default function PurchasesPage() {
  const [data, setData] = useState<PurchaseData>({
    branches: [],
    suppliers: [],
    products: [],
    purchases: [],
  });
  const [branchId, setBranchId] = useState("");
  const [currency, setCurrency] = useState<PurchaseCurrency>("BOB");
  const [exchangeRate, setExchangeRate] = useState("6.96");
  const [historyPanelVisible, setHistoryPanelVisible] = useState(true);
  const [panelTab, setPanelTab] = useState<PurchasePanelTab>("productos");
  const [panelSearch, setPanelSearch] = useState("");
  const [panelOrders, setPanelOrders] = useState<PurchaseOrderSummary[]>([]);
  const [panelOrdersLoading, setPanelOrdersLoading] = useState(false);
  const [panelOrdersError, setPanelOrdersError] = useState("");
  const [formCollapsed, setFormCollapsed] = useState(false);
  const [supplierId, setSupplierId] = useState("");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<PurchaseLine[]>([]);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(getBoliviaDateValue);
  const [authorizationCode, setAuthorizationCode] = useState("");
  const [customsDocument, setCustomsDocument] = useState("0");
  const [observation, setObservation] = useState("");
  const [controlCode, setControlCode] = useState("0");
  const [discount, setDiscount] = useState(0);
  const [giftCard, setGiftCard] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [historyField, setHistoryField] = useState("todos");
  const [selectedPurchase, setSelectedPurchase] = useState<Record<string, unknown> | null>(null);
  const [confirmCancelPurchase, setConfirmCancelPurchase] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editingPurchaseId, setEditingPurchaseId] = useState<number | null>(null);
  const productSearchRef = useRef<HTMLInputElement>(null);

  const subtotal = useMemo(
    () =>
      cart.reduce(
        (sum, line) => sum + line.quantity * Math.round(line.unitCost * 100),
        0,
      ) / 100,
    [cart],
  );
  const total = Math.max(0, subtotal - discount - giftCard);
  const currencyMoney = new Intl.NumberFormat("es-BO", {
    style: "currency",
    currency,
  });
  const exchangeRateNumber = Number(exchangeRate);
  const exchangeRateValid = isValidPurchaseExchangeRate(exchangeRateNumber);
  const totalInBob = exchangeRateValid
    ? amountToBobCents(total, currency, exchangeRateNumber) / 100
    : null;
  const suggestions = search.trim()
    ? data.products
        .filter((product) =>
          `${product.nombre} ${product.codigo ?? ""}`
            .toLocaleLowerCase("es")
            .includes(search.trim().toLocaleLowerCase("es")),
        )
        .slice(0, 8)
    : [];

  useEffect(() => {
    let active = true;
    void fetch("/api/compras", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as PurchaseData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo cargar el módulo de compras.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setData(result);
        if (result.branches.length) setBranchId(String(result.branches[0].id));
        if (result.suppliers.length) setSupplierId(String(result.suppliers[0].id));
        const rawDraft = window.sessionStorage.getItem("orbix_order_to_purchase");
        if (rawDraft) {
          try {
            const draft = JSON.parse(rawDraft) as {
              supplierId?: number;
              supplierName?: string;
              discount?: number;
              observation?: string;
              items?: Array<{ productId: number; quantity: number; unitCost: number; expiryDate: string }>;
            };
            if (draft.supplierId) setSupplierId(String(draft.supplierId));
            else {
              const supplier = result.suppliers.find((item) => item.nombreFiscal === draft.supplierName);
              if (supplier) setSupplierId(String(supplier.id));
            }
            setDiscount(draft.discount ?? 0);
            setObservation(draft.observation ?? "");
            const draftLines = (draft.items ?? []).map((item) => {
              const product = result.products.find((candidate) => candidate.id === item.productId);
              return product
                ? [{
                    product,
                    quantity: item.quantity,
                    unitCost: item.unitCost,
                    batches: [{ number: "", expiryDate: item.expiryDate || "", quantity: item.quantity }],
                  }]
                : [];
            }).flat();
            setCart(draftLines);
          } finally {
            window.sessionStorage.removeItem("orbix_order_to_purchase");
          }
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "No se pudo cargar el módulo de compras.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function focusProductSearch(event: KeyboardEvent) {
      if (event.key === "F9") {
        event.preventDefault();
        productSearchRef.current?.focus();
      }
    }

    window.addEventListener("keydown", focusProductSearch);
    return () => window.removeEventListener("keydown", focusProductSearch);
  }, []);

  function addProduct(product: Product) {
    if (currency === "USD" && !exchangeRateValid) {
      setError("Ingresa un tipo de cambio válido antes de añadir productos en USD.");
      return;
    }
    const unitCost = currency === "USD"
      ? convertCurrencyAmount(product.precioCompra, "BOB", "USD", exchangeRateNumber)
      : product.precioCompra;
    setCart((current) => {
      const existing = current.find((line) => line.product.id === product.id);
      if (existing) {
        return current.map((line) =>
          line.product.id === product.id
            ? {
                ...line,
                quantity: line.quantity + 1,
                batches:
                  line.batches.length === 1
                    ? [{ ...line.batches[0], quantity: line.quantity + 1 }]
                    : line.batches,
              }
            : line,
        );
      }
      return [
        ...current,
        {
          product,
          quantity: 1,
          unitCost,
          batches: [{ number: "", expiryDate: "", quantity: 1 }],
        },
      ];
    });
    setSearch("");
  }

  function changeCurrency(nextCurrency: PurchaseCurrency) {
    if (nextCurrency === currency) return;
    if (!exchangeRateValid) {
      setError("Ingresa un tipo de cambio válido antes de cambiar la moneda.");
      return;
    }
    setCart((current) => current.map((line) => ({
      ...line,
      unitCost: convertCurrencyAmount(line.unitCost, currency, nextCurrency, exchangeRateNumber),
    })));
    setDiscount((value) => convertCurrencyAmount(value, currency, nextCurrency, exchangeRateNumber));
    setGiftCard((value) => convertCurrencyAmount(value, currency, nextCurrency, exchangeRateNumber));
    setCurrency(nextCurrency);
    setError("");
  }

  function updateLine(productId: number, patch: Partial<PurchaseLine>) {
    setCart((current) =>
      current.map((line) =>
        line.product.id === productId
          ? {
              ...line,
              ...patch,
              batches:
                patch.quantity !== undefined && line.batches.length === 1
                  ? [{ ...line.batches[0], quantity: patch.quantity }]
                  : line.batches,
            }
          : line,
      ),
    );
  }

  function addBatch(productId: number) {
    setCart((current) =>
      current.map((line) =>
        line.product.id === productId
          ? {
              ...line,
              batches: [...line.batches, { number: "", expiryDate: "", quantity: 1 }],
            }
          : line,
      ),
    );
  }

  function updateBatch(productId: number, index: number, patch: Partial<PurchaseBatch>) {
    setCart((current) =>
      current.map((line) =>
        line.product.id === productId
          ? {
              ...line,
              batches: line.batches.map((batch, batchIndex) =>
                batchIndex === index ? { ...batch, ...patch } : batch,
              ),
            }
          : line,
      ),
    );
  }

  function removeBatch(productId: number, index: number) {
    setCart((current) =>
      current.map((line) =>
        line.product.id === productId
          ? {
              ...line,
              batches: line.batches.filter((_, batchIndex) => batchIndex !== index),
            }
          : line,
      ),
    );
  }

  const invalidBatchLines = cart.filter((line) => {
    if (line.batches.length === 0) return true;
    const batchQuantity = line.batches.reduce((sum, batch) => sum + batch.quantity, 0);
    return (
      batchQuantity !== line.quantity ||
      line.batches.some(
        (batch) =>
          !batch.number.trim() ||
          !batch.expiryDate ||
          !Number.isSafeInteger(batch.quantity) ||
          batch.quantity <= 0,
      )
    );
  });
  const panelQuery = panelSearch.trim().toLocaleLowerCase("es");
  const panelProducts = data.products.filter((product) =>
    `${product.nombre} ${product.codigo ?? ""}`.toLocaleLowerCase("es").includes(panelQuery),
  );
  const panelSuppliers = data.suppliers.filter((supplier) =>
    `${supplier.nombreFiscal} ${supplier.numeroDocumento ?? ""}`.toLocaleLowerCase("es").includes(panelQuery),
  );
  const panelPurchases = data.purchases.filter((purchase) =>
    `${purchase.id} ${purchase.nroFactura ?? ""} ${purchase.razonSocial ?? ""}`.toLocaleLowerCase("es").includes(panelQuery),
  );
  const panelOrderRows = panelOrders.filter((order) =>
    `${order.nroPedido ?? order.id} ${order.proveedor} ${order.estado}`.toLocaleLowerCase("es").includes(panelQuery),
  );

  async function loadPanelOrders() {
    setPanelOrdersLoading(true);
    setPanelOrdersError("");
    try {
      const response = await fetch("/api/pedidos", { cache: "no-store" });
      const result = await response.json() as { orders?: PurchaseOrderSummary[]; error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudieron cargar los pedidos.");
      setPanelOrders(result.orders ?? []);
    } catch (loadError) {
      setPanelOrdersError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los pedidos.");
    } finally {
      setPanelOrdersLoading(false);
    }
  }

  async function searchPurchases(search: string, field: string) {
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      params.set("field", field);
      const response = await fetch(`/api/compras?${params.toString()}`, { cache: "no-store" });
      const result = (await response.json()) as PurchaseData & { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo buscar compras.");
      setData((current) => ({ ...current, purchases: result.purchases }));
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "No se pudo buscar compras.");
    }
  }

  async function openPurchase(id: number) {
    setDetailLoading(true);
    setSelectedPurchase(null);
    try {
      const response = await fetch(`/api/compras/${id}`, { cache: "no-store" });
      const result = (await response.json()) as { purchase?: Record<string, unknown>; error?: string };
      if (!response.ok || !result.purchase) throw new Error(result.error || "No se pudo abrir la compra.");
      setSelectedPurchase(result.purchase);
    } catch (detailError) {
      setError(detailError instanceof Error ? detailError.message : "No se pudo abrir la compra.");
    } finally {
      setDetailLoading(false);
    }
  }

  function startEditingPurchase() {
    if (!selectedPurchase?.canEdit) return;
    const supplier = selectedPurchase.proveedor as { id?: number; nombreFiscal?: string; numeroDocumento?: string | null } | null;
    const purchaseCurrency: PurchaseCurrency = selectedPurchase.moneda === "USD" ? "USD" : "BOB";
    const rawPurchaseRate = Number(selectedPurchase.tipoCambio ?? 1);
    const purchaseRate = isValidPurchaseExchangeRate(rawPurchaseRate) ? rawPurchaseRate : 1;
    setCurrency(purchaseCurrency);
    setExchangeRate(purchaseRate.toFixed(2));
    const details = selectedPurchase.detalles as Array<{
      id: number;
      quantity: number;
      unitCost: number;
      product: { id: number; codigo: string | null; nombre: string };
      lote: { id: number; number: string; expiryDate: string | null } | null;
    }>;
    if (supplier?.id) setSupplierId(String(supplier.id));
    setInvoiceNumber(typeof selectedPurchase.nroFactura === "string" ? selectedPurchase.nroFactura : "");
    setInvoiceDate(typeof selectedPurchase.fechaFactura === "string" ? selectedPurchase.fechaFactura.slice(0, 10) : getBoliviaDateValue());
    setAuthorizationCode(typeof selectedPurchase.codigoAutorizacion === "string" ? selectedPurchase.codigoAutorizacion : "");
    setCustomsDocument(typeof selectedPurchase.nroDuiDim === "string" ? selectedPurchase.nroDuiDim : "0");
    setObservation(typeof selectedPurchase.glosa === "string" ? selectedPurchase.glosa : "");
    setControlCode(typeof selectedPurchase.codigoControl === "string" ? selectedPurchase.codigoControl : "0");
    setDiscount(typeof selectedPurchase.descuento === "number"
      ? convertCurrencyAmount(selectedPurchase.descuento, "BOB", purchaseCurrency, purchaseRate)
      : 0);
    setGiftCard(typeof selectedPurchase.giftCard === "number"
      ? convertCurrencyAmount(selectedPurchase.giftCard, "BOB", purchaseCurrency, purchaseRate)
      : 0);

    const grouped = new Map<number, PurchaseLine>();
    for (const detail of details) {
      const existing = grouped.get(detail.product.id);
      if (existing) {
        existing.quantity += detail.quantity;
        if (detail.lote) {
          existing.batches.push({
            number: detail.lote.number,
            expiryDate: detail.lote.expiryDate ?? "",
            quantity: detail.quantity,
          });
        }
      } else {
        grouped.set(detail.product.id, {
          product: {
            id: detail.product.id,
            codigo: detail.product.codigo,
            nombre: detail.product.nombre,
            precioCompra: detail.unitCost,
          },
          quantity: detail.quantity,
          unitCost: convertCurrencyAmount(detail.unitCost, "BOB", purchaseCurrency, purchaseRate),
          batches: detail.lote
            ? [{ number: detail.lote.number, expiryDate: detail.lote.expiryDate ?? "", quantity: detail.quantity }]
            : [],
        });
      }
    }
    setCart(Array.from(grouped.values()));
    setEditingPurchaseId(Number(selectedPurchase.id));
    setSelectedPurchase(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function cancelSelectedPurchase() {
    if (!selectedPurchase?.canEdit) return;
    try {
      const requestResponse = await fetch(`/api/compras/${String(selectedPurchase.id)}`, {
        method: "POST",
      });
      const requestResult = (await requestResponse.json()) as { error?: string; success?: boolean };
      if (!requestResponse.ok || !requestResult.success) {
        throw new Error(requestResult.error || "No se pudo enviar el código.");
      }
      const code = window.prompt("Ingresa el código de 6 dígitos enviado por correo:");
      if (!code) return;
      const response = await fetch(`/api/compras/${String(selectedPurchase.id)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      const result = (await response.json()) as { error?: string; success?: boolean };
      if (!response.ok || !result.success) throw new Error(result.error || "No se pudo anular la compra.");
      setSelectedPurchase(null);
      setSuccess(`Compra #${String(selectedPurchase.id)} anulada y stock revertido.`);
      await searchPurchases("", historyField);
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "No se pudo anular la compra.");
    }
  }

  async function registerPurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    const rate = Number(exchangeRate);
    if (!isValidPurchaseExchangeRate(rate)) {
      setError("Ingresa un tipo de cambio válido entre 0.01 y 10,000.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(editingPurchaseId ? `/api/compras/${editingPurchaseId}` : "/api/compras", {
        method: editingPurchaseId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId: Number(branchId),
          supplierId: Number(supplierId),
          invoiceNumber,
          invoiceDate,
          authorizationCode,
          customsDocument,
          observation,
          controlCode,
          discount,
          giftCard,
          currency,
          exchangeRate: rate,
          items: cart.map(({ product, quantity, unitCost, batches }) => ({
            productId: product.id,
            quantity,
            unitCost,
            lots: batches,
          })),
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        purchase?: { id: number; total: number; currency: PurchaseCurrency; exchangeRate: number };
      };
      if (!response.ok || !result.purchase) {
        throw new Error(result.error || "No se pudo registrar la compra.");
      }
      const selectedSupplier = data.suppliers.find(
        (supplier) => supplier.id === Number(supplierId),
      );
      const selectedBranch = data.branches.find(
        (branch) => branch.id === Number(branchId),
      );
      setData((current) => ({
        ...current,
        purchases: [
          {
            id: result.purchase!.id,
            nroFactura: invoiceNumber || null,
            razonSocial: selectedSupplier?.nombreFiscal ?? null,
            estado: "ACTIVA",
            createdAt: new Date().toISOString(),
            totalPagar: result.purchase!.total,
            moneda: result.purchase!.currency,
            tipoCambio: result.purchase!.exchangeRate,
            sucursal: selectedBranch ? { nombre: selectedBranch.nombre } : null,
          },
          ...current.purchases,
        ].slice(0, 30),
      }));
      const enteredTotal = currencyMoney.format(total);
      setSuccess(
        currency === "USD"
          ? `Compra #${result.purchase.id} registrada por ${enteredTotal} (equivalente a ${money.format(result.purchase.total)}).`
          : `Compra #${result.purchase.id} registrada por ${money.format(result.purchase.total)}.`,
      );
      setCart([]);
      setInvoiceNumber("");
      setInvoiceDate(getBoliviaDateValue());
      setAuthorizationCode("");
      setCustomsDocument("0");
      setObservation("");
      setControlCode("0");
      setDiscount(0);
      setGiftCard(0);
      setEditingPurchaseId(null);
      setCurrency("BOB");
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "No se pudo registrar la compra.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--orbix-brand)]">
            Abastecimiento
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
            {editingPurchaseId ? `Editar compra #${editingPurchaseId}` : "Registrar compra"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Registra la recepción y actualiza el stock de la sucursal en una sola operación.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {editingPurchaseId && (
            <button
              type="button"
              onClick={() => {
                setEditingPurchaseId(null);
                setCart([]);
                setError("");
                setSuccess("");
                setCurrency("BOB");
              }}
              className="text-sm font-semibold text-slate-600 hover:text-slate-900"
            >
              Cancelar edición
            </button>
          )}
          <ModuleToolbar
            links={[
              { label: "Productos", href: "/productos" },
              { label: "Pedidos", href: "/compras/pedidos" },
              { label: "Proveedores", href: "/proveedores" },
              { label: "Inventario", href: "/inventario" },
              { label: "Informes de compras", href: "/compras/reportes" },
            ]}
            panelVisible={historyPanelVisible}
            onTogglePanel={() => setHistoryPanelVisible((visible) => !visible)}
            collapsed={formCollapsed}
            onToggleCollapse={() => setFormCollapsed((collapsed) => !collapsed)}
            collapseLabel="formulario"
            currency={currency}
            onCurrencyChange={changeCurrency}
            exchangeRate={exchangeRate}
            onExchangeRateChange={setExchangeRate}
          />
        </div>
      </header>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {success}
        </p>
      )}

      {(detailLoading || selectedPurchase) && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4" role="dialog" aria-modal="true">
          <section className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="font-semibold text-slate-900">
                {selectedPurchase ? `Compra #${String(selectedPurchase.id)}` : "Cargando compra"}
              </h2>
              <button
                type="button"
                onClick={() => setSelectedPurchase(null)}
                className="rounded-lg px-3 py-1.5 text-sm text-slate-500 hover:bg-slate-100"
              >
                Cerrar
              </button>
            </div>
            {detailLoading ? (
              <p className="px-5 py-10 text-center text-sm text-slate-500">Cargando detalles…</p>
            ) : selectedPurchase ? (
              <div className="space-y-5 p-5">
                <dl className="grid gap-3 sm:grid-cols-2">
                  <div><dt className="text-xs text-slate-500">Proveedor</dt><dd className="text-sm font-medium text-slate-800">{String((selectedPurchase.proveedor as { nombreFiscal?: string } | null)?.nombreFiscal ?? "Proveedor")}</dd></div>
                  <div><dt className="text-xs text-slate-500">Sucursal</dt><dd className="text-sm font-medium text-slate-800">{String((selectedPurchase.sucursal as { nombre?: string } | null)?.nombre ?? "Sucursal")}</dd></div>
                  <div><dt className="text-xs text-slate-500">N.º de factura</dt><dd className="text-sm text-slate-800">{String(selectedPurchase.nroFactura ?? "—")}</dd></div>
                  <div><dt className="text-xs text-slate-500">Fecha</dt><dd className="text-sm text-slate-800">{String(selectedPurchase.fechaFactura ? String(selectedPurchase.fechaFactura).slice(0, 10) : "—")}</dd></div>
                  <div><dt className="text-xs text-slate-500">Moneda de origen</dt><dd className="text-sm text-slate-800">{String(selectedPurchase.moneda ?? "BOB")}</dd></div>
                  <div><dt className="text-xs text-slate-500">Tipo de cambio</dt><dd className="text-sm text-slate-800">{Number(selectedPurchase.tipoCambio ?? 1).toFixed(2)}</dd></div>
                  <div><dt className="text-xs text-slate-500">Estado</dt><dd className="text-sm text-slate-800">{String(selectedPurchase.estado)}</dd></div>
                  <div><dt className="text-xs text-slate-500">Total a pagar (Bs)</dt><dd className="text-sm font-semibold text-slate-900">{money.format(Number(selectedPurchase.totalPagar))}</dd></div>
                </dl>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Producto</th><th className="px-3 py-2">Lote</th><th className="px-3 py-2 text-right">Cantidad</th><th className="px-3 py-2 text-right">Costo</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {(selectedPurchase.detalles as Array<{ id: number; quantity: number; unitCost: number; product: { nombre: string; codigo: string | null }; lote: { number: string; expiryDate: string | null } | null }>).map((detail) => (
                        <tr key={detail.id}>
                          <td className="px-3 py-2.5">{detail.product.nombre}</td>
                          <td className="px-3 py-2.5 text-slate-600">{detail.lote ? `${detail.lote.number}${detail.lote.expiryDate ? ` · ${detail.lote.expiryDate}` : ""}` : "Sin lote"}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{detail.quantity}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{money.format(detail.unitCost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {selectedPurchase.canEdit ? (
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmCancelPurchase(true)}
                      className="h-9 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      Anular compra
                    </button>
                    <button
                      type="button"
                      onClick={startEditingPurchase}
                      className="h-9 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      Editar compra
                    </button>
                  </div>
                ) : (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    Esta compra ya no permite edición local por estado o por haber superado 24 horas.
                  </p>
                )}
              </div>
            ) : null}
          </section>
        </div>
      )}
      {confirmCancelPurchase && selectedPurchase?.canEdit === true && (
        <ModalDialog
          title="Anular compra"
          description={`¿Anular la compra #${String(selectedPurchase.id)}? Se revertirá el stock recibido.`}
          confirmLabel="Anular compra"
          destructive
          onClose={() => setConfirmCancelPurchase(false)}
          onConfirm={() => {
            setConfirmCancelPurchase(false);
            void cancelSelectedPurchase();
          }}
        />
      )}

      <div className="flex min-h-[620px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:h-[calc(100vh-220px)] lg:min-h-[600px] lg:flex-row">
        {formCollapsed ? (
          <p className="flex-1 p-4 text-xs text-slate-600">
            Formulario de compra colapsado. Usa «Expandir» para continuar registrando.
          </p>
        ) : loading ? (
          <div className="flex-1 p-8 text-sm text-slate-500">
            Cargando proveedores y catálogo…
          </div>
        ) : (
          <form onSubmit={registerPurchase} className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto p-3 lg:w-[42%] lg:flex-none">
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--orbix-brand)]">
                  Datos de compra
                </p>
                <h2 className="mt-0.5 text-sm font-semibold text-slate-900">Proveedor y documento</h2>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                Sucursal
                <select
                  required
                  value={branchId}
                  onChange={(event) => setBranchId(event.target.value)}
                  className="h-9 min-w-40 rounded-md border border-slate-200 bg-white px-2.5 text-sm text-slate-800"
                >
                  {data.branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>{branch.nombre}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid gap-x-4 gap-y-3 p-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">Proveedor / razón social</span>
                <select
                  required
                  value={supplierId}
                  onChange={(event) => setSupplierId(event.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800"
                >
                  {data.suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>{supplier.nombreFiscal}</option>
                  ))}
                </select>
                {data.suppliers.length === 0 && (
                  <span className="mt-1 block text-xs text-amber-700">Registra un proveedor activo antes de continuar.</span>
                )}
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">NIT / documento proveedor</span>
                <input
                  readOnly
                  value={data.suppliers.find((supplier) => supplier.id === Number(supplierId))?.numeroDocumento ?? ""}
                  placeholder="No registrado"
                  className="h-9 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 text-sm text-slate-600"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">N.º de factura</span>
                <input
                  value={invoiceNumber}
                  onChange={(event) => setInvoiceNumber(event.target.value)}
                  maxLength={100}
                  className="h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">Fecha de factura</span>
                <input
                  type="date"
                  required
                  value={invoiceDate}
                  onChange={(event) => setInvoiceDate(event.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">Código de autorización</span>
                <input
                  value={authorizationCode}
                  onChange={(event) => setAuthorizationCode(event.target.value)}
                  maxLength={100}
                  className="h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">N.º DUI / DIM</span>
                <input
                  value={customsDocument}
                  onChange={(event) => setCustomsDocument(event.target.value)}
                  maxLength={100}
                  className="h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">Código de control</span>
                <input
                  value={controlCode}
                  onChange={(event) => setControlCode(event.target.value)}
                  maxLength={100}
                  className="h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm"
                />
              </label>
              <label className="block xl:col-span-2">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">Glosa / observación</span>
                <input
                  value={observation}
                  onChange={(event) => setObservation(event.target.value)}
                  maxLength={500}
                  className="h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm"
                />
              </label>
            </div>
          </section>

          <label className="block rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <span className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-slate-600">
              <span>Código de barras / buscar producto</span>
              <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-500">F9 para enfocar</span>
            </span>
            <span className="flex h-10 items-center gap-2 rounded-md border border-slate-300 px-3 focus-within:border-[var(--orbix-brand)] focus-within:ring-2 focus-within:ring-[var(--orbix-brand-soft)]">
              <Search size={16} className="shrink-0 text-slate-400" />
              <input
                ref={productSearchRef}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    const match = data.products.find(
                      (product) => product.codigo?.trim().toLocaleLowerCase("es") === search.trim().toLocaleLowerCase("es"),
                    );
                    if (match) addProduct(match);
                  }
                }}
                maxLength={100}
                placeholder="Escanea el código o escribe nombre / código del producto"
                className="h-full min-w-0 flex-1 text-sm outline-none"
              />
            </span>
            {suggestions.length > 0 && (
              <span className="mt-2 block overflow-hidden rounded-lg border border-slate-200 bg-white">
                {suggestions.map((product) => (
                  <button
                    type="button"
                    key={product.id}
                    onClick={() => addProduct(product)}
                    className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-3 py-2.5 text-left text-sm last:border-0 hover:bg-[var(--orbix-brand-soft)]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-slate-800">{product.nombre}</span>
                      <span className="mt-0.5 block text-xs text-slate-500">{product.codigo || "Sin código"}</span>
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-slate-500">
                      Último costo {money.format(product.precioCompra)}
                    </span>
                  </button>
                ))}
              </span>
            )}
          </label>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--orbix-brand)]">Detalle</p>
                <h2 className="mt-0.5 text-sm font-semibold text-slate-900">Productos recibidos</h2>
              </div>
              <span className="text-xs text-slate-500">{cart.length} {cart.length === 1 ? "línea" : "líneas"}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="bg-[var(--orbix-brand)] text-[10px] uppercase tracking-wide text-white">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Producto</th>
                    <th className="w-32 px-3 py-2.5 text-right font-semibold">Unidades</th>
                    <th className="w-40 px-3 py-2.5 text-right font-semibold">Costo unitario ({currency === "USD" ? "USD" : "Bs"})</th>
                    <th className="w-40 px-4 py-2.5 text-right font-semibold">Importe</th>
                    <th className="w-16 px-3 py-2.5 text-center font-semibold">Quitar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {cart.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="h-28 px-4 text-center text-sm text-slate-500">
                        Busca o escanea un producto para añadirlo a la compra.
                      </td>
                    </tr>
                  ) : (
                    cart.map(({ product, quantity, unitCost, batches }) => {
                      const batchQuantity = batches.reduce((sum, batch) => sum + batch.quantity, 0);
                      return (
                        <tr key={product.id} className="align-top even:bg-slate-50/60">
                          <td className="min-w-64 px-4 py-3">
                            <span className="block font-medium text-slate-800">{product.nombre}</span>
                            <span className="mt-0.5 block text-xs text-slate-500">{product.codigo || "Sin código"}</span>
                            <details className="mt-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5">
                              <summary className="cursor-pointer text-[11px] font-medium text-slate-600">
                                Lotes y vencimientos ({batches.length})
                                {invalidBatchLines.some((line) => line.product.id === product.id) && (
                                  <span className="ml-2 text-amber-700">Completar</span>
                                )}
                              </summary>
                              <p className="mt-2 text-[11px] text-slate-500">
                                Asigna cada unidad recibida a un lote con fecha de vencimiento.
                              </p>
                              {batches.map((batch, index) => (
                                <div key={index} className="mt-2 grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(120px,1fr)_minmax(140px,1fr)_90px_32px]">
                                  <label className="text-[10px] text-slate-500">
                                    N.º de lote
                                    <input
                                      value={batch.number}
                                      maxLength={100}
                                      onChange={(event) => updateBatch(product.id, index, { number: event.target.value })}
                                      className="mt-1 h-8 w-full rounded border border-slate-300 px-2 text-xs text-slate-800"
                                    />
                                  </label>
                                  <label className="text-[10px] text-slate-500">
                                    Vencimiento
                                    <input
                                      type="date"
                                      value={batch.expiryDate}
                                      onChange={(event) => updateBatch(product.id, index, { expiryDate: event.target.value })}
                                      className="mt-1 h-8 w-full rounded border border-slate-300 px-2 text-xs text-slate-800"
                                    />
                                  </label>
                                  <label className="text-[10px] text-slate-500">
                                    Unidades
                                    <input
                                      type="number"
                                      min="1"
                                      max="100000"
                                      step="1"
                                      value={batch.quantity}
                                      onChange={(event) => updateBatch(product.id, index, { quantity: Number(event.target.value) })}
                                      className="mt-1 h-8 w-full rounded border border-slate-300 px-1.5 text-xs text-slate-800"
                                    />
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => removeBatch(product.id, index)}
                                    className="grid size-8 place-items-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                                    aria-label={`Quitar lote ${index + 1} de ${product.nombre}`}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              ))}
                              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => addBatch(product.id)}
                                  className="rounded border border-slate-300 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  Agregar lote
                                </button>
                                {batches.length > 0 && (
                                  <span className={`text-[11px] ${batchQuantity === quantity ? "text-emerald-700" : "text-amber-700"}`}>
                                    Total por lote: {batchQuantity} / {quantity}
                                  </span>
                                )}
                              </div>
                            </details>
                          </td>
                          <td className="px-3 py-3 text-right">
                            <input
                              aria-label={`Unidades de ${product.nombre}`}
                              type="number"
                              required
                              min="1"
                              max="100000"
                              step="1"
                              value={quantity}
                              onChange={(event) => updateLine(product.id, { quantity: Number(event.target.value) })}
                              className="h-9 w-24 rounded-md border border-slate-300 px-2 text-right text-sm tabular-nums text-slate-800"
                            />
                          </td>
                          <td className="px-3 py-3 text-right">
                            <input
                              aria-label={`Costo unitario de ${product.nombre}`}
                              type="number"
                              required
                              min="0.01"
                              max="1000000"
                              step="0.01"
                              value={unitCost}
                              onChange={(event) => updateLine(product.id, { unitCost: Number(event.target.value) })}
                              className="h-9 w-32 rounded-md border border-slate-300 px-2 text-right text-sm tabular-nums text-slate-800"
                            />
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-800">
                            {currencyMoney.format(quantity * unitCost)}
                          </td>
                          <td className="px-3 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => setCart((current) => current.filter((line) => line.product.id !== product.id))}
                              className="inline-grid size-8 place-items-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                              aria-label={`Quitar ${product.nombre}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {invalidBatchLines.length > 0 && (
              <p role="alert" className="border-t border-amber-100 bg-amber-50 px-4 py-2 text-xs text-amber-800">
                Completa número, vencimiento y cantidad de cada lote antes de registrar.
              </p>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)] lg:items-end">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600">
                    Descuento general ({currency === "USD" ? "USD" : "Bs"})
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="1000000"
                    step="0.01"
                    value={discount}
                    onChange={(event) => setDiscount(Number(event.target.value))}
                    className="h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600">
                    Gift card ({currency === "USD" ? "USD" : "Bs"})
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="1000000"
                    step="0.01"
                    value={giftCard}
                    onChange={(event) => setGiftCard(Number(event.target.value))}
                    className="h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-3 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                <dl className="min-w-40 space-y-1 text-xs">
                  <div className="flex justify-between gap-5 text-slate-500">
                    <dt>Importe</dt><dd className="tabular-nums">{currencyMoney.format(subtotal)}</dd>
                  </div>
                  <div className="flex justify-between gap-5 text-slate-500">
                    <dt>Descuento</dt><dd className="tabular-nums">-{currencyMoney.format(discount)}</dd>
                  </div>
                  <div className="flex justify-between gap-5 text-slate-500">
                    <dt>Gift card</dt><dd className="tabular-nums">-{currencyMoney.format(giftCard)}</dd>
                  </div>
                  <div className="flex justify-between gap-5 border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                    <dt>Total a pagar</dt><dd className="tabular-nums">{currencyMoney.format(total)}</dd>
                  </div>
                  {currency === "USD" && totalInBob !== null && (
                    <div className="flex justify-between gap-5 text-slate-500">
                      <dt>Equivalente en Bs</dt><dd className="tabular-nums">{money.format(totalInBob)}</dd>
                    </div>
                  )}
                </dl>
                <button
                  disabled={saving || cart.length === 0 || invalidBatchLines.length > 0 || total <= 0 || !branchId || !supplierId || !exchangeRateValid}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-md bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
                >
                  {saving ? <LoaderCircle size={16} className="animate-spin" /> : <ArrowDownToLine size={16} />}
                  {saving ? "Registrando…" : editingPurchaseId ? "Guardar cambios" : "Registrar compra"}
                </button>
              </div>
            </div>
            <p className="mt-3 text-right text-[10px] leading-4 text-slate-500">
              El stock y los movimientos se guardan juntos; si una validación falla no se confirma la compra.
            </p>
          </section>
          </form>
        )}

        {historyPanelVisible && (
          <aside className="flex min-h-[360px] min-w-0 flex-1 flex-col border-t border-slate-200 bg-white lg:w-[58%] lg:flex-none lg:border-l lg:border-t-0">
            <div role="tablist" aria-label="Panel de compras" className="flex shrink-0 overflow-x-auto border-b border-slate-200 bg-slate-50">
              {([
                ["productos", "Productos"],
                ["pedidos", "Pedidos"],
                ["compras", "Compras"],
                ["proveedores", "Proveedores"],
              ] as const).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={panelTab === tab}
                  onClick={() => {
                    setPanelTab(tab);
                    setPanelSearch("");
                    if (tab === "pedidos") void loadPanelOrders();
                  }}
                  className={`min-w-0 flex-1 whitespace-nowrap border-b-2 px-2 py-3 text-xs font-semibold transition-colors ${panelTab === tab ? "border-[var(--orbix-brand)] bg-white text-[var(--orbix-brand)]" : "border-transparent text-slate-500 hover:bg-white hover:text-slate-800"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (panelTab === "compras") void searchPurchases(panelSearch, historyField);
              }}
              className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 p-3"
            >
              {panelTab === "compras" && (
                <select
                  aria-label="Buscar compras por"
                  value={historyField}
                  onChange={(event) => setHistoryField(event.target.value)}
                  className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs"
                >
                  <option value="todos">Todos</option>
                  <option value="factura">Factura</option>
                  <option value="proveedor">Proveedor</option>
                  <option value="fecha">Fecha</option>
                </select>
              )}
              <input
                value={panelSearch}
                onChange={(event) => setPanelSearch(event.target.value)}
                placeholder={panelTab === "productos" ? "Buscar producto o código…" : panelTab === "pedidos" ? "Buscar pedido o proveedor…" : panelTab === "compras" ? "Buscar factura o proveedor…" : "Buscar proveedor o NIT…"}
                aria-label={`Buscar ${panelTab}`}
                className="h-9 min-w-[150px] flex-1 rounded-md border border-slate-300 px-3 text-xs"
              />
              {panelTab === "compras" && (
                <button type="submit" className="inline-flex h-9 items-center gap-1 rounded-md bg-[var(--orbix-brand)] px-3 text-xs font-semibold text-white">
                  <Search size={13} /> Buscar
                </button>
              )}
            </form>
            <div className="min-h-0 flex-1 overflow-auto">
              {panelTab === "productos" && (
                <table className="w-full min-w-[420px] text-left text-xs">
                  <thead className="sticky top-0 bg-[var(--orbix-brand)] text-white">
                    <tr><th className="px-3 py-2.5 font-semibold">Nombre comercial</th><th className="px-3 py-2.5">Código</th><th className="px-3 py-2.5 text-right">Último costo (Bs)</th><th className="px-3 py-2.5 text-center">Añadir</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {panelProducts.map((product) => (
                      <tr key={product.id} className="odd:bg-white even:bg-slate-50/70">
                        <td className="px-3 py-2 font-medium text-slate-800">{product.nombre}</td>
                        <td className="px-3 py-2 text-slate-500">{product.codigo || "—"}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{money.format(product.precioCompra)}</td>
                        <td className="px-3 py-1.5 text-center">
                          <button type="button" onClick={() => addProduct(product)} className="rounded-md px-2 py-1 font-semibold text-[var(--orbix-brand)] hover:bg-[var(--orbix-brand-soft)]">Añadir</button>
                        </td>
                      </tr>
                    ))}
                    {panelProducts.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-500">No se encontraron productos.</td></tr>}
                  </tbody>
                </table>
              )}
              {panelTab === "pedidos" && (
                panelOrdersLoading ? <p className="p-6 text-center text-xs text-slate-500">Cargando pedidos…</p> :
                  panelOrdersError ? <div role="alert" className="p-4 text-xs text-rose-700">{panelOrdersError}<button type="button" onClick={() => void loadPanelOrders()} className="ml-2 font-semibold underline">Reintentar</button></div> :
                    <table className="w-full min-w-[440px] text-left text-xs">
                      <thead className="sticky top-0 bg-[var(--orbix-brand)] text-white">
                        <tr><th className="px-3 py-2.5">Pedido</th><th className="px-3 py-2.5">Proveedor</th><th className="px-3 py-2.5">Fecha</th><th className="px-3 py-2.5">Estado</th><th className="px-3 py-2.5 text-right">Total (Bs)</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {panelOrderRows.map((order) => (
                          <tr key={order.id} className="odd:bg-white even:bg-slate-50/70">
                            <td className="px-3 py-2 font-medium">{order.nroPedido || `Pedido #${order.id}`}</td>
                            <td className="px-3 py-2">{order.proveedor}</td>
                            <td className="px-3 py-2 whitespace-nowrap">{new Intl.DateTimeFormat("es-BO", { dateStyle: "short", timeZone: "America/La_Paz" }).format(new Date(order.fechaPedido))}</td>
                            <td className="px-3 py-2">{order.estado}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{money.format(order.total)}</td>
                          </tr>
                        ))}
                        {panelOrderRows.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No hay pedidos que coincidan.</td></tr>}
                      </tbody>
                    </table>
              )}
              {panelTab === "compras" && (
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead className="sticky top-0 bg-[var(--orbix-brand)] text-white">
                    <tr><th className="px-3 py-2.5">Compra</th><th className="px-3 py-2.5">Proveedor</th><th className="px-3 py-2.5">Fecha</th><th className="px-3 py-2.5">Estado</th><th className="px-3 py-2.5 text-right">Total (Bs)</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {panelPurchases.map((purchase) => (
                      <tr key={purchase.id} onClick={() => void openPurchase(purchase.id)} className="cursor-pointer odd:bg-white even:bg-slate-50/70 hover:bg-[var(--orbix-brand-soft)]">
                        <td className="px-3 py-2 font-medium">Compra #{purchase.id}{purchase.nroFactura && <span className="block text-[10px] font-normal text-slate-500">Factura {purchase.nroFactura}</span>}</td>
                        <td className="px-3 py-2">{purchase.razonSocial || "Proveedor"}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{new Intl.DateTimeFormat("es-BO", { dateStyle: "short", timeZone: "America/La_Paz" }).format(new Date(purchase.fechaFactura ?? purchase.createdAt))}</td>
                        <td className="px-3 py-2">{purchase.estado}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{money.format(purchase.totalPagar)}</td>
                      </tr>
                    ))}
                    {panelPurchases.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No hay compras que coincidan.</td></tr>}
                  </tbody>
                </table>
              )}
              {panelTab === "proveedores" && (
                <table className="w-full min-w-[360px] text-left text-xs">
                  <thead className="sticky top-0 bg-[var(--orbix-brand)] text-white">
                    <tr><th className="px-3 py-2.5">Nombre fiscal</th><th className="px-3 py-2.5">NIT / documento</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {panelSuppliers.map((supplier) => (
                      <tr key={supplier.id} onClick={() => setSupplierId(String(supplier.id))} className={`cursor-pointer odd:bg-white even:bg-slate-50/70 hover:bg-[var(--orbix-brand-soft)] ${supplierId === String(supplier.id) ? "font-semibold text-[var(--orbix-brand)]" : "text-slate-700"}`}>
                        <td className="px-3 py-2">{supplier.nombreFiscal}</td>
                        <td className="px-3 py-2">{supplier.numeroDocumento || "—"}</td>
                      </tr>
                    ))}
                    {panelSuppliers.length === 0 && <tr><td colSpan={2} className="px-4 py-8 text-center text-slate-500">No se encontraron proveedores.</td></tr>}
                  </tbody>
                </table>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
