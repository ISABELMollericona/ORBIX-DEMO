"use client";

import { useEffect, useState } from "react";
import { Download, RotateCw } from "lucide-react";
import { BranchViewSelect } from "@/components/branch-view-select";
import { confirmDialog, toast } from "@/lib/notify";
import { useTouchLayout } from "@/lib/use-touch-layout";

type Item = {
  idProducto: number;
  producto: string;
  clasificacion: "A" | "B" | "C";
  cantidad: number;
  monto: number;
  porcentaje: number;
  valorInventario: number;
};
type Data = {
  error?: string;
  branches: Array<{ id: number; nombre: string }>;
  view: string;
  items: Item[];
  stats: Record<"A" | "B" | "C", { cantidad: number; ventas: number }>;
  totalProductos: number;
  totalVentas: number;
};

const money = (value: number) => `Bs ${value.toFixed(2)}`;
const cardColors = { A: "from-[#e74c3c] to-[#c0392b]", B: "from-[#f39c12] to-[#d68910]", C: "from-[#27ae60] to-[#219653]" };
const badgeColors = {
  A: "bg-[rgba(231,76,60,0.15)] text-[#e74c3c]",
  B: "bg-[rgba(243,156,18,0.15)] text-[#f39c12]",
  C: "bg-[rgba(39,174,96,0.15)] text-[#27ae60]",
};
const groups = [["A", "Clase A (80%)"], ["B", "Clase B (15%)"], ["C", "Clase C (5%)"], ["", "Todas"]] as const;
const endpoint = "/api/analisis/clasificacion-abc";

async function request<T>(query: Record<string, string>, init?: RequestInit) {
  const response = await fetch(`${endpoint}?${new URLSearchParams(query)}`, { cache: "no-store", ...init });
  const result = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || "No se pudo cargar el análisis ABC.");
  return result;
}

const showError = (error: unknown) => toast(error instanceof Error ? error.message : "No se pudo cargar el análisis ABC.", "error");

