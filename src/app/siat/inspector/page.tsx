"use client";

import { Fragment, FormEvent, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, RefreshCw, Search } from "lucide-react";

type Branch = { id: number; nombre: string };
type InspectorRecord = {
  id: number;
  invoiceId: number;
  invoiceNumber: string | null;
  invoiceDate: string;
  customer: string | null;
  nitCi: string | null;
  amount: number;
  invoiceState: string;
  invoiceType: string;
  branchId: number | null;
  branch: string;
  cuf: string | null;
  receptionCode: string | null;
  state: string;
  emissionCode: number | null;
  responseSummary: string | null;
  createdAt: string;
  updatedAt: string;
};
type Filters = { buscar: string; estado: string; desde: string; hasta: string; sucursalId: string };
type InspectorData = {
  branches: Branch[];
  records: InspectorRecord[];
  page: number;
  pageSize: number;
  total: number;
  pages: number;
  summary: { pending: number; sent: number; accepted: number; rejected: number; errors: number };
  serverTime: string;
};

const emptyFilters: Filters = { buscar: "", estado: "", desde: "", hasta: "", sucursalId: "" };
const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const dateTime = new Intl.DateTimeFormat("es-BO", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/La_Paz",
});
const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
const emissionLabels: Record<number, string> = { 1: "En línea", 2: "Fuera de línea", 3: "Masiva" };

function stateClass(state: string) {
  if (state === "ACEPTADA") return "bg-emerald-50 text-emerald-700";
  if (state === "RECHAZADA" || state === "ERROR") return "bg-rose-50 text-rose-700";
  if (state === "ENVIADA") return "bg-sky-50 text-sky-700";
  return "bg-amber-50 text-amber-800";
}

