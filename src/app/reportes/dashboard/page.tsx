"use client";

import { useEffect, useState } from "react";

type DashboardData = {
  branches: Array<{ id: number; nombre: string }>;
  sales: { count: number; total: number; invoices: Array<{ id: number; numeroFactura: string | null; montoTotal: number; nombreCliente: string | null; fecha: string }> };
  purchases: { count: number; total: number; paid: number; balance: number; records: Array<{ id: number; nroFactura: string | null; totalPagar: number; totalSaldo: number; createdAt: string }> };
  inventory: { products: number; units: number; costValue: number; lowStock: number; outOfStock: number; rows: Array<{ id: number; nombre: string; units: number; minimum: number; state: string }> };
  receivables: { count: number; debt: number; paid: number; balance: number };
  payables: { count: number; debt: number; paid: number; balance: number };
};
const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });

export default function AdvancedReportsPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [branch, setBranch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    const params = new URLSearchParams();
    if (branch) params.set("branch", branch);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (search.trim()) params.set("search", search.trim());
    const response = await fetch(`/api/reportes?${params}`, { cache: "no-store" });
    const result = await response.json() as DashboardData & { error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudo cargar el reporte.");
    setData(result);
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/reportes", { cache: "no-store" })
      .then(async (response) => { const result = await response.json() as DashboardData & { error?: string }; if (!response.ok) throw new Error(result.error || "No se pudo cargar el reporte."); if (active) setData(result); })
      .catch((loadError: unknown) => { if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo cargar el reporte."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <div className="space-y-7">
      <header><p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Análisis</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Reportes avanzados</h1><p className="mt-2 max-w-3xl text-sm text-slate-500">Consolidado real de ventas, compras, inventario y cuentas por cobrar/pagar según las sucursales asignadas.</p></header>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      <form onSubmit={(event) => { event.preventDefault(); setLoading(true); setError(""); void load().catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : "No se pudo cargar el reporte.")).finally(() => setLoading(false)); }} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-5">
        <label className="text-xs font-medium text-slate-600">Sucursal<select value={branch} onChange={(event) => setBranch(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="">Todas las asignadas</option>{data?.branches.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
        <label className="text-xs font-medium text-slate-600">Desde<input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
        <label className="text-xs font-medium text-slate-600">Hasta<input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
        <label className="text-xs font-medium text-slate-600">Buscar<input value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} placeholder="Factura, proveedor, producto…" className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
        <button disabled={loading} className="h-10 self-end rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50">{loading ? "Consultando…" : "Actualizar"}</button>
      </form>
      {loading ? <p className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Calculando reporte…</p> : data && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {[["Ventas", data.sales.count, data.sales.total], ["Compras", data.purchases.count, data.purchases.total], ["Inventario", data.inventory.products, data.inventory.costValue], ["Por cobrar", data.receivables.count, data.receivables.balance], ["Por pagar", data.payables.count, data.payables.balance]].map(([label, count, value]) => <article key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-2 text-xl font-bold tabular-nums text-slate-950">{typeof value === "number" ? money.format(value) : value}</p><p className="mt-1 text-xs text-slate-500">{Number(count).toLocaleString("es-BO")} registros</p></article>)}
          </section>
          <section className="grid gap-4 md:grid-cols-2">
            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold text-slate-900">Inventario consolidado</h2><div className="mt-4 grid grid-cols-3 gap-3 text-center"><div><p className="text-lg font-bold">{data.inventory.units.toLocaleString("es-BO")}</p><p className="text-xs text-slate-500">Unidades</p></div><div><p className="text-lg font-bold">{data.inventory.lowStock}</p><p className="text-xs text-slate-500">Stock bajo</p></div><div><p className="text-lg font-bold">{data.inventory.outOfStock}</p><p className="text-xs text-slate-500">Sin stock</p></div></div></article>
            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold text-slate-900">Saldo financiero</h2><div className="mt-4 grid grid-cols-2 gap-3"><div><p className="text-xs text-slate-500">Por cobrar</p><p className="mt-1 text-lg font-bold">{money.format(data.receivables.balance)}</p></div><div><p className="text-xs text-slate-500">Por pagar</p><p className="mt-1 text-lg font-bold">{money.format(data.payables.balance)}</p></div></div></article>
          </section>
        </>
      )}
    </div>
  );
}
