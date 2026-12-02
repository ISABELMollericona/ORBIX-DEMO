"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Banknote,
  ClipboardList,
  Clock3,
  History,
  LoaderCircle,
  Plus,
  RefreshCw,
  Store,
  X,
} from "lucide-react";

type Branch = { id: number; nombre: string };
type CashSession = {
  id: number;
  montoApertura: number;
  fechaApertura: string;
  sucursalId: number | null;
  sucursal: Branch | null;
};
type CashInvoice = {
  id: number;
  numeroFactura: string | null;
  fecha: string;
  montoTotal: number;
  estado: string;
  metodoPago: string;
  nombreCliente: string | null;
  nitCi: string | null;
};
type CashSummary = {
  saleCount: number;
  totalSales: number;
  cashSales: number;
  transferSales: number;
  expectedCash: number;
  cancelledCount: number;
  cancelledTotal: number;
  cashIncome: number;
  cashExpenses: number;
};
type CashHistory = {
  id: number;
  fechaApertura: string;
  fechaCierre: string | null;
  montoApertura: number;
  montoCierre: number | null;
  diferencia: number | null;
  totalIngresos: number;
  totalEgresos: number;
  sucursal: { nombre: string } | null;
};
type CashState = {
  branches?: Branch[];
  session?: CashSession | null;
  sales?: CashInvoice[];
  summary?: CashSummary;
  history?: CashHistory[];
  error?: string;
};

const emptySummary: CashSummary = {
  saleCount: 0,
  totalSales: 0,
  cashSales: 0,
  transferSales: 0,
  expectedCash: 0,
  cancelledCount: 0,
  cancelledTotal: 0,
  cashIncome: 0,
  cashExpenses: 0,
};
const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const dateTime = new Intl.DateTimeFormat("es-BO", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/La_Paz",
});

async function fetchCashState() {
  const response = await fetch("/api/caja", { cache: "no-store" });
  const result = (await response.json()) as CashState;
  if (!response.ok) throw new Error(result.error || "No se pudo consultar la caja.");
  return result;
}