export default function SiatInspectorPage() {
  const [draft, setDraft] = useState<Filters>(emptyFilters);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [page, setPage] = useState(1);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [data, setData] = useState<InspectorData | null>(null);
  const [loadedQuery, setLoadedQuery] = useState("");
  const [error, setError] = useState("");

  const query = useMemo(() => {
    const params = new URLSearchParams({ pagina: String(page) });
    for (const [key, value] of Object.entries(filters)) {
      if (value.trim()) params.set(key, value.trim());
    }
    return params.toString();
  }, [filters, page]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(`/api/siat/inspector?${query}`, { cache: "no-store" });
        const result = await response.json() as InspectorData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo consultar el monitor SIAT.");
        if (active) {
          setData(result);
          setError("");
        }
      } catch (loadError) {
        if (active) {
          setData(null);
          setError(loadError instanceof Error ? loadError.message : "No se pudo consultar el monitor SIAT.");
        }
      } finally {
        if (active) setLoadedQuery(query);
      }
    };
    void load();
    const refreshTimer = window.setInterval(() => { void load(); }, 30_000);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
    };
  }, [query, refreshVersion]);

  const loading = loadedQuery !== query;

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.desde && draft.hasta && draft.desde > draft.hasta) {
      setError("La fecha inicial no puede ser posterior a la fecha final.");
      return;
    }
    setPage(1);
    setFilters({ ...draft });
  }

  function exportCsv() {
    if (!data?.records.length) return;
    const rows = [
      ["Factura", "Fecha", "Sucursal", "Cliente", "NIT/CI", "Monto", "Estado factura", "Estado SIAT", "CUF", "Código recepción", "Tipo emisión", "Última actualización", "Respuesta"],
      ...data.records.map((record) => [
        record.invoiceNumber ?? `#${record.invoiceId}`,
        record.invoiceDate,
        record.branch,
        record.customer ?? "",
        record.nitCi ?? "",
        record.amount.toFixed(2),
        record.invoiceState,
        record.state,
        record.cuf ?? "",
        record.receptionCode ?? "",
        record.emissionCode ? emissionLabels[record.emissionCode] ?? String(record.emissionCode) : "",
        record.updatedAt,
        record.responseSummary ?? "",
      ]),
    ];
    const blob = new Blob(["\uFEFF", rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `monitor-siat-pagina-${page}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function updateDraft(key: keyof Filters, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Impuestos</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Monitor de Envíos SIAT</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-500">Consulta los estados y respuestas SIAT registrados por sucursal. El monitor se actualiza cada 30 segundos y no envía ni reintenta documentos.</p>
        </div>
        <button type="button" onClick={() => setRefreshVersion((value) => value + 1)} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw size={15} /> Actualizar ahora</button>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          ["Pendientes", data?.summary.pending ?? 0, "bg-amber-50 text-amber-800"],
          ["Enviadas", data?.summary.sent ?? 0, "bg-sky-50 text-sky-700"],
          ["Aceptadas", data?.summary.accepted ?? 0, "bg-emerald-50 text-emerald-700"],
          ["Rechazadas", data?.summary.rejected ?? 0, "bg-rose-50 text-rose-700"],
          ["Errores", data?.summary.errors ?? 0, "bg-rose-50 text-rose-700"],
        ].map(([label, count, color]) => <article key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-medium text-slate-500">{label}</p><p className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-lg font-bold tabular-nums ${color}`}>{Number(count).toLocaleString("es-BO")}</p></article>)}
      </section>

      <form onSubmit={applyFilters} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-6">
        <label className="text-xs font-medium text-slate-600 sm:col-span-2">Buscar factura, cliente, CUF o código de recepción
          <input value={draft.buscar} maxLength={100} onChange={(event) => updateDraft("buscar", event.target.value)} placeholder="Número de factura, CUF…" className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
        </label>
        <label className="text-xs font-medium text-slate-600">Estado SIAT
          <select value={draft.estado} onChange={(event) => updateDraft("estado", event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="">Todos</option><option value="PENDIENTE">Pendiente</option><option value="ENVIADA">Enviada</option><option value="ACEPTADA">Aceptada</option><option value="RECHAZADA">Rechazada</option><option value="ERROR">Error</option></select>
        </label>
        <label className="text-xs font-medium text-slate-600">Sucursal
          <select value={draft.sucursalId} onChange={(event) => updateDraft("sucursalId", event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="">Todas las asignadas</option>{data?.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}</select>
        </label>
        <label className="text-xs font-medium text-slate-600">Desde<input type="date" value={draft.desde} max={draft.hasta || undefined} onChange={(event) => updateDraft("desde", event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
        <label className="text-xs font-medium text-slate-600">Hasta<input type="date" value={draft.hasta} min={draft.desde || undefined} onChange={(event) => updateDraft("hasta", event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
        <div className="flex gap-2 sm:col-span-2 xl:col-span-6">
          <button type="submit" className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"><Search size={15} /> Aplicar filtros</button>
          <button type="button" onClick={() => { setDraft(emptyFilters); setFilters(emptyFilters); setPage(1); setError(""); }} className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Limpiar</button>
          <button type="button" onClick={exportCsv} disabled={!data?.records.length} className="ml-auto inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Download size={15} /> Exportar página</button>
        </div>
      </form>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-800">Facturas fiscalizadas</h2>
          <span className="ml-auto text-xs text-slate-500">{loading ? "Actualizando…" : `${data?.total.toLocaleString("es-BO") ?? 0} resultados · actualización ${data?.serverTime ? dateTime.format(new Date(data.serverTime)) : "—"}`}</span>
        </div>
        {loading && !data ? <p className="px-5 py-12 text-center text-sm text-slate-500">Consultando registros SIAT…</p> : (data?.records.length ?? 0) === 0 ? <p className="px-5 py-12 text-center text-sm text-slate-500">No hay registros SIAT para los filtros seleccionados.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3 font-medium">Factura / fecha</th><th className="px-4 py-3 font-medium">Sucursal / cliente</th><th className="px-4 py-3 text-right font-medium">Monto</th><th className="px-4 py-3 font-medium">Estado SIAT</th><th className="px-4 py-3 font-medium">Recepción / emisión</th><th className="px-4 py-3 font-medium">Actualizado</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{data!.records.map((record) => (
                <Fragment key={record.id}>
                  <tr className="align-top">
                    <td className="px-4 py-3.5"><button type="button" onClick={() => setExpandedId((current) => current === record.id ? null : record.id)} className="text-left font-semibold text-emerald-800 hover:underline">{record.invoiceNumber ?? `Factura #${record.invoiceId}`}</button><span className="mt-1 block text-xs text-slate-500">{dateTime.format(new Date(record.invoiceDate))}</span>{record.cuf && <span className="mt-1 block max-w-[190px] truncate font-mono text-[10px] text-slate-400" title={record.cuf}>{record.cuf.slice(0, 24)}…</span>}</td>
                    <td className="px-4 py-3.5"><span className="block text-slate-700">{record.branch}</span><span className="text-xs text-slate-500">{record.customer ?? "Consumidor final"}{record.nitCi ? ` · ${record.nitCi}` : ""}</span></td>
                    <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-slate-800">{money.format(record.amount)}</td>
                    <td className="px-4 py-3.5"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${stateClass(record.state)}`}>{record.state}</span><span className="mt-1 block text-xs text-slate-500">Factura: {record.invoiceState}</span></td>
                    <td className="px-4 py-3.5"><span className="block text-slate-700">{record.receptionCode ?? "Sin código"}</span><span className="text-xs text-slate-500">{record.emissionCode ? emissionLabels[record.emissionCode] ?? `Código ${record.emissionCode}` : "Tipo no registrado"}</span></td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">{dateTime.format(new Date(record.updatedAt))}</td>
                  </tr>
                  {expandedId === record.id && <tr><td colSpan={6} className="border-t border-slate-100 bg-slate-50 px-5 py-4 text-xs text-slate-700"><p><strong>CUF:</strong> <span className="break-all font-mono">{record.cuf ?? "No generado"}</span></p><p className="mt-2"><strong>Respuesta SIAT:</strong> {record.responseSummary ?? "No hay mensaje resumido disponible."}</p><p className="mt-2"><strong>Fecha de registro:</strong> {dateTime.format(new Date(record.createdAt))}</p></td></tr>}
                </Fragment>
              ))}</tbody>
            </table>
          </div>
        )}
        {!loading && (data?.pages ?? 0) > 1 && <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3"><button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 disabled:opacity-40"><ChevronLeft size={14} /> Anterior</button><span className="text-xs text-slate-500">Página {data?.page ?? page} de {data?.pages ?? 1}</span><button type="button" disabled={page >= (data?.pages ?? 1)} onClick={() => setPage((value) => value + 1)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 disabled:opacity-40">Siguiente <ChevronRight size={14} /></button></div>}
      </section>
    </div>
  );
}
