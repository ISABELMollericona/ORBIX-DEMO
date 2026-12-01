"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowDownToLine, LoaderCircle, Search, Trash2 } from "lucide-react";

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
  sucursal: { nombre: string } | null;
};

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
  const [historySearch, setHistorySearch] = useState("");
  const [historyField, setHistoryField] = useState("todos");
  const [selectedPurchase, setSelectedPurchase] = useState<Record<string, unknown> | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editingPurchaseId, setEditingPurchaseId] = useState<number | null>(null);

  const subtotal = useMemo(
    () =>
      cart.reduce(
        (sum, line) => sum + line.quantity * Math.round(line.unitCost * 100),
        0,
      ) / 100,
    [cart],
  );
  const total = Math.max(0, subtotal - discount - giftCard);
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

  function addProduct(product: Product) {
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
          unitCost: product.precioCompra,
          batches: [{ number: "", expiryDate: "", quantity: 1 }],
        },
      ];
    });
    setSearch("");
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
    setDiscount(typeof selectedPurchase.descuento === "number" ? selectedPurchase.descuento : 0);
    setGiftCard(typeof selectedPurchase.giftCard === "number" ? selectedPurchase.giftCard : 0);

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
          unitCost: detail.unitCost,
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
    if (!window.confirm(`¿Anular la compra #${String(selectedPurchase.id)}? Se revertirá el stock recibido.`)) return;
    try {
      const response = await fetch(`/api/compras/${String(selectedPurchase.id)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      const result = (await response.json()) as { error?: string; success?: boolean };
      if (!response.ok || !result.success) throw new Error(result.error || "No se pudo anular la compra.");
      setSelectedPurchase(null);
      setSuccess(`Compra #${String(selectedPurchase.id)} anulada y stock revertido.`);
      await searchPurchases(historySearch, historyField);
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "No se pudo anular la compra.");
    }
  }

  async function registerPurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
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
        purchase?: { id: number; total: number };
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
            sucursal: selectedBranch ? { nombre: selectedBranch.nombre } : null,
          },
          ...current.purchases,
        ].slice(0, 30),
      }));
      setSuccess(`Compra #${result.purchase.id} registrada por ${money.format(result.purchase.total)}.`);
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
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "No se pudo registrar la compra.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">
            Abastecimiento
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
            {editingPurchaseId ? `Editar compra #${editingPurchaseId}` : "Registrar compra"}
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Registra la recepción y actualiza el stock de la sucursal en una sola operación.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {editingPurchaseId && (
            <button
              type="button"
              onClick={() => {
                setEditingPurchaseId(null);
                setCart([]);
                setError("");
                setSuccess("");
              }}
              className="text-sm font-semibold text-slate-600 hover:text-slate-900"
            >
              Cancelar edición
            </button>
          )}
          <Link href="/inventario" className="text-sm font-semibold text-emerald-700 hover:text-emerald-900">
            Consultar inventario
          </Link>
        </div>
      </header>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="font-semibold text-slate-900">Compras recientes</h2>
            <div className="flex gap-2">
              <select
                value={historyField}
                onChange={(event) => {
                  setHistoryField(event.target.value);
                  void searchPurchases(historySearch, event.target.value);
                }}
                className="h-9 rounded-lg border border-slate-200 px-2 text-xs"
              >
                <option value="todos">Todos</option>
                <option value="factura">Factura</option>
                <option value="proveedor">Proveedor</option>
                <option value="fecha">Fecha</option>
              </select>
              <input
                value={historySearch}
                onChange={(event) => {
                  setHistorySearch(event.target.value);
                  void searchPurchases(event.target.value, historyField);
                }}
                placeholder={historyField === "fecha" ? "AAAA-MM-DD" : "Buscar compra"}
                className="h-9 w-44 rounded-lg border border-slate-200 px-3 text-xs"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Compra</th>
                  <th className="px-5 py-3 font-medium">Proveedor</th>
                  <th className="px-5 py-3 font-medium">Sucursal</th>
                  <th className="px-5 py-3 font-medium">Fecha</th>
                  <th className="px-5 py-3 font-medium">Estado</th>
                  <th className="px-5 py-3 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.purchases.map((purchase) => (
                  <tr
                    key={purchase.id}
                    onClick={() => void openPurchase(purchase.id)}
                    className="cursor-pointer hover:bg-slate-50"
                  >
                    <td className="px-5 py-3.5 font-medium text-slate-800">
                      Compra #{purchase.id}
                      {purchase.nroFactura && (
                        <span className="mt-0.5 block text-xs font-normal text-slate-500">
                          Factura {purchase.nroFactura}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{purchase.razonSocial || "Proveedor"}</td>
                    <td className="px-5 py-3.5 text-slate-600">{purchase.sucursal?.nombre || "Sucursal"}</td>
                    <td className="px-5 py-3.5 text-slate-500">
                      {purchase.fechaFactura
                        ? new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeZone: "America/La_Paz" }).format(new Date(purchase.fechaFactura))
                        : new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeZone: "America/La_Paz" }).format(new Date(purchase.createdAt))}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{purchase.estado}</td>
                    <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-slate-900">
                      {money.format(purchase.totalPagar)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.purchases.length === 0 && (
              <p className="px-5 py-8 text-center text-sm text-slate-500">No hay compras que coincidan con la búsqueda.</p>
            )}
          </div>
        </section>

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
                  <div><dt className="text-xs text-slate-500">Estado</dt><dd className="text-sm text-slate-800">{String(selectedPurchase.estado)}</dd></div>
                  <div><dt className="text-xs text-slate-500">Total a pagar</dt><dd className="text-sm font-semibold text-slate-900">{money.format(Number(selectedPurchase.totalPagar))}</dd></div>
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
                      onClick={() => void cancelSelectedPurchase()}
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

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          Cargando proveedores y catálogo…
        </div>
      ) : (
        <form onSubmit={registerPurchase} className="grid gap-5 xl:grid-cols-[1.3fr_0.8fr]">
          <section className="space-y-4">
            <label className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">
                Buscar producto
              </span>
              <span className="flex items-center gap-2">
                <Search size={16} className="shrink-0 text-slate-400" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  maxLength={100}
                  placeholder="Nombre o código del producto"
                  className="h-9 min-w-0 flex-1 text-sm outline-none"
                />
              </span>
              {suggestions.length > 0 && (
                <span className="mt-2 block overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {suggestions.map((product) => (
                    <button
                      type="button"
                      key={product.id}
                      onClick={() => addProduct(product)}
                      className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-3 py-2.5 text-left text-sm last:border-0 hover:bg-emerald-50"
                    >
                      <span>
                        <span className="block font-medium text-slate-800">{product.nombre}</span>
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

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5">
                <h2 className="text-sm font-semibold text-slate-800">Productos recibidos</h2>
                <span className="text-xs text-slate-500">{cart.length} líneas</span>
              </div>
              {cart.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-slate-500">
                  Busca un producto y añádelo a la compra.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {cart.map(({ product, quantity, unitCost, batches }) => {
                    const batchQuantity = batches.reduce((sum, batch) => sum + batch.quantity, 0);
                    return (
                      <div key={product.id} className="space-y-3 px-4 py-3">
                        <div className="grid grid-cols-[minmax(0,1fr)_72px_108px_34px] items-center gap-2">
                          <div className="min-w-0">
                            <span className="block truncate text-sm font-medium text-slate-800">{product.nombre}</span>
                            <span className="block text-xs text-slate-500">{product.codigo || "Sin código"}</span>
                          </div>
                          <label className="text-[10px] text-slate-500">
                            Unidades
                            <input
                              type="number"
                              required
                              min="1"
                              max="100000"
                              step="1"
                              value={quantity}
                              onChange={(event) => updateLine(product.id, { quantity: Number(event.target.value) })}
                              className="mt-1 h-8 w-full rounded border border-slate-200 px-1.5 text-xs text-slate-800"
                            />
                          </label>
                          <label className="text-[10px] text-slate-500">
                            Costo unitario
                            <input
                              type="number"
                              required
                              min="0.01"
                              max="1000000"
                              step="0.01"
                              value={unitCost}
                              onChange={(event) => updateLine(product.id, { unitCost: Number(event.target.value) })}
                              className="mt-1 h-8 w-full rounded border border-slate-200 px-1.5 text-xs text-slate-800"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => setCart((current) => current.filter((line) => line.product.id !== product.id))}
                            className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                            aria-label={`Quitar ${product.nombre}`}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                        <details className="rounded-lg border border-slate-200 px-3 py-2">
                          <summary className="cursor-pointer text-xs font-medium text-slate-700">
                            Lotes y vencimientos ({batches.length})
                          </summary>
                          <p className="mt-2 text-xs text-slate-500">
                            Cada unidad recibida debe quedar asignada a un lote con fecha de vencimiento.
                          </p>
                          {batches.map((batch, index) => (
                            <div key={index} className="mt-2 grid grid-cols-[minmax(0,1fr)_minmax(130px,1fr)_80px_32px] items-end gap-2">
                              <label className="text-[10px] text-slate-500">
                                N.º de lote
                                <input
                                  value={batch.number}
                                  maxLength={100}
                                  onChange={(event) => updateBatch(product.id, index, { number: event.target.value })}
                                  className="mt-1 h-8 w-full rounded border border-slate-200 px-2 text-xs text-slate-800"
                                />
                              </label>
                              <label className="text-[10px] text-slate-500">
                                Vencimiento
                                <input
                                  type="date"
                                  value={batch.expiryDate}
                                  onChange={(event) => updateBatch(product.id, index, { expiryDate: event.target.value })}
                                  className="mt-1 h-8 w-full rounded border border-slate-200 px-2 text-xs text-slate-800"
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
                                  className="mt-1 h-8 w-full rounded border border-slate-200 px-1.5 text-xs text-slate-800"
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => removeBatch(product.id, index)}
                                className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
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
                              className="rounded-md border border-emerald-200 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50"
                            >
                              Agregar lote
                            </button>
                            {batches.length > 0 && (
                              <span className={`text-xs ${batchQuantity === quantity ? "text-emerald-700" : "text-amber-700"}`}>
                                Total por lote: {batchQuantity} / {quantity}
                              </span>
                            )}
                          </div>
                        </details>
                      </div>
                    );
                  })}
                </div>
              )}
              {invalidBatchLines.length > 0 && (
                <p role="alert" className="border-t border-amber-100 bg-amber-50 px-4 py-2 text-xs text-amber-800">
                  Completa cada número y vencimiento, y asegúrate de que las cantidades por lote coincidan con las unidades recibidas.
                </p>
              )}
            </section>
          </section>

          <section className="h-fit space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-slate-900">Datos de recepción</h2>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Sucursal</span>
              <select
                required
                value={branchId}
                onChange={(event) => setBranchId(event.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                {data.branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>{branch.nombre}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Proveedor</span>
              <select
                required
                value={supplierId}
                onChange={(event) => setSupplierId(event.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                {data.suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>{supplier.nombreFiscal}</option>
                ))}
              </select>
              {data.suppliers.length === 0 && (
                <span className="mt-1 block text-xs text-amber-700">Registra un proveedor activo antes de continuar.</span>
              )}
              {data.suppliers.find((supplier) => supplier.id === Number(supplierId))?.numeroDocumento && (
                <span className="mt-1 block text-xs text-slate-500">
                  NIT / documento: {data.suppliers.find((supplier) => supplier.id === Number(supplierId))?.numeroDocumento}
                </span>
              )}
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">N.º de factura del proveedor (opcional)</span>
              <input
                value={invoiceNumber}
                onChange={(event) => setInvoiceNumber(event.target.value)}
                maxLength={100}
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Fecha de factura</span>
              <input
                type="date"
                required
                value={invoiceDate}
                onChange={(event) => setInvoiceDate(event.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Código de autorización</span>
              <input
                value={authorizationCode}
                onChange={(event) => setAuthorizationCode(event.target.value)}
                maxLength={100}
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-slate-600">N.º DUI/DIM</span>
                <input
                  value={customsDocument}
                  onChange={(event) => setCustomsDocument(event.target.value)}
                  maxLength={100}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-slate-600">Código de control</span>
                <input
                  value={controlCode}
                  onChange={(event) => setControlCode(event.target.value)}
                  maxLength={100}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
                />
              </label>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Glosa / observación</span>
              <input
                value={observation}
                onChange={(event) => setObservation(event.target.value)}
                maxLength={500}
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-slate-600">Descuento general</span>
                <input
                  type="number"
                  min="0"
                  max="1000000"
                  step="0.01"
                  value={discount}
                  onChange={(event) => setDiscount(Number(event.target.value))}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-slate-600">Gift card</span>
                <input
                  type="number"
                  min="0"
                  max="1000000"
                  step="0.01"
                  value={giftCard}
                  onChange={(event) => setGiftCard(Number(event.target.value))}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
                />
              </label>
            </div>
            <dl className="space-y-2 border-t border-slate-100 pt-4 text-sm">
              <div className="flex justify-between text-slate-500">
                <dt>Importe</dt>
                <dd>{money.format(subtotal)}</dd>
              </div>
              <div className="flex justify-between text-slate-500">
                <dt>Descuento</dt>
                <dd>-{money.format(discount)}</dd>
              </div>
              <div className="flex justify-between text-slate-500">
                <dt>Gift card</dt>
                <dd>-{money.format(giftCard)}</dd>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2 font-semibold text-slate-900">
                <dt>Total a pagar</dt>
                <dd>{money.format(total)}</dd>
              </div>
            </dl>
            <button
              disabled={saving || cart.length === 0 || invalidBatchLines.length > 0 || total <= 0 || !branchId || !supplierId}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? <LoaderCircle size={16} className="animate-spin" /> : <ArrowDownToLine size={16} />}
              {saving ? "Registrando recepción…" : "Registrar compra e ingreso"}
            </button>
            <p className="text-center text-[11px] leading-4 text-slate-500">
              El stock y los movimientos se guardan juntos; si una validación falla no se confirma la compra.
            </p>
          </section>
        </form>
      )}
    </div>
  );
}
