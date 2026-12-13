"use client";

import { useEffect, useRef, useState } from "react";
import { BarChart3, Box, Download, Filter, Landmark, Search } from "lucide-react";
import { BranchViewSelect } from "@/components/branch-view-select";
import { PrintPreview, tableReportHtml } from "@/components/print-preview";
import { exportXlsx } from "@/lib/export-xlsx";
import { toast } from "@/lib/notify";
import { stackLabels } from "@/app/reportes/stack-labels";

type Tone = "success" | "warning" | "danger" | "info" | "primary";
type Cell = string | number | { t: string | number; tone?: Tone; badge?: boolean; bold?: boolean };
type Report =
  | { kind: "table"; title: string; headers: string[]; rows: Cell[][]; banner?: { count: number; countText: string; value: string; valueText: string } }
  | { kind: "pl"; title: string; ingresos: number; cogs: number; bruta: number; margenBruto: number; gastos: number; operacional: number; margenOperacional: number; impuestos: number; neta: number }
  | { kind: "cash"; title: string; entradas: number; salidas: number; neto: number; variacion: number };
type Data = { error?: string; branches: Array<{ id: number; nombre: string }>; view: string; company: string; report?: Report };

const panels = [
  { title: "Reportes de Ventas", icon: BarChart3, border: "border-l-[#4e73df]", color: "text-[#4e73df]", items: [["ventas-vendedor", "Vendedores"], ["top-10", "Top 10 Productos"], ["margenes", "Márgenes de Ganancia"], ["clientes", "Por Cliente"]] },
  { title: "Reportes de Inventario", icon: Box, border: "border-l-[#17a2b8]", color: "text-[#17a2b8]", items: [["sin-movimiento", "Sin Movimiento"], ["vencible", "Stock Vencible"], ["categorias", "Por Categoría"], ["rotacion", "Rotación"]] },
  { title: "Reportes Financieros", icon: Landmark, border: "border-l-[#1cc88a]", color: "text-[#1cc88a]", items: [["p-l", "Estado Resultados"], ["flujo-caja", "Flujo de Caja"], ["rentabilidad", "Rentabilidad"]] },
];
const badgeTones: Record<Tone, string> = {
  success: "bg-green-600 text-white",
  warning: "bg-amber-400 text-slate-900",
  danger: "bg-red-600 text-white",
  info: "bg-cyan-500 text-white",
  primary: "bg-blue-600 text-white",
};
const textTones: Record<Tone, string> = { success: "text-green-700", warning: "text-amber-600", danger: "text-red-600", info: "text-cyan-700", primary: "text-blue-700" };

const bs = (value: number) => `Bs. ${value.toFixed(2)}`;
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());
const text = (cell: Cell) => String(typeof cell === "object" ? cell.t : cell);

