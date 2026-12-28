"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { AvisoVentasPendientes } from "@/components/offline-estado";
import {
  Banknote,
  ClipboardList,
  Clock3,
  Eye,
  History,
  LoaderCircle,
  Plus,
  RefreshCw,
  Store,
  X,
} from "lucide-react";
import { BotonesExportar } from "@/components/exportar";

type Branch = { id: number; nombre: string };
type CashSession = {
  id: number;
  montoApertura: number;
  efectivoApertura: number;
  bancoQrApertura: number;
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
  expectedBank: number;
  expectedTotal: number;
  cancelledCount: number;
  cancelledTotal: number;
  cashIncome: number;
  cashExpenses: number;
};
type CashHistory = {
  id: number;
  usuario: string;
  sucursal: string | null;
  estado: string;
  fechaApertura: string;
  fechaCierre: string | null;
  montoApertura: number;
  totalVentas: number;
  efectivoCierre: number;
  bancoQrCierre: number;
};
type CashDetail = {
  id: number;
  usuario: string;
  estado: string;
  fechaApertura: string;
  fechaCierre: string | null;
  montoApertura: number;
  efectivoApertura: number;
  bancoQrApertura: number;
  totalVentas: number;
  ventasEfectivo: number;
  ventasQr: number;
  montoCierre: number;
  efectivoCierre: number;
  bancoQrCierre: number;
  diferencia: number;
  observacion: string | null;
  ventas: { id: number; numeroFactura: string | null; fecha: string; montoTotal: number; estado: string }[];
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
  expectedBank: 0,
  expectedTotal: 0,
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

const dayOnly = new Intl.DateTimeFormat("es-BO", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/La_Paz" });
const timeOnly = new Intl.DateTimeFormat("es-BO", { hour: "2-digit", minute: "2-digit", timeZone: "America/La_Paz" });
const historyPageSize = 10;

async function fetchCashState(query = "") {
  const response = await fetch(`/api/caja${query}`, { cache: "no-store" });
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
  const [openingCash, setOpeningCash] = useState("0");
  const [openingBank, setOpeningBank] = useState("0");
  const [closingCash, setClosingCash] = useState("0");
  const [closingBank, setClosingBank] = useState("0");
  const [observation, setObservation] = useState("");
  const [openModalOpen, setOpenModalOpen] = useState(false);
  const [historyStatus, setHistoryStatus] = useState("TODOS");
  const [historyFrom, setHistoryFrom] = useState("");
  const [historyTo, setHistoryTo] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const [detail, setDetail] = useState<CashDetail | null>(null);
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
  const touchLayout = useTouchLayout();
  const mobileCards = touchLayout !== "desktop";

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
  }

  async function refreshCashState() {
    const query = new URLSearchParams({ estado: historyStatus, desde: historyFrom, hasta: historyTo });
    applyCashState(await fetchCashState(`?${query}`));
  }

  async function showDetail(id: number) {
    setError("");
    try {
      const response = await fetch(`/api/caja?detalle=${id}`, { cache: "no-store" });
      const result = (await response.json()) as { detail?: CashDetail; error?: string };
      if (!response.ok || !result.detail) throw new Error(result.error || "No se pudo consultar la caja.");
      setDetail(result.detail);
    } catch (detailError) {
      setError(detailError instanceof Error ? detailError.message : "No se pudo consultar la caja.");
    }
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
    if (Number(openingCash || 0) + Number(openingBank || 0) <= 0) {
      setError("Debe ingresar al menos un monto.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/caja", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId: Number(branchId),
          openingCash: Number(openingCash || 0),
          openingBank: Number(openingBank || 0),
        }),
      });
      const result = (await response.json()) as { error?: string; session?: CashSession };
      if (!response.ok || !result.session) throw new Error(result.error || "No se pudo abrir la caja.");
      setOpenModalOpen(false);
      await refreshCashState();
      setSuccess("Caja abierta correctamente");
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : "No se pudo abrir la caja.");
    } finally {
      setSubmitting(false);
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
      const result = (await response.json()) as { error?: string; message?: string; offline?: boolean };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar el movimiento.");
      // Sin internet no se suma a los totales: entra cuando el servidor lo acepte.
      if (result.offline) {
        setSuccess(result.message ?? "");
        setMovementConcept("");
        setMovementAmount("");
        setMovementModalOpen(false);
        return;
      }
      const amountCents = Math.round(Number(movementAmount) * 100);
      const sign = movementType === "INGRESO" ? 1 : -1;
      setSummary((current) => ({
        ...current,
        cashIncome: movementType === "INGRESO" ? current.cashIncome + amountCents / 100 : current.cashIncome,
        cashExpenses: movementType === "EGRESO" ? current.cashExpenses + amountCents / 100 : current.cashExpenses,
        expectedCash: Math.round(current.expectedCash * 100 + sign * amountCents) / 100,
        expectedTotal: Math.round(current.expectedTotal * 100 + sign * amountCents) / 100,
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
    if (!session) {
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
        body: JSON.stringify({
          closingCash: Number(closingCash || 0),
          closingBank: Number(closingBank || 0),
          observation,
        }),
      });
      const result = (await response.json()) as { error?: string; closing?: { difference: number } };
      if (!response.ok || !result.closing) throw new Error(result.error || "No se pudo cerrar la caja.");
      const { difference } = result.closing;
      setCloseModalOpen(false);
      await refreshCashState();
      setSuccess(
        Math.abs(difference) > 0.01
          ? `Caja cerrada correctamente. Diferencia: ${money.format(difference)} (${difference > 0 ? "SOBRANTE" : "FALTANTE"})`
          : "Caja cerrada correctamente.",
      );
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
  const countedCash = Number(closingCash || 0);
  const countedBank = Number(closingBank || 0);
  const closingDifference = countedCash + countedBank - summary.expectedTotal;
  const historyPages = Math.max(1, Math.ceil(history.length / historyPageSize));
  const currentHistoryPage = Math.min(historyPage, historyPages);
  const visibleHistory = history.slice((currentHistoryPage - 1) * historyPageSize, currentHistoryPage * historyPageSize);
  const differenceLabel = (difference: number) =>
    Math.abs(difference) > 0.01
      ? <span className={difference > 0 ? "text-emerald-700" : "text-rose-700"}>{difference > 0 ? "+" : "-"} {money.format(Math.abs(difference))}</span>
      : <span className="text-slate-500">✓ Cuadra</span>;

  return (
    <div className="space-y-4 ga-root">
      {session && (
        <div className="flex justify-end ga-fill">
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
      ) : (
        <>
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm ga-caja-state">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-lg bg-[var(--orbix-brand-soft)] text-[var(--orbix-brand)]">
                <Banknote size={18} />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-sm font-semibold text-slate-900">Estado de Caja</h1>
                  <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${session ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"}`}>
                    {session ? "Caja abierta" : "Caja cerrada"}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {session
                    ? `${session.sucursal?.nombre ?? "Sucursal"} · Desde ${dateTime.format(new Date(session.fechaApertura))}`
                    : branches.length === 0
                      ? "No tienes sucursales asignadas"
                      : "Debe abrir una sesión de caja para operar"}
                </p>
              </div>
            </div>
            {session ? (
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setClosingCash("0");
                  setClosingBank("0");
                  setObservation("");
                  setCloseModalOpen(true);
                }}
                className="h-8 rounded-md bg-rose-600 px-3 text-[11px] font-semibold text-white hover:bg-rose-700"
              >
                Cerrar Caja
              </button>
            ) : (
              <button
                type="button"
                disabled={!branchId}
                onClick={() => {
                  setError("");
                  setOpeningCash("0");
                  setOpeningBank("0");
                  setOpenModalOpen(true);
                }}
                className="h-8 rounded-md bg-emerald-600 px-3 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Abrir Caja
              </button>
            )}
          </section>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_238px]">
            <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
                <div className="flex items-center gap-1 ga-caja-tabs" role="tablist" aria-label="Contenido de caja">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "sales"}
                    onClick={() => setActiveTab("sales")}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-semibold ${activeTab === "sales" ? "bg-[var(--orbix-brand-soft)] text-[var(--orbix-brand)]" : "text-slate-600 hover:bg-slate-50"}`}
                  >
                    <ClipboardList size={13} /> Ventas de la Sesión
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
                <>
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
                  <p className="text-[11px] text-slate-500">Ventas registradas en esta sesión</p>
                  <BotonesExportar informe={() => ({
                    title: "Ventas de la caja",
                    tables: [{ headers: ["#", "Factura", "Fecha y hora", "Cliente", "Total", "Estado"], rows: sales.map((sale, index) => [index + 1, sale.numeroFactura ?? `Venta #${sale.id}`, dateTime.format(new Date(sale.fecha)), sale.nombreCliente ?? "Consumidor final", sale.montoTotal.toFixed(2), sale.estado]) }],
                    summary: [["Total sin anuladas (Bs)", sales.filter((sale) => !sale.estado.startsWith("ANULADA")).reduce((total, sale) => total + sale.montoTotal, 0).toFixed(2)]],
                  })} />
                </div>
                {mobileCards && (
                  <div className="ga-cards">
                    {sales.map((sale) => (
                      <article key={sale.id} className="ga-card">
                        <div className="ga-card-head">
                          <strong>{sale.numeroFactura ?? `Venta #${sale.id}`}</strong>
                          <span className={`ga-badge ${sale.estado.startsWith("ANULADA") ? "ga-badge-bad" : "ga-badge-ok"}`}>{sale.estado}</span>
                        </div>
                        <p className="ga-card-line">{sale.nombreCliente ?? "Consumidor final"}</p>
                        <div className="ga-card-foot">
                          <span>{dateTime.format(new Date(sale.fecha))}</span>
                          <strong>{money.format(sale.montoTotal)}</strong>
                        </div>
                      </article>
                    ))}
                    {sales.length === 0 && <p className="ga-empty">Aún no hay ventas en esta sesión</p>}
                  </div>
                )}
                <div className="max-h-[calc(100vh-345px)] min-h-[300px] overflow-auto ga-scroll ga-table-wrap">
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
                            Aún no hay ventas en esta sesión
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                </>
              ) : (
                <>
                  <form
                    className="flex flex-wrap items-center gap-2 px-3 py-2 ga-caja-filters"
                    onSubmit={(event) => {
                      event.preventDefault();
                      setHistoryPage(1);
                      void refreshSession();
                    }}
                  >
                    <select aria-label="Estado" value={historyStatus} onChange={(event) => setHistoryStatus(event.target.value)} className={`${inputClass} !w-32`}>
                      <option value="TODOS">Todos</option>
                      <option value="ABIERTA">Abierta</option>
                      <option value="CERRADA">Cerrada</option>
                    </select>
                    <input aria-label="Desde" type="date" value={historyFrom} onChange={(event) => setHistoryFrom(event.target.value)} className={`${inputClass} !w-40`} />
                    <input aria-label="Hasta" type="date" value={historyTo} onChange={(event) => setHistoryTo(event.target.value)} className={`${inputClass} !w-40`} />
                    <button className="h-9 rounded-md border border-[var(--orbix-brand)] px-3 text-xs font-semibold text-[var(--orbix-brand)] hover:bg-[var(--orbix-brand-soft)]">Filtrar</button>
                    <BotonesExportar informe={() => ({
                      title: "Historial de arqueos",
                      tables: [{ headers: ["ID", "Usuario", "Sucursal", "Fecha", "Hora", "Apertura", "Ventas", "Efectivo cierre", "QR cierre", "Estado"], rows: history.map((item) => [item.id, item.usuario, item.sucursal ?? "", dayOnly.format(new Date(item.fechaApertura)), timeOnly.format(new Date(item.fechaApertura)), item.montoApertura.toFixed(2), item.totalVentas.toFixed(2), item.estado === "CERRADA" ? item.efectivoCierre.toFixed(2) : "", item.estado === "CERRADA" ? item.bancoQrCierre.toFixed(2) : "", item.estado]) }],
                      summary: [["Estado", historyStatus === "TODOS" ? "Todos" : historyStatus], ...(historyFrom ? [["Desde", historyFrom.split("-").reverse().join("/")] as [string, string]] : []), ...(historyTo ? [["Hasta", historyTo.split("-").reverse().join("/")] as [string, string]] : [])],
                    })} />
                  </form>
                  {mobileCards && (
                    <div className="ga-cards">
                      {visibleHistory.map((item) => (
                        <article key={item.id} className="ga-card">
                          <div className="ga-card-head">
                            <strong>Caja #{item.id} · {item.usuario}{branches.length > 1 && item.sucursal ? ` · ${item.sucursal}` : ""}</strong>
                            <span className={`ga-badge ${item.estado === "CERRADA" ? "ga-badge-muted" : "ga-badge-ok"}`}>{item.estado}</span>
                          </div>
                          <p className="ga-card-line">{dayOnly.format(new Date(item.fechaApertura))} {timeOnly.format(new Date(item.fechaApertura))}{item.fechaCierre ? ` → ${timeOnly.format(new Date(item.fechaCierre))}` : ""}</p>
                          <div className="ga-card-grid">
                            <span>Apertura <strong>{money.format(item.montoApertura)}</strong></span>
                            <span>Ventas <strong>{money.format(item.totalVentas)}</strong></span>
                            {item.estado === "CERRADA" && <span>Efectivo cierre <strong>{money.format(item.efectivoCierre)}</strong></span>}
                            {item.estado === "CERRADA" && <span>QR cierre <strong>{money.format(item.bancoQrCierre)}</strong></span>}
                          </div>
                          {item.estado === "CERRADA" && (
                            <button type="button" onClick={() => void showDetail(item.id)} className="ga-card-action">
                              <Eye size={14} /> Ver detalle
                            </button>
                          )}
                        </article>
                      ))}
                      {history.length === 0 && <p className="ga-empty">No hay arqueos anteriores.</p>}
                    </div>
                  )}
                  <div className="max-h-[calc(100vh-345px)] min-h-[300px] overflow-auto ga-scroll ga-table-wrap">
                    <table className="w-full min-w-[820px] border-collapse text-left text-[11px]">
                      <thead className="sticky top-0 z-10 bg-[var(--orbix-brand)] text-[9px] uppercase tracking-wide text-white">
                        <tr>
                          {["ID", "Usuario", "Fecha", "Hora", "Apertura", "Ventas", "Cierre", "Estado", "Acción"].map((column) => (
                            <th key={column} className="border-r border-white/20 px-2 py-2">{column}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {visibleHistory.map((item, index) => (
                          <tr key={item.id} className={`border-b border-slate-200 ${index % 2 ? "bg-slate-50" : "bg-white"}`}>
                            <td className="border-r border-slate-200 px-2 py-1.5">{item.id}</td>
                            <td className="border-r border-slate-200 px-2 py-1.5">{item.usuario}{branches.length > 1 && item.sucursal ? ` · ${item.sucursal}` : ""}</td>
                            <td className="border-r border-slate-200 px-2 py-1.5 whitespace-nowrap">{dayOnly.format(new Date(item.fechaApertura))}</td>
                            <td className="border-r border-slate-200 px-2 py-1.5 whitespace-nowrap">{timeOnly.format(new Date(item.fechaApertura))}</td>
                            <td className="border-r border-slate-200 px-2 py-1.5 text-right tabular-nums">{money.format(item.montoApertura)}</td>
                            <td className="border-r border-slate-200 px-2 py-1.5 text-right tabular-nums">{money.format(item.totalVentas)}</td>
                            <td className="border-r border-slate-200 px-2 py-1.5">
                              {item.estado === "CERRADA" ? (
                                <>
                                  <strong className="block tabular-nums">Efectivo: {money.format(item.efectivoCierre)}</strong>
                                  <strong className="block tabular-nums">QR: {money.format(item.bancoQrCierre)}</strong>
                                  {item.fechaCierre && <small className="text-slate-500">{timeOnly.format(new Date(item.fechaCierre))} Cierre</small>}
                                </>
                              ) : "—"}
                            </td>
                            <td className="border-r border-slate-200 px-2 py-1.5">{item.estado}</td>
                            <td className="px-2 py-1.5">
                              {item.estado === "CERRADA" ? (
                                <button type="button" onClick={() => void showDetail(item.id)} className="inline-flex items-center gap-1 rounded bg-sky-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-sky-700">
                                  <Eye size={11} /> Ver
                                </button>
                              ) : "—"}
                            </td>
                          </tr>
                        ))}
                        {history.length === 0 && (
                          <tr><td colSpan={9} className="h-40 text-center text-xs text-slate-500">No hay arqueos anteriores.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  {historyPages > 1 && (
                    <nav aria-label="Páginas del historial" className="flex flex-wrap justify-end gap-1 border-t border-slate-200 px-3 py-2">
                      {Array.from({ length: historyPages }, (_, index) => index + 1).map((page) => (
                        <button key={page} type="button" onClick={() => setHistoryPage(page)} aria-current={page === currentHistoryPage ? "page" : undefined} className={`h-7 min-w-7 rounded border px-2 text-[11px] ${page === currentHistoryPage ? "border-[var(--orbix-brand)] bg-[var(--orbix-brand)] text-white" : "border-slate-200 text-slate-600"}`}>
                          {page}
                        </button>
                      ))}
                    </nav>
                  )}
                </>
              )}
            </section>

            <aside className="grid content-start gap-2 sm:grid-cols-2 xl:grid-cols-1">
              <article className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="flex items-center justify-between text-[9px] uppercase tracking-wide text-slate-500">
                  <span>Monto Apertura</span><Store size={13} className="text-[var(--orbix-brand)]" />
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">{money.format(session?.montoApertura ?? 0)}</p>
                <div className="mt-1 space-y-0.5 text-[10px] text-slate-500">
                  <p className="flex justify-between gap-2"><span>Efectivo:</span><span className="tabular-nums">{money.format(session?.efectivoApertura ?? 0)}</span></p>
                  <p className="flex justify-between gap-2"><span>Banco+QR:</span><span className="tabular-nums">{money.format(session?.bancoQrApertura ?? 0)}</span></p>
                </div>
              </article>
              <article className="rounded-lg border border-emerald-200 bg-white p-3">
                <div className="flex items-center justify-between text-[9px] uppercase tracking-wide text-slate-500">
                  <span>Ventas ({session ? summary.saleCount : 0})</span><Banknote size={13} className="text-emerald-600" />
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-emerald-700">{money.format(session ? summary.totalSales : 0)}</p>
                <div className="mt-1 space-y-0.5 text-[10px] text-slate-500">
                  <p className="flex justify-between gap-2"><span>Efectivo:</span><span className="tabular-nums">{money.format(session ? summary.cashSales : 0)}</span></p>
                  <p className="flex justify-between gap-2"><span>QR/Transfer:</span><span className="tabular-nums">{money.format(session ? summary.transferSales : 0)}</span></p>
                </div>
              </article>
              <article className="rounded-lg border border-amber-300 bg-white p-3">
                <div className="flex items-center justify-between text-[9px] uppercase tracking-wide text-slate-500">
                  <span>Total Esperado</span><Clock3 size={13} className="text-amber-600" />
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-amber-700">{money.format(session ? summary.expectedTotal : 0)}</p>
                {session && (
                  <div className="mt-1 space-y-0.5 text-[10px] text-slate-500">
                    <p className="flex justify-between gap-2"><span>Ingresos</span><span className="tabular-nums">{money.format(summary.cashIncome)}</span></p>
                    <p className="flex justify-between gap-2"><span>Egresos</span><span className="tabular-nums">-{money.format(summary.cashExpenses)}</span></p>
                  </div>
                )}
              </article>
              <article className="rounded-lg border border-rose-300 bg-white p-3">
                <div className="flex items-center justify-between text-[9px] uppercase tracking-wide text-slate-500">
                  <span>Anuladas ({session ? summary.cancelledCount : 0})</span><X size={13} className="text-rose-600" />
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-rose-700">{money.format(session ? summary.cancelledTotal : 0)}</p>
              </article>
            </aside>
          </div>
        </>
      )}

      {openModalOpen && !session && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4 orbix-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="open-dialog-title">
          <form onSubmit={openCash} className="w-full max-w-lg space-y-4 rounded-xl bg-white p-5 shadow-2xl orbix-modal orbix-modal-scroll">
            <div className="flex items-start justify-between gap-3">
              <h2 id="open-dialog-title" className="text-base font-semibold text-slate-900">Abrir Caja</h2>
              <button type="button" onClick={() => setOpenModalOpen(false)} aria-label="Cerrar" className="grid size-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><X size={16} /></button>
            </div>
            {error && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
            {branches.length > 1 && (
              <label className="block text-xs font-medium text-slate-600">
                <span>Sucursal <span className="text-rose-600">*</span></span>
                <select required value={branchId} onChange={(event) => setBranchId(event.target.value)} className={`mt-1 ${inputClass}`}>
                  {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
                </select>
              </label>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-slate-600">
                Efectivo (Bs)
                <input type="number" min="0" max="1000000" step="0.01" value={openingCash} onChange={(event) => setOpeningCash(event.target.value)} className={`mt-1 ${inputClass}`} />
                <small className="mt-1 block text-slate-500">Dinero en caja</small>
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Banco + QR (Bs)
                <input type="number" min="0" max="1000000" step="0.01" value={openingBank} onChange={(event) => setOpeningBank(event.target.value)} className={`mt-1 ${inputClass}`} />
                <small className="mt-1 block text-slate-500">Transferencias, cheques, QR</small>
              </label>
            </div>
            <p className="text-xs text-slate-500"><span className="text-rose-600">*</span> Ingresa al menos uno de los dos montos.</p>
            <p className="text-right text-sm text-slate-600">Total en Caja: <strong className="tabular-nums text-slate-900">{money.format(Number(openingCash || 0) + Number(openingBank || 0))}</strong></p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpenModalOpen(false)} className="h-9 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Cancelar</button>
              <button disabled={submitting} className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {submitting && <LoaderCircle size={14} className="animate-spin" />}
                Abrir Caja
              </button>
            </div>
          </form>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4 orbix-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="detail-dialog-title">
          <div className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-auto rounded-xl bg-white p-5 shadow-2xl orbix-modal orbix-modal-scroll">
            <div className="flex items-start justify-between gap-3">
              <h2 id="detail-dialog-title" className="text-base font-semibold text-slate-900">Detalles de Caja</h2>
              <button type="button" onClick={() => setDetail(null)} aria-label="Cerrar" className="grid size-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><X size={16} /></button>
            </div>
            <h3 className="text-xs font-semibold text-slate-700">Información de la Sesión</h3>
            <dl className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              {([
                ["Fecha apertura:", dateTime.format(new Date(detail.fechaApertura))],
                ["Fecha cierre:", detail.fechaCierre ? dateTime.format(new Date(detail.fechaCierre)) : "Caja abierta"],
                ["Usuario:", detail.usuario],
                ["Apertura total:", money.format(detail.montoApertura)],
                ["Apertura efectivo:", money.format(detail.efectivoApertura)],
                ["Apertura QR/Banco:", money.format(detail.bancoQrApertura)],
                ["Total Ventas:", money.format(detail.totalVentas)],
                ["Ventas efectivo:", money.format(detail.ventasEfectivo)],
                ["Ventas QR/Banco:", money.format(detail.ventasQr)],
                ["Cierre total:", money.format(detail.montoCierre)],
                ["Cierre efectivo:", money.format(detail.efectivoCierre)],
                ["Cierre QR/Banco:", money.format(detail.bancoQrCierre)],
                ["Diferencia:", money.format(detail.diferencia)],
                ["Estado:", detail.estado],
                ["Observación:", detail.observacion || "—"],
              ] as const).map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3"><dt className="text-slate-500">{label}</dt><dd className="font-semibold text-slate-800">{value}</dd></div>
              ))}
            </dl>
            <h3 className="text-xs font-semibold text-slate-700">Ventas Registradas ({detail.ventas.length})</h3>
            {detail.ventas.length > 0 && (
              <div className="overflow-x-auto"><table className="w-full text-left text-[11px]">
                <thead className="bg-slate-100 text-slate-600">
                  <tr><th className="px-2 py-1">Factura</th><th className="px-2 py-1">Fecha</th><th className="px-2 py-1 text-right">Total</th><th className="px-2 py-1">Estado</th></tr>
                </thead>
                <tbody>
                  {detail.ventas.map((sale) => (
                    <tr key={sale.id} className="border-b border-slate-100">
                      <td className="px-2 py-1">{sale.numeroFactura ?? "—"}</td>
                      <td className="px-2 py-1">{dateTime.format(new Date(sale.fecha))}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{money.format(sale.montoTotal)}</td>
                      <td className="px-2 py-1">{sale.estado}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <BotonesExportar informe={() => ({
                title: `Detalle de caja ${detail.id ?? ""}`.trim(),
                tables: [
                  { titulo: "Información de la sesión", headers: ["Dato", "Valor"], rows: [["Fecha apertura", dateTime.format(new Date(detail.fechaApertura))], ["Fecha cierre", detail.fechaCierre ? dateTime.format(new Date(detail.fechaCierre)) : "Caja abierta"], ["Usuario", detail.usuario], ["Apertura total", money.format(detail.montoApertura)], ["Apertura efectivo", money.format(detail.efectivoApertura)], ["Apertura QR/Banco", money.format(detail.bancoQrApertura)], ["Total Ventas", money.format(detail.totalVentas)], ["Ventas efectivo", money.format(detail.ventasEfectivo)], ["Ventas QR/Banco", money.format(detail.ventasQr)], ["Cierre total", money.format(detail.montoCierre)], ["Cierre efectivo", money.format(detail.efectivoCierre)], ["Cierre QR/Banco", money.format(detail.bancoQrCierre)], ["Diferencia", money.format(detail.diferencia)], ["Estado", detail.estado], ["Observación", detail.observacion || "—"]] },
                  { titulo: "Ventas registradas", headers: ["Factura", "Fecha", "Total", "Estado"], rows: detail.ventas.map((sale) => [sale.numeroFactura ?? "", dateTime.format(new Date(sale.fecha)), sale.montoTotal.toFixed(2), sale.estado]) },
                ],
              })} />
              <button type="button" onClick={() => setDetail(null)} className="h-9 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Cerrar</button>
            </div>
          </div>
        </div>
      )}

      {movementModalOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4 orbix-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="movement-dialog-title" onClick={() => setMovementModalOpen(false)}>
          <form onSubmit={recordMovement} onClick={(event) => event.stopPropagation()} className="w-full max-w-md space-y-4 rounded-xl bg-white p-5 shadow-2xl orbix-modal orbix-modal-scroll">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--orbix-brand)]">Caja abierta</p>
                <h2 id="movement-dialog-title" className="mt-1 text-base font-semibold text-slate-900">Movimiento de efectivo</h2>
              </div>
              <button type="button" onClick={() => setMovementModalOpen(false)} aria-label="Cerrar" className="grid size-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><X size={16} /></button>
            </div>
            {error && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
            <label className="block text-xs font-medium text-slate-600">
              <span>Tipo <span className="text-rose-600">*</span></span>
              <select value={movementType} onChange={(event) => setMovementType(event.target.value as "INGRESO" | "EGRESO")} className={`mt-1 ${inputClass}`}>
                <option value="EGRESO">Egreso de caja</option>
                <option value="INGRESO">Ingreso de efectivo</option>
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-600">
              <span>Concepto <span className="text-rose-600">*</span></span>
              <input required minLength={2} maxLength={120} value={movementConcept} onChange={(event) => setMovementConcept(event.target.value)} className={`mt-1 ${inputClass}`} />
            </label>
            <label className="block text-xs font-medium text-slate-600">
              <span>Monto (BOB) <span className="text-rose-600">*</span></span>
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
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4 orbix-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="close-dialog-title">
          <form onSubmit={closeCash} className="max-h-[92vh] w-full max-w-lg space-y-3 overflow-auto rounded-xl bg-white p-5 shadow-2xl orbix-modal orbix-modal-scroll">
            <div className="flex items-start justify-between gap-3">
              <h2 id="close-dialog-title" className="text-base font-semibold text-slate-900">Cerrar Caja — Arqueo</h2>
              <button type="button" onClick={() => setCloseModalOpen(false)} aria-label="Cerrar" className="grid size-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><X size={16} /></button>
            </div>
            {error && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
            <AvisoVentasPendientes />
            <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
              <p className="text-[10px] text-slate-500">Apertura<span className="mt-1 block text-sm font-semibold text-slate-800">{money.format(session.montoApertura)}</span></p>
              <p className="text-[10px] text-slate-500">Ventas<span className="mt-1 block text-sm font-semibold text-slate-800">{money.format(summary.totalSales)}</span></p>
              <p className="text-[10px] text-slate-500">Total Esperado<span className="mt-1 block text-sm font-semibold text-slate-800">{money.format(summary.expectedTotal)}</span></p>
            </div>
            {([
              ["Valores Esperados (según movimientos)", summary.expectedCash, summary.expectedBank],
              ["Monto Real Ingresado", 0, 0],
            ] as const).map(([title, cash, bank]) => (
              <div key={title} className="rounded-lg border border-slate-200 p-3">
                <h3 className="text-xs font-semibold text-slate-700">{title}</h3>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <p className="text-[10px] text-slate-500">Efectivo<span className="block text-sm font-semibold tabular-nums text-slate-800">{money.format(cash)}</span></p>
                  <p className="text-[10px] text-slate-500">Banco + QR<span className="block text-sm font-semibold tabular-nums text-slate-800">{money.format(bank)}</span></p>
                </div>
              </div>
            ))}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-slate-600">
                Efectivo Contado (Bs)
                <input type="number" min="0" max="1000000" step="0.01" value={closingCash} onChange={(event) => setClosingCash(event.target.value)} className={`mt-1 ${inputClass}`} />
                <small className="mt-1 block text-slate-500">Conteo físico de billetes/monedas</small>
                <small className="block">{differenceLabel(countedCash - summary.expectedCash)}</small>
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Banco + QR (Bs)
                <input type="number" min="0" max="1000000" step="0.01" value={closingBank} onChange={(event) => setClosingBank(event.target.value)} className={`mt-1 ${inputClass}`} />
                <small className="mt-1 block text-slate-500">Saldo en transferencias, QR</small>
                <small className="block">{differenceLabel(countedBank - summary.expectedBank)}</small>
              </label>
            </div>
            <div className="text-center text-xs">
              <strong className="block">Total Conteo: {money.format(countedCash + countedBank)}</strong>
              <small className="block text-slate-500">Total Esperado: {money.format(summary.expectedTotal)}</small>
              {Math.abs(closingDifference) > 0.01 ? (
                <span className={`font-semibold ${closingDifference > 0 ? "text-emerald-700" : "text-rose-700"}`}>
                  {closingDifference > 0 ? "+" : "-"} {money.format(Math.abs(closingDifference))} ({closingDifference > 0 ? "SOBRANTE" : "FALTANTE"})
                </span>
              ) : (
                <span className="font-semibold text-emerald-700">Cuadra perfectamente ✓</span>
              )}
            </div>
            <label className="block text-xs font-medium text-slate-600">
              Observación
              <textarea rows={2} maxLength={500} placeholder="Notas sobre el cierre..." value={observation} onChange={(event) => setObservation(event.target.value)} className={`mt-1 ${inputClass} !h-auto py-1.5`} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCloseModalOpen(false)} className="h-9 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Cancelar</button>
              <button disabled={submitting} className="inline-flex h-9 items-center gap-2 rounded-md bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
                {submitting && <LoaderCircle size={14} className="animate-spin" />}
                Cerrar Caja
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
