"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, Banknote, ClipboardList } from "lucide-react";

type Branch = { id: number; nombre: string };
type CashSession = {
  id: number;
  sucursalId: number | null;
  sucursal: string;
  usuario: { nombre: string };
  montoApertura: number;
  totalVentas: number;
  totalIngresos: number;
  totalEgresos: number;
  montoCierre: number | null;
  diferencia: number | null;
  esperado: number;
  estado: string;
  fechaApertura: string;
  fechaCierre: string | null;
};
type CashFlowData = {
  branches: Branch[];
  sessions: CashSession[];
  summary: { opening: number; sales: number; income: number; expenses: number; expected: number; counted: number; difference: number };
};
const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const dateTime = new Intl.DateTimeFormat("es-BO", { dateStyle: "short", timeStyle: "short", timeZone: "America/La_Paz" });
const dateInput = (date: Date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
};

export default function CashFlowPage() {
  const today = new Date();
  const monthAgo = new Date(today);
  monthAgo.setDate(today.getDate() - 29);
  const [from, setFrom] = useState(dateInput(monthAgo));
  const [to, setTo] = useState(dateInput(today));
  const [branchId, setBranchId] = useState("");
  const [data, setData] = useState<CashFlowData | null>(null);
  const [loadedQuery, setLoadedQuery] = useState("");
  const [error, setError] = useState("");

  const query = useMemo(() => {
    const params = new URLSearchParams({ desde: from, hasta: to });
    if (branchId) params.set("sucursalId", branchId);
    return params.toString();
  }, [from, to, branchId]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/finanzas/flujo-caja?${query}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as CashFlowData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo consultar el flujo de caja.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setData(result);
        if (!branchId && result.branches.length === 1) setBranchId(String(result.branches[0].id));
        setError("");
      })
      .catch((loadError: unknown) => {
        if (active) {
          setData(null);
          setError(loadError instanceof Error ? loadError.message : "No se pudo consultar el flujo de caja.");
        }
      })
      .finally(() => { if (active) setLoadedQuery(query); });
    return () => { active = false; };
  }, [query, branchId]);

  const loading = loadedQuery !== query;
  const summary = data?.summary;
  const closedCount = data?.sessions.filter((session) => session.estado === "CERRADA").length ?? 0;

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Finanzas</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Flujo de caja</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">Resumen de sesiones cerradas y arqueos confirmados. No es una proyección financiera; solo incluye cierres registrados.</p>
        </div>
      </header>

      <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-[1fr_1fr_1.2fr_auto] md:items-end">
        <label className="text-xs font-medium text-slate-600">Desde<input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
        <label className="text-xs font-medium text-slate-600">Hasta<input type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
        <label className="text-xs font-medium text-slate-600">Sucursal<select value={branchId} onChange={(event) => setBranchId(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="">Todas las asignadas</option>{data?.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}</select></label>
        <span className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-slate-50 px-3 text-xs font-medium text-slate-600"><Activity size={15} /> Hasta 1.000 cierres</span>
      </section>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {loading ? <p className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Calculando sesiones…</p> : data && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {[
              { label: "Fondo de apertura", value: summary!.opening },
              { label: "Ventas registradas", value: summary!.sales },
              { label: "Efectivo esperado", value: summary!.expected },
              { label: "Diferencia de arqueos", value: summary!.difference },
              { label: "Sesiones cerradas", value: closedCount, count: true },
            ].map((item) => <article key={item.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-xs font-medium text-slate-500">{item.label}</p><p className="mt-2 text-xl font-bold tabular-nums text-slate-950">{item.count ? item.value.toLocaleString("es-BO") : money.format(item.value)}</p></article>)}
          </section>
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4"><Banknote size={17} className="text-emerald-700" /><h2 className="text-sm font-semibold text-slate-800">Arqueos y sesiones cerradas</h2><span className="ml-auto text-xs text-slate-500">{data.sessions.length} registros</span></div>
            {data.sessions.length ? <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-medium">Apertura</th><th className="px-5 py-3 font-medium">Sucursal / usuario</th><th className="px-5 py-3 text-right font-medium">Fondo</th><th className="px-5 py-3 text-right font-medium">Ventas</th><th className="px-5 py-3 text-right font-medium">Ingresos</th><th className="px-5 py-3 text-right font-medium">Egresos</th><th className="px-5 py-3 text-right font-medium">Esperado</th><th className="px-5 py-3 text-right font-medium">Contado</th><th className="px-5 py-3 font-medium">Estado</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{data.sessions.map((session) => <tr key={session.id}>
                  <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">{dateTime.format(new Date(session.fechaApertura))}</td>
                  <td className="px-5 py-3.5"><span className="block font-medium text-slate-800">{session.sucursal}</span><span className="text-xs text-slate-500">{session.usuario.nombre}</span></td>
                  <td className="px-5 py-3.5 text-right tabular-nums">{money.format(session.montoApertura)}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums">{money.format(session.totalVentas)}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums">{money.format(session.totalIngresos)}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums">{money.format(session.totalEgresos)}</td>
                  <td className="px-5 py-3.5 text-right font-medium tabular-nums">{money.format(session.esperado)}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums">{session.montoCierre === null ? "—" : money.format(session.montoCierre)}</td>
                  <td className="px-5 py-3.5"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${session.estado === "CERRADA" ? "bg-slate-100 text-slate-700" : "bg-emerald-50 text-emerald-700"}`}>{session.estado}</span></td>
                </tr>)}</tbody>
              </table>
            </div> : <p className="px-5 py-10 text-center text-sm text-slate-500"><ClipboardList size={22} className="mx-auto mb-2 text-slate-300" />No hay sesiones de caja en este periodo.</p>}
          </section>
          <p className="text-xs text-slate-500">Para el esperado se usan ventas en efectivo, fondo inicial e ingresos/egresos registrados en el arqueo. Total contado: {money.format(summary!.counted)}; diferencia acumulada registrada en los cierres: {money.format(summary!.difference)} ({closedCount} cierres).</p>
        </>
      )}
    </div>
  );
}