export default function AdvancedReportsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [view, setView] = useState("");
  const [from, setFrom] = useState(() => `${today().slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const [format, setFormat] = useState("csv");
  const [type, setType] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [confirming, setConfirming] = useState(false);
  const [preview, setPreview] = useState<{ title: string; html: string } | null>(null);
  const latest = useRef(0);

  async function load(nextType: string, nextView = view) {
    const request = ++latest.current;
    setType(nextType);
    setReport(null);
    setStatus("loading");
    try {
      const response = await fetch(`/api/analisis/reportes?${new URLSearchParams({ tipo: nextType, inicio: from, fin: to, ver: nextView })}`, { cache: "no-store" });
      const result = (await response.json()) as Data;
      if (!response.ok || !result.report) throw new Error(result.error);
      if (request !== latest.current) return;
      setData(result);
      setReport(result.report);
      setStatus("idle");
    } catch {
      if (request === latest.current) setStatus("error");
    }
  }

  // Sucursales para «Ver datos de:».
  useEffect(() => {
    let active = true;
    fetch("/api/analisis/reportes", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as Data;
        if (active && response.ok) setData(result);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // Como en CHAVIX, solo se exportan las tablas con encabezado que hay en pantalla.
  async function runExport() {
    setConfirming(false);
    if (!report || report.kind !== "table" || report.rows.length === 0) {
      toast("El reporte no tiene datos para exportar en el período seleccionado.", "warning");
      return;
    }
    const rows = report.rows.map((row) => row.map(text));
    const name = `reporte-${type}-${today()}`;
    if (format === "pdf") {
      setPreview({ title: report.title, html: tableReportHtml({ company: data?.company ?? "ORBIX", title: report.title, headers: report.headers, rows, summary: [["Período", `${from} al ${to}`]] }) });
    } else if (format === "excel") {
      await exportXlsx([report.headers, ...rows], name, "Reporte");
    } else {
      const csv = [report.headers, ...rows].map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\r\n");
      const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${name}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  const control = "mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm font-normal normal-case";
  const label = "text-xs font-bold uppercase text-slate-600";

  return (
    <div className="space-y-4 ga-root ga-dashboard-root">
      {data && data.branches.length > 0 && (
        <BranchViewSelect branches={data.branches} value={view || data.view} onChange={(value) => { setView(value); if (type) void load(type, value); }} />
      )}
      <header className="flex flex-col justify-between gap-4 border-b border-slate-300 pb-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-semibold">Reportes Personalizados Avanzados</h1>
          <p className="mt-1 text-sm text-slate-500">Análisis detallado de ventas, inventario y finanzas</p>
        </div>
        <button type="button" onClick={() => (type ? setConfirming(true) : toast("Selecciona un tipo de reporte primero.", "warning"))} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white"><Download size={15} /> Exportar Todo</button>
      </header>

      <div className="gf-report-grid grid gap-3 lg:grid-cols-3">
        {panels.map((panel) => (
          <section key={panel.title} className={`rounded-md border border-l-4 border-slate-200 bg-white p-4 shadow-sm ${panel.border}`}>
            <p className={`flex items-center gap-1.5 text-xs font-bold uppercase ${panel.color}`}><panel.icon size={14} /> {panel.title}</p>
            <p className="mt-1 font-bold text-slate-800">{panel.items.length} Análisis Disponibles</p>
            <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-200 text-sm">
              {panel.items.map(([value, name]) => (
                <li key={value}>
                  <button type="button" onClick={() => void load(value)} className={`w-full py-1.5 text-left hover:underline ${panel.color} ${type === value ? "font-bold" : ""}`}>{name}</button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <section className="rounded-md border border-slate-200 bg-white shadow-sm">
        <h2 className="flex items-center gap-2 border-b-2 border-blue-600 bg-slate-50 px-4 py-2 font-semibold"><Filter size={15} /> Filtros</h2>
        <div className="gf-filters grid items-end gap-3 p-4 sm:grid-cols-4">
          <label className={label}>Fecha Inicial<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className={control} /></label>
          <label className={label}>Fecha Final<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className={control} /></label>
          <label className={label}>Formato Exportación
            <select value={format} onChange={(event) => setFormat(event.target.value)} className={control}>
              <option value="csv">CSV</option>
              <option value="excel">Excel</option>
              <option value="pdf">PDF</option>
            </select>
          </label>
          <button type="button" onClick={() => (type ? void load(type) : toast("Selecciona un reporte primero", "warning"))} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-cyan-600 px-3 text-sm font-semibold text-white"><Search size={15} /> Aplicar Filtros</button>
        </div>
      </section>

      {status === "error" ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">Error al cargar reporte</p>
      ) : status === "loading" ? (
        <section className="rounded-md border border-slate-200 bg-white py-12 text-center text-sm text-slate-500">Cargando reporte...</section>
      ) : !report ? (
        <section className="rounded-md border border-slate-200 bg-white py-12 text-center text-sm text-slate-500">
          <BarChart3 size={40} className="mx-auto mb-3 text-slate-300" />
          Selecciona un reporte del panel superior para ver los detalles
        </section>
      ) : (
        <section className="overflow-hidden rounded-md border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b-2 border-blue-600 bg-slate-50 px-4 py-2">
            <h2 className="font-semibold">{report.title}</h2>
            <button type="button" aria-label="Exportar reporte" onClick={() => setConfirming(true)} className="rounded border border-blue-600 p-1.5 text-blue-600"><Download size={14} /></button>
          </div>
          <ReportBody report={report} />
        </section>
      )}

      {confirming && (
        <div className="orbix-modal-overlay fixed inset-0 z-[60] grid place-items-center bg-slate-950/50 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="export-title" className="orbix-modal w-full max-w-sm rounded-xl bg-white p-5 shadow-2xl">
            <h2 id="export-title" className="text-lg font-semibold text-slate-900">Exportar Reporte</h2>
            <p className="mt-2 text-sm text-slate-700">¿Deseas exportar este reporte?</p>
            <p className="mt-1 text-xs text-slate-500">Se descargará en formato <strong>{format.toUpperCase()}</strong></p>
            <div className="orbix-modal-actions mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirming(false)} className="h-9 rounded-lg bg-slate-500 px-4 text-sm font-semibold text-white">Cancelar</button>
              <button type="button" onClick={() => void runExport()} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white">Exportar</button>
            </div>
          </section>
        </div>
      )}
      {preview && <PrintPreview title={preview.title} html={preview.html} onClose={() => setPreview(null)} />}
    </div>
  );
}

function ReportBody({ report }: { report: Report }) {
  if (report.kind === "pl") {
    const line = (name: string, value: string, tone = "", strong = false) => (
      <tr key={name} className={strong ? "bg-slate-50" : ""}>
        <td className="py-2 pr-3 font-semibold">{name}</td>
        <td className={`py-2 text-right tabular-nums ${tone}`}>{value}</td>
      </tr>
    );
    return (
      <div className="grid gap-6 p-4 text-sm md:grid-cols-2">
        <table className="w-full self-start"><tbody className="divide-y divide-slate-100">
          {line("Ingresos Totales", bs(report.ingresos), "font-bold text-green-700")}
          {line("(-) Costo de Bienes Vendidos", bs(report.cogs), "text-red-600")}
          {line("Ganancia Bruta", bs(report.bruta), "font-bold", true)}
          {line("Margen Bruto %", `${report.margenBruto.toFixed(2)}%`)}
        </tbody></table>
        <table className="w-full self-start"><tbody className="divide-y divide-slate-100">
          {line("(-) Gastos Operacionales", bs(report.gastos), "text-red-600")}
          {line("Ganancia Operacional", bs(report.operacional), "font-bold", true)}
          {line("Margen Operacional %", `${report.margenOperacional.toFixed(2)}%`)}
          {line("(-) Impuestos estimados (IT 3% + IUE 25%)", bs(report.impuestos), "text-red-600")}
          {line("GANANCIA NETA", bs(report.neta), "text-lg font-bold text-green-700", true)}
        </tbody></table>
      </div>
    );
  }
  if (report.kind === "cash") {
    const width = report.entradas > 0 ? Math.min(100, Math.max(0, (report.neto / report.entradas) * 100)) : 0;
    return (
      <div className="space-y-4 p-4">
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-md border border-green-600 p-4">
            <p className="text-sm font-semibold text-green-700">ENTRADAS DE CAJA</p>
            <p className="text-2xl font-bold text-green-700">{bs(report.entradas)}</p>
            <p className="text-xs text-slate-500">Total de depósitos registrados</p>
          </div>
          <div className="rounded-md border border-red-600 p-4">
            <p className="text-sm font-semibold text-red-600">SALIDAS DE CAJA</p>
            <p className="text-2xl font-bold text-red-600">{bs(report.salidas)}</p>
            <p className="text-xs text-slate-500">Compras + salidas manuales del período</p>
          </div>
        </div>
        <div className="rounded-md border border-blue-600 p-4">
          <p className="text-sm font-semibold">FLUJO NETO</p>
          <p className="text-3xl font-bold text-blue-700">{bs(report.neto)}</p>
          <div className="mt-2 h-3 overflow-hidden rounded bg-slate-200"><div className="h-full bg-blue-600" style={{ width: `${width}%` }} /></div>
          <p className="mt-1 text-xs text-slate-500">Variación: {report.variacion.toFixed(2)}%</p>
        </div>
      </div>
    );
  }
  return (
    <>
      {report.banner && (
        <p className={`px-4 py-2.5 text-sm ${report.banner.countText.startsWith("lotes") ? "bg-amber-50 text-amber-900" : "bg-cyan-50 text-cyan-900"}`}>
          <strong>{report.banner.count}</strong> {report.banner.countText} | <strong>{report.banner.value}</strong> {report.banner.valueText}
        </p>
      )}
      <div className="max-h-[32rem] overflow-auto ga-scroll">
        <table className={`w-full min-w-[700px] text-left text-sm ${report.headers.length <= 4 ? "ga-narrow-table" : "ga-stack"}`} style={stackLabels(report.headers)}>
          <thead className="sticky top-0 bg-slate-100 text-xs text-slate-700">
            <tr>
              {report.headers.map((header, index) => (
                <th key={header} className={`px-4 py-2.5 font-semibold ${index > 0 && typeof report.rows[0]?.[index] !== "undefined" && isNumeric(report.rows[0][index]) ? "text-right" : ""}`}>{header}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {report.rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="even:bg-slate-50">
                {row.map((cell, index) => {
                  const style = typeof cell === "object" ? cell : null;
                  return (
                    <td key={index} className={`px-4 py-2 ${index > 0 && isNumeric(cell) ? "text-right tabular-nums" : ""}`}>
                      <span className={style?.badge ? `rounded px-1.5 py-0.5 text-xs font-bold ${badgeTones[style.tone ?? "primary"]}` : `${style?.tone ? textTones[style.tone] : ""} ${style?.bold ? "font-bold" : ""}`}>{text(cell)}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function isNumeric(cell: Cell) {
  return /^(Bs\. )?-?\d+(\.\d+)?(%| días)?$/.test(text(cell));
}
