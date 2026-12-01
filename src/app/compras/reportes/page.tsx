"use client";

import { useEffect, useState } from "react";
import { BarChart3, ClipboardList } from "lucide-react";

type Purchase = {
  id: number;
  nroFactura: string | null;
  estado: string;
  createdAt: string;
  totalPagar: number;
  totalPagado: number;
  totalSaldo: number;
  proveedor: string;
  sucursal: string;
};
type ReportData = {
  periodDays: number;
  branches: Array<{ id: number; nombre: string }>;
  summary: { count: number; total: number; paid: number; balance: number };
  purchases: Purchase[];
};
const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });

export default function PurchaseReportsPage() {
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [periodDays, setPeriodDays] = useState(90);
  const [branchId, setBranchId] = useState("");

  function exportCsv() {
    if (!data?.purchases.length) return;
    const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const rows = [
      ["Compra", "Proveedor", "Sucursal", "Fecha", "Estado", "Total", "Saldo"],
      ...data.purchases.map((purchase) => [
        purchase.nroFactura ?? String(purchase.id),
        purchase.proveedor,
        purchase.sucursal,
        purchase.createdAt.slice(0, 10),
        purchase.estado,
        purchase.totalPagar,
        purchase.totalSaldo,
      ]),
    ];
    const blob = new Blob(["\uFEFF" + rows.map((row) => row.map(escape).join(",")).join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `compras-${periodDays}d.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function loadReport(days = periodDays, branch = branchId) {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ days: String(days) });
      if (branch) params.set("branch", branch);
      const response = await fetch(`/api/compras/reportes?${params.toString()}`, { cache: "no-store" });
      const result = await response.json() as ReportData & { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo cargar el informe.");
      setData(result);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudo cargar el informe.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/compras/reportes?days=90", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as ReportData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo cargar el informe.");
        if (active) setData(result);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo cargar el informe.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Abastecimiento</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Informes de compras</h1>
        <p className="mt-2 text-sm text-slate-500">Compras de los últimos 90 días en tus sucursales asignadas.</p>
        </div>
        {data && (
          <div className="flex flex-wrap gap-2">
            <select value={periodDays} onChange={(event) => { const days = Number(event.target.value); setPeriodDays(days); void loadReport(days, branchId); }} className="h-9 rounded-lg border border-slate-200 px-2 text-xs">
              <option value={30}>Últimos 30 días</option>
              <option value={90}>Últimos 90 días</option>
              <option value={180}>Últimos 180 días</option>
            </select>
            <select value={branchId} onChange={(event) => { setBranchId(event.target.value); void loadReport(periodDays, event.target.value); }} className="h-9 rounded-lg border border-slate-200 px-2 text-xs">
              <option value="">Todas las sucursales</option>
              {data.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
            </select>
            <button type="button" onClick={exportCsv} className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Exportar CSV</button>
          </div>
        )}
      </header>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {loading ? <p className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Calculando informe…</p> : data && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Compras registradas", value: data.summary.count.toLocaleString("es-BO") },
              { label: "Total comprado", value: money.format(data.summary.total) },
              { label: "Total pagado", value: money.format(data.summary.paid) },
              { label: "Saldo pendiente", value: money.format(data.summary.balance) },
            ].map((item) => (
              <article key={item.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-medium text-slate-500">{item.label}</p>
                <p className="mt-2 text-xl font-bold tabular-nums text-slate-950">{item.value}</p>
              </article>
            ))}
          </section>
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
              <BarChart3 size={17} className="text-emerald-700" />
              <h2 className="text-sm font-semibold text-slate-800">Compras recientes</h2>
              <span className="ml-auto text-xs text-slate-500">Hasta 100 registros</span>
            </div>
            {data.purchases.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[790px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr><th className="px-5 py-3 font-medium">Compra</th><th className="px-5 py-3 font-medium">Proveedor</th><th className="px-5 py-3 font-medium">Sucursal</th><th className="px-5 py-3 font-medium">Fecha</th><th className="px-5 py-3 font-medium">Estado</th><th className="px-5 py-3 text-right font-medium">Total</th><th className="px-5 py-3 text-right font-medium">Saldo</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.purchases.map((purchase) => (
                      <tr key={purchase.id}>
                        <td className="px-5 py-3.5 font-medium text-slate-800">#{purchase.id}{purchase.nroFactura && <span className="mt-0.5 block text-xs font-normal text-slate-500">Factura {purchase.nroFactura}</span>}</td>
                        <td className="px-5 py-3.5 text-slate-600">{purchase.proveedor}</td>
                        <td className="px-5 py-3.5 text-slate-600">{purchase.sucursal}</td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-slate-500">{new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeZone: "America/La_Paz" }).format(new Date(purchase.createdAt))}</td>
                        <td className="px-5 py-3.5 text-slate-600">{purchase.estado}</td>
                        <td className="px-5 py-3.5 text-right tabular-nums text-slate-800">{money.format(purchase.totalPagar)}</td>
                        <td className="px-5 py-3.5 text-right tabular-nums text-slate-800">{money.format(purchase.totalSaldo)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="px-5 py-10 text-center text-sm text-slate-500"><ClipboardList size={22} className="mx-auto mb-2 text-slate-300" />No hay compras en el periodo.</p>}
          </section>
        </>
      )}
    </div>
  );
}
