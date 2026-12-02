"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, PackageCheck, RefreshCw } from "lucide-react";

type PendingInvoice = {
  id: number;
  number: string | null;
  date: string;
  state: string;
  siatState: string | null;
  amount: number;
  customer: string | null;
  nitCi: string | null;
  branch: string;
};
type SiatPackage = {
  id: number;
  codigoEmision: number;
  cantidadFacturas: number;
  cantidadProcesadas: number;
  cantidadExitosas: number;
  cantidadRechazadas: number;
  codigoRecepcion: string | null;
  estadoPaquete: string;
  estadoEnvio: string;
  intentosEnvio: number;
  proximoReintento: string | null;
  createdAt: string;
  updatedAt: string;
};
type MassData = {
  summary: { pending: number; sent: number; packages: number; failedPackages: number };
  pendingInvoices: PendingInvoice[];
  packages: SiatPackage[];
};

const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const dateTime = new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/La_Paz" });

export default function SiatMassEmissionPage() {
  const [data, setData] = useState<MassData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadData() {
    const response = await fetch("/api/siat/masiva", { cache: "no-store" });
    const result = await response.json() as MassData & { error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudo consultar la emisión masiva.");
    setData(result);
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/siat/masiva", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as MassData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo consultar la emisión masiva.");
        if (active) setData(result);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo consultar la emisión masiva.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Impuestos</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Emisión Masiva SIAT</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-500">Consulta facturas pendientes y lotes registrados sin ejecutar envíos. El envío y la verificación todavía requieren integración SOAP con el SIN.</p>
        </div>
        <button type="button" disabled={loading} onClick={() => { setLoading(true); setError(""); void loadData().catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : "No se pudo actualizar.")).finally(() => setLoading(false)); }} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={15} /> Actualizar</button>
      </header>

      <p className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><AlertTriangle size={17} className="shrink-0" /> ORBIX no genera ni envía paquetes fiscales ficticios. Esta pantalla muestra únicamente facturas pendientes y paquetes ya registrados.</p>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

      {loading ? <p className="rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500">Consultando emisión masiva…</p> : data && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Pendientes", data.summary.pending, "bg-amber-50 text-amber-800"],
              ["Enviadas", data.summary.sent, "bg-emerald-50 text-emerald-700"],
              ["Lotes registrados", data.summary.packages, "bg-sky-50 text-sky-700"],
              ["Lotes con problema", data.summary.failedPackages, "bg-rose-50 text-rose-700"],
            ].map(([label, count, color]) => <article key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-xs font-medium text-slate-500">{label}</p><p className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-lg font-bold ${color}`}>{Number(count).toLocaleString("es-BO")}</p></article>)}
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-slate-800">Facturas pendientes por sucursal</h2></div>
            {data.pendingInvoices.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">No hay facturas pendientes en las sucursales asignadas.</p> : (
              <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3 font-medium">Factura</th><th className="px-4 py-3 font-medium">Sucursal / cliente</th><th className="px-4 py-3 font-medium">Estado</th><th className="px-4 py-3 text-right font-medium">Monto</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{data.pendingInvoices.map((invoice) => <tr key={invoice.id}><td className="px-4 py-3.5"><span className="block font-semibold text-slate-800">{invoice.number ?? `Factura #${invoice.id}`}</span><span className="text-xs text-slate-500">{dateTime.format(new Date(invoice.date))}</span></td><td className="px-4 py-3.5"><span className="block text-slate-700">{invoice.branch}</span><span className="text-xs text-slate-500">{invoice.customer ?? "Consumidor final"}{invoice.nitCi ? ` · ${invoice.nitCi}` : ""}</span></td><td className="px-4 py-3.5"><span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-800">{invoice.siatState ?? invoice.state}</span></td><td className="px-4 py-3.5 text-right font-semibold tabular-nums text-slate-800">{money.format(invoice.amount)}</td></tr>)}</tbody>
              </table></div>
            )}
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-slate-800">Lotes registrados</h2></div>
            {data.packages.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">Todavía no existen lotes SIAT registrados.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3 font-medium">Lote</th><th className="px-4 py-3 font-medium">Cantidad</th><th className="px-4 py-3 font-medium">Procesadas / exitosas / rechazadas</th><th className="px-4 py-3 font-medium">Recepción</th><th className="px-4 py-3 font-medium">Estado envío / paquete</th><th className="px-4 py-3 font-medium">Última actualización</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{data.packages.map((item) => <tr key={item.id}><td className="px-4 py-3.5"><span className="flex items-center gap-2 font-semibold text-slate-800"><PackageCheck size={15} className="text-emerald-700" /> Lote #{item.id}</span><span className="text-xs text-slate-500">Creado {dateTime.format(new Date(item.createdAt))}</span></td><td className="px-4 py-3.5 tabular-nums text-slate-700">{item.cantidadFacturas}</td><td className="px-4 py-3.5 tabular-nums text-slate-700">{item.cantidadProcesadas} / {item.cantidadExitosas} / {item.cantidadRechazadas}</td><td className="px-4 py-3.5 font-mono text-xs text-slate-600">{item.codigoRecepcion ?? "Sin código"}</td><td className="px-4 py-3.5"><span className="block text-slate-700">{item.estadoEnvio}</span><span className="text-xs text-slate-500">{item.estadoPaquete}</span></td><td className="px-4 py-3.5 text-xs text-slate-500">{dateTime.format(new Date(item.updatedAt))}</td></tr>)}</tbody>
            </table></div>}
          </section>
        </>
      )}
    </div>
  );
}