export default function AbcClassificationPage() {
  const layout = useTouchLayout();
  const touch = layout !== "desktop";
  const mobile = layout === "mobile";
  const [data, setData] = useState<Data | null>(null);
  const [view, setView] = useState("");
  const [group, setGroup] = useState("");
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    request<Data>({ ver: view, clase: group })
      .then((result) => { if (active) setData(result); })
      .catch((error) => { if (active) showError(error); });
    return () => { active = false; };
  }, [view, group, version]);

  async function generate() {
    if (busy || !(await confirmDialog("¿Generar análisis ABC? (Basado en últimos 90 días)"))) return;
    setBusy(true);
    try {
      const result = await request<{ productos: number }>({ ver: view }, { method: "POST" });
      toast(`${result.productos} productos clasificados`, "success");
      setGroup("");
      setVersion((current) => current + 1);
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  async function showCritical() {
    try {
      const { criticos } = await request<{ criticos: number }>({ ver: view, criticos: "1" });
      if (criticos > 0) toast(`${criticos} productos Clase A con stock bajo\n\nRequieren reorden inmediato`, "warning");
      else toast("Todos los productos Clase A tienen stock adecuado", "success");
    } catch (error) {
      showError(error);
    }
  }

  async function exportCsv() {
    try {
      const result = await request<Data>({ ver: view, exportar: "1" });
      const amount = (value: number) => value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const cell = (value: string) => (/[;"\s]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
      const csv = [
        ["Producto", "Clasificación", "Monto Vendido", "Cantidad", "Porcentaje", "Valor Inventario"],
        ...result.items.map((item) => [item.producto, item.clasificacion, amount(item.monto), String(item.cantidad), `${amount(item.porcentaje)}%`, amount(item.valorInventario)]),
      ].map((row) => row.map(cell).join(";")).join("\n");
      const stamp = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/La_Paz", dateStyle: "short", timeStyle: "medium" })
        .format(new Date()).replace(" ", "_").replace(/:/g, "");
      const url = URL.createObjectURL(new Blob([`${csv}\n`], { type: "text/csv" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `clasificacion_abc_${stamp}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      showError(error);
    }
  }

  const secondary = "inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-500 px-3 text-sm font-semibold text-white disabled:opacity-50";

  return (
    <div className={`space-y-4 ${touch ? "ge-an" : ""}`}>
      {data && data.branches.length > 0 && <BranchViewSelect branches={data.branches} value={view || data.view} onChange={setView} />}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <h1 className="text-3xl font-semibold">Análisis ABC de Inventario</h1>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setVersion((current) => current + 1)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white"><RotateCw size={15} /> Actualizar</button>
          <button type="button" disabled={busy} onClick={() => void generate()} className={secondary}>Generar Análisis</button>
          <button type="button" onClick={() => void exportCsv()} className={secondary}><Download size={15} /> Exportar</button>
        </div>
      </header>

      <div className={`grid gap-3 sm:grid-cols-3 ${touch ? "ge-abc-stats" : ""}`}>
        {(["A", "B", "C"] as const).map((value) => (
          <section key={value} className={`rounded-lg bg-gradient-to-br p-4 text-center text-white shadow ${cardColors[value]}`}>
            <p className="text-2xl font-bold">{data?.stats[value].cantidad ?? 0}</p>
            <p className="mt-1 text-xs font-semibold opacity-90">Clase {value} (Productos)</p>
            <p className="text-xs opacity-80">Ventas: {money(data?.stats[value].ventas ?? 0)}</p>
          </section>
        ))}
      </div>

      <div className={`flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-white p-3 ${touch ? "ge-abc-groups" : ""}`}>
        {groups.map(([value, label]) => (
          <button key={label} type="button" onClick={() => setGroup(value)} className={secondary}>{label}</button>
        ))}
        <button type="button" onClick={() => void showCritical()} className={secondary}>Críticos</button>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {mobile && (
          <div className="ge-cards">
            {data?.items.map((item) => (
              <article key={item.idProducto} className="ge-card" data-abc={item.clasificacion}>
                <header>
                  <strong>{item.producto}</strong>
                  <span className={`rounded px-2.5 py-1 font-bold ${badgeColors[item.clasificacion]}`}>{item.clasificacion}</span>
                </header>
                <div className="ge-card-grid">
                  <div><span>Cantidad vendida</span><b>{item.cantidad}</b></div>
                  <div><span>% Ventas</span><b>{item.porcentaje.toFixed(2)}%</b></div>
                  <div><span>Monto vendido</span><b>{money(item.monto)}</b></div>
                  <div><span>Valor inventario</span><b>{money(item.valorInventario)}</b></div>
                </div>
              </article>
            ))}
          </div>
        )}
        <div className={`overflow-x-auto ${touch ? "ge-table-wrap" : ""}`}>
          <table className="w-full min-w-[800px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Producto</th>
                <th className="px-4 py-3 font-medium">Clasificación</th>
                <th className="px-4 py-3 text-center font-medium">Cantidad Vendida</th>
                <th className="px-4 py-3 text-right font-medium">Monto Vendido</th>
                <th className="px-4 py-3 text-center font-medium">% Ventas</th>
                <th className="px-4 py-3 text-right font-medium">Valor Inventario</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data?.items.map((item) => (
                <tr key={item.idProducto}>
                  <td className="px-4 py-2.5 font-semibold text-slate-800">{item.producto}</td>
                  <td className="px-4 py-2.5"><span className={`rounded px-2.5 py-1 font-bold ${badgeColors[item.clasificacion]}`}>{item.clasificacion}</span></td>
                  <td className="px-4 py-2.5 text-center tabular-nums">{item.cantidad}</td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{money(item.monto)}</td>
                  <td className="px-4 py-2.5 text-center tabular-nums">{item.porcentaje.toFixed(2)}%</td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{money(item.valorInventario)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!data ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">Cargando...</p>
        ) : data.items.length === 0 && (
          <p className="px-5 py-10 text-center text-sm text-slate-500">No hay datos</p>
        )}
      </section>

      <footer className="flex flex-wrap justify-between gap-3 rounded-md border border-slate-200 bg-white p-3 text-sm">
        <span>Total: {data?.totalProductos ?? 0} productos</span>
        <span className="text-emerald-700">Ventas Totales: {money(data?.totalVentas ?? 0)}</span>
      </footer>
    </div>
  );
}
