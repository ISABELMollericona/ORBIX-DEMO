"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Banknote, CreditCard, ReceiptText } from "lucide-react";

type Payable = {
  id: number;
  monto: number;
  montoPagado: number;
  saldo: number;
  fechaVencimiento: string | null;
  estado: string;
  proveedor: string;
  compra: { id: number; nroFactura: string | null; sucursalId: number } | null;
};
type Payment = {
  id: number;
  concepto: string;
  monto: number;
  metodoPago: string | null;
  createdAt: string;
  sucursal: string;
};
type Receivable = {
  id: number;
  monto: number;
  montoPagado: number;
  saldo: number;
  fechaVencimiento: string | null;
  estado: string;
  cliente: string;
  factura: {
    id: number;
    numeroFactura: string | null;
    fecha: string;
    sucursal: string;
  } | null;
};
type Collection = {
  id: number;
  concepto: string;
  monto: number;
  metodoPago: string | null;
  createdAt: string;
  sucursal: string;
};
type FinanceData = {
  payables: Payable[];
  payments: Payment[];
  receivables: Receivable[];
  collections: Collection[];
};

const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });

export function FinanceWorkspace() {
  const [data, setData] = useState<FinanceData>({
    payables: [],
    payments: [],
    receivables: [],
    collections: [],
  });
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("EFECTIVO");
  const [receivableId, setReceivableId] = useState("");
  const [collectionAmount, setCollectionAmount] = useState("");
  const [collectionMethod, setCollectionMethod] = useState("EFECTIVO");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    const response = await fetch("/api/finanzas", { cache: "no-store" });
    const result = (await response.json()) as FinanceData & { error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudieron cargar las cuentas.");
    setData(result);
    setAccountId((current) =>
      result.payables.some((account) => String(account.id) === current)
        ? current
        : String(result.payables[0]?.id ?? ""),
    );
    setReceivableId((current) =>
      result.receivables.some((account) => String(account.id) === current)
        ? current
        : String(result.receivables[0]?.id ?? ""),
    );
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/finanzas", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as FinanceData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar las cuentas.");
        if (active) {
          setData(result);
          setAccountId(String(result.payables[0]?.id ?? ""));
          setReceivableId(String(result.receivables[0]?.id ?? ""));
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Error al cargar finanzas.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedAccount = data.payables.find((account) => String(account.id) === accountId);
  const selectedReceivable = data.receivables.find((account) => String(account.id) === receivableId);

  async function payAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await fetch("/api/finanzas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: Number(accountId),
          amount: Number(amount),
          method,
        }),
      });
      const result = (await response.json()) as { payment?: { balance: number }; error?: string; message?: string; offline?: boolean };
      if (!response.ok) throw new Error(result.error || "No se pudo registrar el pago.");
      setSuccess(result.offline ? result.message ?? "" : `Pago registrado. Saldo pendiente: ${money.format(result.payment?.balance ?? 0)}.`);
      setAmount("");
      if (!result.offline) await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo registrar el pago.");
    } finally {
      setSaving(false);
    }
  }

  async function collectAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await fetch("/api/finanzas/cobros", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: Number(receivableId),
          amount: Number(collectionAmount),
          method: collectionMethod,
        }),
      });
      const result = (await response.json()) as {
        collection?: { balance: number };
        error?: string;
        message?: string;
        offline?: boolean;
      };
      if (response.ok && result.offline) {
        setSuccess(result.message ?? "");
        setCollectionAmount("");
        return;
      }
      if (!response.ok || !result.collection) {
        throw new Error(result.error || "No se pudo registrar el cobro.");
      }
      setSuccess(`Cobro registrado. Saldo pendiente: ${money.format(result.collection.balance)}.`);
      setCollectionAmount("");
      await load();
    } catch (collectionError) {
      setError(
        collectionError instanceof Error
          ? collectionError.message
          : "No se pudo registrar el cobro.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Administración</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Caja y finanzas</h1>
        <p className="mt-2 text-sm text-slate-500">Controla cuentas por pagar y cobrar, y registra sus movimientos conciliables con caja.</p>
      </header>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Cargando obligaciones…</div>
      ) : (
        <>
          <section className="grid gap-5 xl:grid-cols-[1fr_380px]">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4"><ReceiptText size={17} className="text-emerald-700" /><h2 className="font-semibold text-slate-900">Cuentas por pagar</h2></div>
              {data.payables.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">No hay saldos pendientes en tus sucursales.</p> : (
                <div className="divide-y divide-slate-100">
                  {data.payables.map((account) => (
                    <button key={account.id} type="button" onClick={() => setAccountId(String(account.id))} className={`flex w-full flex-col gap-2 px-5 py-4 text-left sm:flex-row sm:items-center ${String(account.id) === accountId ? "bg-emerald-50/60" : "hover:bg-slate-50"}`}>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-slate-800">{account.proveedor}</span>
                        <span className="mt-1 block text-xs text-slate-500">Compra #{account.compra?.id ?? "—"}{account.compra?.nroFactura ? ` · Factura ${account.compra.nroFactura}` : ""} · {account.estado}</span>
                      </span>
                      <span className="text-sm text-slate-500">Pagado {money.format(account.montoPagado)}</span>
                      <span className="text-sm font-bold text-slate-900">{money.format(account.saldo)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={payAccount} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2"><Banknote size={17} className="text-emerald-700" /><h2 className="font-semibold text-slate-900">Registrar pago</h2></div>
              {selectedAccount ? (
                <>
                  <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{selectedAccount.proveedor}<span className="mt-1 block font-bold">{money.format(selectedAccount.saldo)} pendiente</span></p>
                  <label className="block space-y-1 text-xs font-medium text-slate-600">
                    Monto *
                    <input required type="number" min="0.01" max={selectedAccount.saldo} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
                  </label>
                  <label className="block space-y-1 text-xs font-medium text-slate-600">
                    Forma de pago *
                    <select value={method} onChange={(event) => setMethod(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                      <option value="EFECTIVO">Efectivo</option>
                      <option value="TRANSFERENCIA">Transferencia</option>
                      <option value="TARJETA">Tarjeta</option>
                      <option value="DEPOSITO">Depósito</option>
                    </select>
                  </label>
                  <button disabled={saving} className="h-10 w-full rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{saving ? "Guardando…" : "Registrar egreso"}</button>
                  {method === "EFECTIVO" && <p className="text-xs text-slate-500">El pago en efectivo requiere una caja abierta en la sucursal de la compra.</p>}
                </>
              ) : <p className="text-sm text-slate-500">Selecciona una cuenta con saldo pendiente.</p>}
            </form>
          </section>

          <section className="grid gap-5 xl:grid-cols-[1fr_380px]">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
                <CreditCard size={17} className="text-emerald-700" />
                <h2 className="font-semibold text-slate-900">Cuentas por cobrar</h2>
              </div>
              {data.receivables.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-slate-500">
                  No hay saldos pendientes de clientes en tus sucursales.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.receivables.map((account) => (
                    <button
                      key={account.id}
                      type="button"
                      onClick={() => setReceivableId(String(account.id))}
                      className={`flex w-full flex-col gap-2 px-5 py-4 text-left sm:flex-row sm:items-center ${
                        String(account.id) === receivableId ? "bg-emerald-50/60" : "hover:bg-slate-50"
                      }`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-slate-800">{account.cliente}</span>
                        <span className="mt-1 block text-xs text-slate-500">
                          Venta #{account.factura?.id ?? "—"}
                          {account.factura?.sucursal ? ` · ${account.factura.sucursal}` : ""}
                          {account.fechaVencimiento
                            ? ` · Vence ${new Date(account.fechaVencimiento).toLocaleDateString("es-BO")}`
                            : " · Sin vencimiento"}
                        </span>
                      </span>
                      <span className="text-sm text-slate-500">Cobrado {money.format(account.montoPagado)}</span>
                      <span className="text-sm font-bold text-slate-900">{money.format(account.saldo)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={collectAccount} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <Banknote size={17} className="text-emerald-700" />
                <h2 className="font-semibold text-slate-900">Registrar cobro</h2>
              </div>
              {selectedReceivable ? (
                <>
                  <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
                    {selectedReceivable.cliente}
                    <span className="mt-1 block font-bold">{money.format(selectedReceivable.saldo)} pendiente</span>
                  </p>
                  <label className="block space-y-1 text-xs font-medium text-slate-600">
                    Monto *
                    <input
                      required
                      type="number"
                      min="0.01"
                      max={selectedReceivable.saldo}
                      step="0.01"
                      value={collectionAmount}
                      onChange={(event) => setCollectionAmount(event.target.value)}
                      className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium text-slate-600">
                    Forma de cobro *
                    <select
                      value={collectionMethod}
                      onChange={(event) => setCollectionMethod(event.target.value)}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
                    >
                      <option value="EFECTIVO">Efectivo</option>
                      <option value="TRANSFERENCIA">Transferencia / QR</option>
                      <option value="TARJETA">Tarjeta</option>
                      <option value="DEPOSITO">Depósito</option>
                    </select>
                  </label>
                  <button disabled={saving} className="h-10 w-full rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
                    {saving ? "Guardando…" : "Registrar ingreso"}
                  </button>
                  {collectionMethod === "EFECTIVO" && (
                    <p className="text-xs text-slate-500">El cobro en efectivo requiere una caja abierta en la sucursal de la venta.</p>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-500">Selecciona una cuenta con saldo pendiente.</p>
              )}
            </form>
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4"><CreditCard size={17} className="text-emerald-700" /><h2 className="font-semibold text-slate-900">Pagos recientes a proveedores</h2></div>
            {data.payments.length === 0 ? <p className="px-5 py-8 text-center text-sm text-slate-500">Todavía no hay pagos registrados.</p> : (
              <div className="divide-y divide-slate-100">
                {data.payments.map((payment) => (
                  <div key={payment.id} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center">
                    <span className="flex-1 text-sm font-medium text-slate-700">{payment.concepto}</span>
                    <span className="text-xs text-slate-500">{payment.sucursal} · {payment.metodoPago ?? "—"} · {new Date(payment.createdAt).toLocaleString("es-BO")}</span>
                    <span className="text-sm font-semibold text-slate-900">{money.format(payment.monto)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
              <ReceiptText size={17} className="text-emerald-700" />
              <h2 className="font-semibold text-slate-900">Cobros recientes a clientes</h2>
            </div>
            {data.collections.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">Todavía no hay cobros de cuentas registrados.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.collections.map((collection) => (
                  <div key={collection.id} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center">
                    <span className="flex-1 text-sm font-medium text-slate-700">{collection.concepto}</span>
                    <span className="text-xs text-slate-500">
                      {collection.sucursal} · {collection.metodoPago ?? "—"} · {new Date(collection.createdAt).toLocaleString("es-BO")}
                    </span>
                    <span className="text-sm font-semibold text-slate-900">{money.format(collection.monto)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