export default function CajaPage() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [session, setSession] = useState<CashSession | null>(null);
  const [sales, setSales] = useState<CashInvoice[]>([]);
  const [summary, setSummary] = useState<CashSummary>(emptySummary);
  const [history, setHistory] = useState<CashHistory[]>([]);
  const [branchId, setBranchId] = useState("");
  const [openingAmount, setOpeningAmount] = useState("0.00");
  const [closingAmount, setClosingAmount] = useState("0.00");
  const [movementType, setMovementType] = useState<"INGRESO" | "EGRESO">("EGRESO");
  const [movementConcept, setMovementConcept] = useState("");
  const [movementAmount, setMovementAmount] = useState("");
  const [activeTab, setActiveTab] = useState<"sales" | "history">("sales");
  const [movementModalOpen, setMovementModalOpen] = useState(false);
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  function applyCashState(state: CashState) {
    const availableBranches = state.branches ?? [];
    setBranches(availableBranches);
    setSession(state.session ?? null);
    setSales(state.sales ?? []);
    setSummary(state.summary ?? emptySummary);
    setHistory(state.history ?? []);
    if (availableBranches.length) {
      setBranchId((current) => current || String(availableBranches[0].id));
    }
    if (state.session) {
      setClosingAmount((state.summary?.expectedCash ?? state.session.montoApertura).toFixed(2));
    }
  }

  async function refreshCashState() {
    const state = await fetchCashState();
    applyCashState(state);
  }

  useEffect(() => {
    let active = true;
    void fetchCashState()
      .then((result) => {
        if (active) applyCashState(result);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "No se pudo consultar la caja.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function openCash(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);
    setSubmitting(true);
    try {
      const response = await fetch("/api/caja", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId: Number(branchId),
          openingAmount: Number(openingAmount),
        }),
      });
      const result = (await response.json()) as { error?: string; session?: CashSession };
      if (!response.ok || !result.session) throw new Error(result.error || "No se pudo abrir la caja.");
      setSession(result.session);
      setSales([]);
      setSummary({ ...emptySummary, expectedCash: result.session.montoApertura });
      setClosingAmount(result.session.montoApertura.toFixed(2));
      setSuccess("Caja abierta. Ya puedes registrar ventas y movimientos.");
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : "No se pudo abrir la caja.");
    } finally {
      setSubmitting(false);
      setLoading(false);
    }
  }

  async function recordMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/caja/movimientos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo: movementType,
          concepto: movementConcept,
          monto: Number(movementAmount),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar el movimiento.");
      const amountCents = Math.round(Number(movementAmount) * 100);
      const sign = movementType === "INGRESO" ? 1 : -1;
      setSummary((current) => ({
        ...current,
        cashIncome: movementType === "INGRESO" ? current.cashIncome + amountCents / 100 : current.cashIncome,
        cashExpenses: movementType === "EGRESO" ? current.cashExpenses + amountCents / 100 : current.cashExpenses,
        expectedCash: Math.round(current.expectedCash * 100 + sign * amountCents) / 100,
      }));
      setSuccess(`${movementType === "INGRESO" ? "Ingreso" : "Egreso"} registrado en efectivo.`);
      setMovementConcept("");
      setMovementAmount("");
      setMovementModalOpen(false);
    } catch (movementError) {
      setError(movementError instanceof Error ? movementError.message : "No se pudo guardar el movimiento.");
    } finally {
      setSubmitting(false);
    }
  }

  async function closeCash(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const activeSession = session;
    if (!activeSession) {
      setError("No hay una caja abierta para cerrar.");
      return;
    }
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/caja", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ closingAmount: Number(closingAmount) }),
      });
      const result = (await response.json()) as {
        error?: string;
        closing?: { expected: number; counted: number; difference: number };
      };
      const closing = result.closing;
      if (!response.ok || !closing) {
        throw new Error(result.error || "No se pudo cerrar la caja.");
      }
      setSuccess(
        `Caja cerrada. Efectivo esperado: ${money.format(closing.expected)}. ` +
        `Contado: ${money.format(closing.counted)}. Diferencia: ${money.format(closing.difference)}.`,
      );
      setCloseModalOpen(false);
      setHistory((current) => [{
        id: activeSession.id,
        fechaApertura: activeSession.fechaApertura,
        fechaCierre: new Date().toISOString(),
        montoApertura: activeSession.montoApertura,
        montoCierre: closing.counted,
        diferencia: closing.difference,
        totalIngresos: summary.cashIncome,
        totalEgresos: summary.cashExpenses,
        sucursal: activeSession.sucursal,
      }, ...current]);
      setSession(null);
    } catch (closeError) {
      setError(closeError instanceof Error ? closeError.message : "No se pudo cerrar la caja.");
    } finally {
      setSubmitting(false);
    }
  }

  async function refreshSession() {
    setRefreshing(true);
    setError("");
    try {
      await refreshCashState();
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : "No se pudo actualizar la caja.");
    } finally {
      setRefreshing(false);
    }
  }

  const inputClass = "h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800 focus:border-[var(--orbix-brand)] focus:outline-none focus:ring-2 focus:ring-[var(--orbix-brand-soft)]";
  const expectedCash = summary.expectedCash;
  const closingDifference = Number(closingAmount || 0) - expectedCash;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--orbix-brand)]">Operaciones</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Caja y arqueo</h1>
          <p className="mt-1 text-sm text-slate-500">Controla la sesión de caja, sus ventas y el efectivo esperado.</p>
        </div>
        {session && (
          <div className="flex flex-wrap gap-2">
            <Link
              href="/ventas"
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--orbix-brand)] px-3 text-xs font-semibold text-white hover:opacity-90"
            >
              Ir al punto de venta <ArrowRight size={14} />
            </Link>
            <button
              type="button"
              onClick={() => {
                setError("");
                setMovementModalOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Plus size={14} /> Movimiento
            </button>
          </div>
        )}
      </header>

      {error && (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
          {success}
        </p>
      )}

      {loading ? (
        <div className="flex h-40 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-500">
          <LoaderCircle size={16} className="animate-spin" /> Consultando estado de caja…
        </div>
      ) : session ? (
        <>
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-lg bg-[var(--orbix-brand-soft)] text-[var(--orbix-brand)]">
                <Banknote size={18} />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">Estado de caja</h2>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-bold uppercase text-emerald-800">Caja abierta</span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {session.sucursal?.nombre ?? "Sucursal"} · Desde {dateTime.format(new Date(session.fechaApertura))}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setError("");
                setClosingAmount(expectedCash.toFixed(2));
                setCloseModalOpen(true);
              }}
              className="h-8 rounded-md bg-rose-600 px-3 text-[11px] font-semibold text-white hover:bg-rose-700"
            >
              Cerrar caja
            </button>
          </section>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_238px]">
            <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
                <div className="flex items-center gap-1" role="tablist" aria-label="Contenido de caja">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "sales"}
                    onClick={() => setActiveTab("sales")}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-semibold ${activeTab === "sales" ? "bg-[var(--orbix-brand-soft)] text-[var(--orbix-brand)]" : "text-slate-600 hover:bg-slate-50"}`}
                  >
                    <ClipboardList size={13} /> Ventas de la sesión
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "history"}
                    onClick={() => setActiveTab("history")}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-semibold ${activeTab === "history" ? "bg-[var(--orbix-brand-soft)] text-[var(--orbix-brand)]" : "text-slate-600 hover:bg-slate-50"}`}
                  >
                    <History size={13} /> Historial
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshSession()}
                  disabled={refreshing}
                  aria-label="Actualizar caja"
                  className="grid size-8 place-items-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
                </button>
              </div>

              {activeTab === "sales" ? (
                <div className="max-h-[calc(100vh-345px)] min-h-[300px] overflow-auto">
                  <table className="w-full min-w-[690px] border-collapse text-left text-[11px]">
                    <thead className="sticky top-0 z-10 bg-[var(--orbix-brand)] text-[9px] uppercase tracking-wide text-white">
                      <tr>
                        <th className="w-10 border-r border-white/20 px-2 py-2 text-center">#</th>
                        <th className="w-36 border-r border-white/20 px-2 py-2">Factura</th>
                        <th className="w-40 border-r border-white/20 px-2 py-2">Fecha y hora</th>
                        <th className="border-r border-white/20 px-2 py-2">Cliente</th>
                        <th className="w-32 border-r border-white/20 px-2 py-2 text-right">Total</th>
                        <th className="w-28 px-2 py-2">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sales.map((sale, index) => (
                        <tr key={sale.id} className={`border-b border-slate-200 ${index % 2 ? "bg-slate-50" : "bg-white"}`}>
                          <td className="border-r border-slate-200 px-2 py-1.5 text-center text-slate-500">{index + 1}</td>
                          <td className="border-r border-slate-200 px-2 py-1.5 font-medium text-slate-800">{sale.numeroFactura ?? `Venta #${sale.id}`}</td>
                          <td className="border-r border-slate-200 px-2 py-1.5 whitespace-nowrap text-slate-600">{dateTime.format(new Date(sale.fecha))}</td>
                          <td className="border-r border-slate-200 px-2 py-1.5 text-slate-700">{sale.nombreCliente ?? "Consumidor final"}</td>
                          <td className="border-r border-slate-200 px-2 py-1.5 text-right font-semibold tabular-nums text-slate-800">{money.format(sale.montoTotal)}</td>
                          <td className="px-2 py-1.5">
                            <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${sale.estado.startsWith("ANULADA") ? "bg-rose-100 text-rose-800" : "bg-emerald-100 text-emerald-800"}`}>
                              {sale.estado}
                            </span>
                          </td>
                        </tr>
                      ))}
                      {sales.length === 0 && (
                        <tr>
                          <td colSpan={6} className="h-40 px-4 text-center text-xs text-slate-500">
                            Aún no hay ventas registradas en esta sesión.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="max-h-[calc(100vh-345px)] min-h-[300px] overflow-auto">
                  <table className="w-full min-w-[760px] border-collapse text-left text-[11px]">
                    <thead className="sticky top-0 z-10 bg-[var(--orbix-brand)] text-[9px] uppercase tracking-wide text-white">
                      <tr>
                        <th className="border-r border-white/20 px-2 py-2">Apertura</th>
                        <th className="border-r border-white/20 px-2 py-2">Cierre</th>
                        <th className="border-r border-white/20 px-2 py-2">Sucursal</th>
                        <th className="border-r border-white/20 px-2 py-2 text-right">Fondo inicial</th>
                        <th className="border-r border-white/20 px-2 py-2 text-right">Contado</th>
                        <th className="px-2 py-2 text-right">Diferencia</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((item, index) => (
                        <tr key={item.id} className={`border-b border-slate-200 ${index % 2 ? "bg-slate-50" : "bg-white"}`}>
                          <td className="border-r border-slate-200 px-2 py-1.5 whitespace-nowrap">{dateTime.format(new Date(item.fechaApertura))}</td>
                          <td className="border-r border-slate-200 px-2 py-1.5 whitespace-nowrap">{item.fechaCierre ? dateTime.format(new Date(item.fechaCierre)) : "—"}</td>
                          <td className="border-r border-slate-200 px-2 py-1.5">{item.sucursal?.nombre ?? "Sucursal"}</td>
                          <td className="border-r border-slate-200 px-2 py-1.5 text-right tabular-nums">{money.format(item.montoApertura)}</td>
                          <td className="border-r border-slate-200 px-2 py-1.5 text-right tabular-nums">{item.montoCierre === null ? "—" : money.format(item.montoCierre)}</td>
                          <td className={`px-2 py-1.5 text-right font-semibold tabular-nums ${item.diferencia === 0 ? "text-emerald-700" : item.diferencia === null ? "text-slate-500" : "text-rose-700"}`}>
                            {item.diferencia === null ? "—" : money.format(item.diferencia)}
                          </td>
                        </tr>
                      ))}
                      {history.length === 0 && (
                        <tr><td colSpan={6} className="h-40 text-center text-xs text-slate-500">No hay arqueos anteriores.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <aside className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
              <article className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="flex items-center justify-between text-[9px] uppercase tracking-wide text-slate-500">
                  <span>Monto de apertura</span><Store size={13} className="text-[var(--orbix-brand)]" />
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">{money.format(session.montoApertura)}</p>
              </article>
              <article className="rounded-lg border border-emerald-200 bg-white p-3">
                <div className="flex items-center justify-between text-[9px] uppercase tracking-wide text-slate-500">
                  <span>Ventas ({summary.saleCount})</span><Banknote size={13} className="text-emerald-600" />
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-emerald-700">{money.format(summary.totalSales)}</p>
                <div className="mt-1 space-y-0.5 text-[10px] text-slate-500">
                  <p className="flex justify-between gap-2"><span>Efectivo</span><span className="tabular-nums">{money.format(summary.cashSales)}</span></p>
                  <p className="flex justify-between gap-2"><span>Transferencia</span><span className="tabular-nums">{money.format(summary.transferSales)}</span></p>
                </div>
              </article>
              <article className="rounded-lg border border-amber-300 bg-white p-3">
                <div className="flex items-center justify-between text-[9px] uppercase tracking-wide text-slate-500">
                  <span>Total esperado</span><Clock3 size={13} className="text-amber-600" />
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-amber-700">{money.format(expectedCash)}</p>
                <div className="mt-1 space-y-0.5 text-[10px] text-slate-500">
                  <p className="flex justify-between gap-2"><span>Ingresos</span><span className="tabular-nums">{money.format(summary.cashIncome)}</span></p>
                  <p className="flex justify-between gap-2"><span>Egresos</span><span className="tabular-nums">-{money.format(summary.cashExpenses)}</span></p>
                </div>
              </article>
              <article className="rounded-lg border border-rose-300 bg-white p-3">
                <div className="flex items-center justify-between text-[9px] uppercase tracking-wide text-slate-500">
                  <span>Anuladas ({summary.cancelledCount})</span><X size={13} className="text-rose-600" />
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-rose-700">{money.format(summary.cancelledTotal)}</p>
              </article>
            </aside>
          </div>
        </>
      ) : branches.length === 0 ? (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
          <p className="font-semibold text-amber-950">No tienes sucursales asignadas</p>
          <p className="mt-1 text-sm leading-6 text-amber-900">Asigna este usuario a una sucursal activa antes de abrir una caja.</p>
        </section>
      ) : (
        <form onSubmit={openCash} className="max-w-2xl space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--orbix-brand)]">Estado de caja</p>
            <h2 className="mt-1 text-base font-semibold text-slate-900">Abrir caja</h2>
            <p className="mt-1 text-xs text-slate-500">Selecciona la sucursal y registra el fondo inicial en efectivo.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-600">
              Sucursal
              <select required value={branchId} onChange={(event) => setBranchId(event.target.value)} className={`mt-1 ${inputClass}`}>
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Fondo de apertura (BOB)
              <input
                required
                type="number"
                min="0"
                max="1000000"
                step="0.01"
                value={openingAmount}
                onChange={(event) => setOpeningAmount(event.target.value)}
                className={`mt-1 ${inputClass}`}
              />
            </label>
          </div>
          <button
            disabled={submitting || !branchId}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--orbix-brand)] px-4 text-xs font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? <LoaderCircle size={14} className="animate-spin" /> : <Store size={14} />}
            Abrir caja
          </button>
        </form>
      )}

      {movementModalOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="movement-dialog-title" onClick={() => setMovementModalOpen(false)}>
          <form onSubmit={recordMovement} onClick={(event) => event.stopPropagation()} className="w-full max-w-md space-y-4 rounded-xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--orbix-brand)]">Caja abierta</p>
                <h2 id="movement-dialog-title" className="mt-1 text-base font-semibold text-slate-900">Movimiento de efectivo</h2>
              </div>
              <button type="button" onClick={() => setMovementModalOpen(false)} aria-label="Cerrar" className="grid size-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><X size={16} /></button>
            </div>
            {error && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
            <label className="block text-xs font-medium text-slate-600">
              Tipo
              <select value={movementType} onChange={(event) => setMovementType(event.target.value as "INGRESO" | "EGRESO")} className={`mt-1 ${inputClass}`}>
                <option value="EGRESO">Egreso de caja</option>
                <option value="INGRESO">Ingreso de efectivo</option>
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Concepto
              <input required minLength={2} maxLength={120} value={movementConcept} onChange={(event) => setMovementConcept(event.target.value)} className={`mt-1 ${inputClass}`} />
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Monto (BOB)
              <input required type="number" min="0.01" max="1000000" step="0.01" value={movementAmount} onChange={(event) => setMovementAmount(event.target.value)} className={`mt-1 ${inputClass}`} />
            </label>
            <button disabled={submitting} className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-md bg-[var(--orbix-brand)] text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50">
              {submitting && <LoaderCircle size={14} className="animate-spin" />}
              Registrar movimiento
            </button>
          </form>
        </div>
      )}

      {closeModalOpen && session && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="close-dialog-title" onClick={() => setCloseModalOpen(false)}>
          <form onSubmit={closeCash} onClick={(event) => event.stopPropagation()} className="w-full max-w-lg space-y-4 rounded-xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-rose-700">Arqueo de caja</p>
                <h2 id="close-dialog-title" className="mt-1 text-base font-semibold text-slate-900">Cerrar caja</h2>
                <p className="mt-1 text-xs text-slate-500">{session.sucursal?.nombre ?? "Sucursal"} · {dateTime.format(new Date(session.fechaApertura))}</p>
              </div>
              <button type="button" onClick={() => setCloseModalOpen(false)} aria-label="Cerrar" className="grid size-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><X size={16} /></button>
            </div>
            {error && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
            <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
              <p className="text-[10px] text-slate-500">Fondo inicial<span className="mt-1 block text-sm font-semibold text-slate-800">{money.format(session.montoApertura)}</span></p>
              <p className="text-[10px] text-slate-500">Efectivo esperado<span className="mt-1 block text-sm font-semibold text-slate-800">{money.format(expectedCash)}</span></p>
              <p className="text-[10px] text-slate-500">Diferencia<span className={`mt-1 block text-sm font-semibold ${closingDifference === 0 ? "text-emerald-700" : "text-rose-700"}`}>{money.format(closingDifference)}</span></p>
            </div>
            <label className="block text-xs font-medium text-slate-600">
              Efectivo contado (BOB)
              <input
                required
                type="number"
                min="0"
                max="1000000"
                step="0.01"
                value={closingAmount}
                onChange={(event) => setClosingAmount(event.target.value)}
                className={`mt-1 ${inputClass}`}
              />
            </label>
            <p className="text-[11px] leading-5 text-slate-500">
              Se comparará el conteo con el fondo inicial, las ventas en efectivo y los movimientos registrados.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCloseModalOpen(false)} className="h-9 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Cancelar</button>
              <button disabled={submitting} className="inline-flex h-9 items-center gap-2 rounded-md bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
                {submitting && <LoaderCircle size={14} className="animate-spin" />}
                Confirmar cierre y arqueo
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
