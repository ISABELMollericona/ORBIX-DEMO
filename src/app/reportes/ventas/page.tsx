"use client";

import { useEffect, useState } from "react";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { stackLabels } from "@/app/reportes/stack-labels";
import { BotonesExportar } from "@/components/exportar";

type Data = {
  total: number;
  count: number;
  listTruncated?: boolean;
  average: number;
  today: number;
  days: { fecha: string; cantidad: number; total: number }[];
  products: { nombre: string; cantidad: number; monto: number }[];
  customers: { nombre: string; cantidad: number; total: number }[];
  list: { id: number; numero: string; fecha: string; cliente: string; total: number; estado: string }[];
  error?: string;
};
type Column = { title: string; align?: "text-center" | "text-right" };

const tabs = ["Ventas por Día", "Top Productos", "Top Clientes", "Listado"] as const;
type Tab = (typeof tabs)[number];

const columns: Record<Tab, Column[]> = {
  "Ventas por Día": [{ title: "FECHA" }, { title: "CANTIDAD", align: "text-center" }, { title: "TOTAL (BS)", align: "text-right" }],
  "Top Productos": [{ title: "#" }, { title: "PRODUCTO" }, { title: "CANTIDAD", align: "text-center" }, { title: "MONTO (BS)", align: "text-right" }],
  "Top Clientes": [{ title: "#" }, { title: "CLIENTE" }, { title: "FACTURAS", align: "text-center" }, { title: "TOTAL (BS)", align: "text-right" }],
  Listado: [{ title: "#" }, { title: "Nº FACTURA" }, { title: "FECHA" }, { title: "CLIENTE" }, { title: "TOTAL", align: "text-right" }, { title: "ESTADO", align: "text-center" }],
};

const money = (value: number) => `Bs ${value.toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const boliviaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());

function rowsFor(tab: Tab, data: Data): (string | number)[][] {
  if (tab === "Ventas por Día") return data.days.map((day) => [day.fecha, day.cantidad, money(day.total)]);
  if (tab === "Top Productos") return data.products.map((product, index) => [index + 1, product.nombre, product.cantidad, money(product.monto)]);
  if (tab === "Top Clientes") return data.customers.map((customer, index) => [index + 1, customer.nombre, customer.cantidad, money(customer.total)]);
  return data.list.map((invoice, index) => [index + 1, invoice.numero, invoice.fecha, invoice.cliente, money(invoice.total), invoice.estado]);
}

export default function SalesDashboardPage() {
  const [from, setFrom] = useState(() => `${boliviaToday().slice(0, 8)}01`);
  const [to, setTo] = useState(boliviaToday);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<Tab>("Ventas por Día");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const touch = useTouchLayout() !== "desktop";

  useEffect(() => {
    let active = true;
    const timeout = window.setTimeout(() => {
      void fetch(`/api/reportes/ventas-resumen?${new URLSearchParams({ from, to, search })}`, { cache: "no-store" })
        .then(async (response) => {
          const result = (await response.json()) as Data;
          if (!response.ok) throw new Error(result.error);
          if (!active) return;
          setData(result);
          setError("");
        })
        .catch((loadError: unknown) => {
          if (active) setError(loadError instanceof Error && loadError.message ? loadError.message : "No se pudo cargar el reporte.");
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [from, to, search]);

  const cards = [
    { label: "Total Ventas", value: money(data?.total ?? 0) },
    { label: "Facturas Emitidas", value: String(data?.count ?? 0) },
    { label: "Promedio por Venta", value: money(data?.average ?? 0) },
    { label: "Ventas del Día", value: money(data?.today ?? 0) },
  ];
  const rows = data ? rowsFor(tab, data) : [];
  const input = "h-8 rounded border border-slate-300 bg-white px-2 text-sm";

  return (
    <div className="space-y-3 ga-root">
      <div className="flex flex-wrap items-center gap-2 ga-filters">
        <input type="date" aria-label="Fecha desde" value={from} onChange={(event) => setFrom(event.target.value)} className={input} />
        <input type="date" aria-label="Fecha hasta" value={to} onChange={(event) => setTo(event.target.value)} className={input} />
        <input type="text" aria-label="Buscar factura o cliente" placeholder="Buscar factura/cliente..." value={search} onChange={(event) => setSearch(event.target.value)} className={`${input} w-56`} />
        <BotonesExportar className="ml-auto max-w-full" disabled={!data} informe={() => ({
          title: tab === "Listado" ? "Listado de ventas" : tab,
          tables: [{ headers: columns[tab].map((column) => column.title), rows }],
          summary: [["Período", `${from.split("-").reverse().join("/")} al ${to.split("-").reverse().join("/")}`], ...(search ? [["Búsqueda", search] as [string, string]] : []), ...cards.map((card): [string, string] => [card.label, card.value])],
        })} />
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {tab === "Listado" && data?.listTruncated && <p role="status" className="text-sm text-amber-700">El listado muestra solo las 500 ventas más recientes. Los totales cuentan todas.</p>}
      <div className="grid gap-2 md:grid-cols-4 ga-kpis">
        {cards.map((card) => (
          <div key={card.label} className="rounded-[10px] bg-white p-4 text-center shadow-sm">
            <p className="text-xs text-slate-500">{card.label}</p>
            <p className="mt-1 text-2xl font-bold text-slate-800">{card.value}</p>
          </div>
        ))}
      </div>
      <div>
        {touch && (
          <select aria-label="Sección del reporte" value={tab} onChange={(event) => setTab(event.target.value as Tab)} className="ga-tab-select">
            {tabs.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        )}
        <div role="tablist" className="flex flex-wrap gap-1 ga-tablist">
          {tabs.map((name) => (
            <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)} className={`rounded-t-md border border-b-0 px-4 py-2 text-sm ${tab === name ? "border-slate-200 bg-white font-semibold text-slate-800" : "border-transparent text-[var(--orbix-brand)]"}`}>
              {name}
            </button>
          ))}
        </div>
        <div className={`max-h-[420px] overflow-auto rounded-b-lg border border-slate-200 bg-white p-2 ga-scroll ${tab === "Listado" ? "" : "ga-narrow"}`}>
          <table className={`w-full text-[13px] ${tab === "Listado" ? "ga-stack" : ""}`} style={stackLabels(columns[tab].map((column) => column.title))}>
            <thead>
              <tr>
                {columns[tab].map((column) => (
                  <th key={column.title} className={`sticky top-0 bg-[var(--orbix-brand)] px-2 py-2 text-left text-white ${column.align ?? ""}`}>{column.title}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-b border-slate-100">
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className={`px-2 py-1.5 ${columns[tab][cellIndex].align ?? ""}`}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
