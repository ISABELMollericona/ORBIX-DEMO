"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FilePlus2,
  LoaderCircle,
  Search,
  Send,
  X,
} from "lucide-react";
import { ModuleToolbar } from "@/components/module-toolbar";

type Note = {
  id: number;
  tipo: "CREDITO" | "DEBITO";
  nroNota: string | null;
  nombreRazonSocial: string | null;
  nitCiCex: string | null;
  glosaObservacion: string | null;
  estado: string;
  estadoSiat: string | null;
  cuf: string | null;
  fechaNota: string | null;
  createdAt: string;
  importeFactura: number | null;
  descuentoGeneral: number | null;
  totalFactura: number | null;
  importeDevolucion: number | null;
  descuentoDevolucion: number | null;
  totalDevolucion: number | null;
  factura: {
    id: number;
    numeroFactura: string | null;
    fecha: string;
    nombreCliente: string | null;
    nitCi: string | null;
    montoTotal: number;
    sucursal: string | null;
  } | null;
};
type Invoice = {
  id: number;
  numeroFactura: string | null;
  fecha: string;
  nitCi: string | null;
  nombreCliente: string | null;
  total: number;
  descuento: number;
  montoTotal: number;
  sucursalId: number | null;
  siatFactura: { cuf: string | null; estado: string } | null;
};
type NotesData = {
  records: Note[];
  invoices: Invoice[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
  siat: { configured: boolean; emissionAvailable: boolean };
};
type Filters = { buscar: string; tipo: string; estado: string; desde: string; hasta: string };
type NoteForm = {
  tipo: "CREDITO" | "DEBITO";
  idFactura: string;
  importeDevolucion: string;
  descuentoDevolucion: string;
  glosaObservacion: string;
};
type NotesPanelTab = "notas" | "facturas";

const emptyFilters: Filters = { buscar: "", tipo: "", estado: "", desde: "", hasta: "" };
const emptyForm: NoteForm = {
  tipo: "CREDITO",
  idFactura: "",
  importeDevolucion: "",
  descuentoDevolucion: "0",
  glosaObservacion: "",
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
const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

function noteStatusClass(status: string) {
  if (status === "ACTIVA") return "bg-emerald-100 text-emerald-800";
  if (status === "PENDIENTE_SIAT" || status.startsWith("PENDIENTE")) return "bg-amber-100 text-amber-900";
  if (status === "ANULADA" || status === "RECHAZADA") return "bg-rose-100 text-rose-800";
  return "bg-slate-100 text-slate-700";
}

function noteStatusLabel(status: string) {
  const labels: Record<string, string> = {
    BORRADOR: "Borrador",
    PENDIENTE_SIAT: "Pendiente SIAT",
    ACTIVA: "Registrada",
    ANULADA: "Anulada",
    RECHAZADA: "Rechazada",
  };
  return labels[status] ?? status.replaceAll("_", " ");
}

export default function NotesPage() {
  const [draftFilters, setDraftFilters] = useState<Filters>(emptyFilters);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [data, setData] = useState<NotesData | null>(null);
  const [loadedQuery, setLoadedQuery] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [form, setForm] = useState<NoteForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedNote, setSelectedNote] = useState<Note | null>(null);
  const [panelVisible, setPanelVisible] = useState(true);
  const [panelTab, setPanelTab] = useState<NotesPanelTab>("notas");
  const [panelSearch, setPanelSearch] = useState("");

  const query = useMemo(() => {
    const params = new URLSearchParams({ pagina: String(page) });
    for (const [key, value] of Object.entries(filters)) {
      if (value.trim()) params.set(key, value.trim());
    }
    return params.toString();
  }, [filters, page]);
  const requestKey = `${query}:${refreshKey}`;

  useEffect(() => {
    let active = true;
    void fetch(`/api/notas-credito-debito?${query}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as NotesData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar las notas.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setData(result);
        setError("");
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setData(null);
        setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar las notas.");
      })
      .finally(() => {
        if (active) setLoadedQuery(requestKey);
      });
    return () => { active = false; };
  }, [query, requestKey]);

  const loading = loadedQuery !== requestKey;
  const selectedInvoice = data?.invoices.find((invoice) => String(invoice.id) === form.idFactura) ?? null;

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draftFilters.desde && draftFilters.hasta && draftFilters.desde > draftFilters.hasta) {
      setError("La fecha inicial no puede ser posterior a la fecha final.");
      return;
    }
    setError("");
    setPage(1);
    setFilters({ ...draftFilters });
  }

  function updateFilter(key: keyof Filters, value: string) {
    setDraftFilters((current) => ({ ...current, [key]: value }));
  }

  function openCreate(invoiceId?: number) {
    setForm({ ...emptyForm, idFactura: invoiceId ? String(invoiceId) : "" });
    setError("");
    setSuccess("");
    setCreateOpen(true);
  }

  function updateForm<Key extends keyof NoteForm>(key: Key, value: NoteForm[Key]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function saveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/notas-credito-debito", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          idFactura: Number(form.idFactura),
          importeDevolucion: Number(form.importeDevolucion),
          descuentoDevolucion: Number(form.descuentoDevolucion || 0),
        }),
      });
      const result = await response.json() as { error?: string; message?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo registrar la nota.");
      setCreateOpen(false);
      setSuccess(result.message || "Nota registrada como pendiente de emisión SIAT.");
      setPage(1);
      setRefreshKey((value) => value + 1);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo registrar la nota.");
    } finally {
      setSaving(false);
    }
  }

  function exportCsv() {
    if (!data?.records.length) return;
    const rows = [
      ["ID", "Tipo", "N.º nota", "Factura", "Cliente", "NIT/CI", "Fecha", "Importe factura", "Importe nota", "Estado", "Estado SIAT", "CUF"],
      ...data.records.map((note) => [
        note.id,
        note.tipo,
        note.nroNota ?? `Nota #${note.id}`,
        note.factura?.numeroFactura ?? "—",
        note.nombreRazonSocial ?? "Consumidor final",
        note.nitCiCex ?? "",
        dateTime.format(new Date(note.fechaNota ?? note.createdAt)),
        note.totalFactura ?? 0,
        note.totalDevolucion ?? 0,
        noteStatusLabel(note.estado),
        note.estadoSiat ?? "Sin envío",
        note.cuf ?? "",
      ]),
    ];
    const blob = new Blob(["\uFEFF", rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `notas-credito-debito-pagina-${page}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const noteCount = data?.records.length ?? 0;
  const creditCount = data?.records.filter((note) => note.tipo === "CREDITO").length ?? 0;
  const debitCount = data?.records.filter((note) => note.tipo === "DEBITO").length ?? 0;
  const pendingCount = data?.records.filter((note) => note.estado === "PENDIENTE_SIAT").length ?? 0;
  const creditLimit = selectedInvoice?.montoTotal ?? 0;
  const enteredAmount = Number(form.importeDevolucion);
  const enteredDiscount = Number(form.descuentoDevolucion || 0);
  const noteTotal = Math.max(0, enteredAmount - enteredDiscount);
  const panelQuery = panelSearch.trim().toLocaleLowerCase("es");
  const panelNotes = (data?.records ?? []).filter((note) =>
    `${note.id} ${note.nroNota ?? ""} ${note.factura?.numeroFactura ?? ""} ${note.nombreRazonSocial ?? ""} ${note.nitCiCex ?? ""}`
      .toLocaleLowerCase("es").includes(panelQuery),
  );
  const panelInvoices = (data?.invoices ?? []).filter((invoice) =>
    `${invoice.numeroFactura ?? ""} ${invoice.nombreCliente ?? ""} ${invoice.nitCi ?? ""}`
      .toLocaleLowerCase("es").includes(panelQuery),
  );

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--orbix-brand)]">Ventas</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Notas de crédito y débito</h1>
          <p className="mt-1 text-xs text-slate-500">Consulta, preparación y seguimiento de notas asociadas a facturas aceptadas por SIAT.</p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <ModuleToolbar
            links={[
              { label: "Ventas", href: "/ventas" },
              { label: "Cotizaciones", href: "/cotizaciones" },
              { label: "Compras", href: "/compras" },
              { label: "Productos", href: "/productos" },
              { label: "Inventario", href: "/inventario" },
              { label: "Informes / Kardex", href: "/inventario/reportes" },
            ]}
            panelVisible={panelVisible}
            onTogglePanel={() => setPanelVisible((visible) => !visible)}
          />
          <button
            type="button"
            onClick={() => openCreate()}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--orbix-brand)] px-3 text-xs font-semibold text-white hover:opacity-90"
          >
            <FilePlus2 size={14} /> Nueva nota
          </button>
          <button
            type="button"
            disabled={!data?.records.length}
            onClick={exportCsv}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download size={14} /> Exportar
          </button>
        </div>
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

      <div className="flex flex-col gap-4 xl:h-[calc(100vh-220px)] xl:min-h-[560px] xl:flex-row">
        <main className={`min-w-0 space-y-4 xl:overflow-y-auto ${panelVisible ? "flex-1 xl:w-[42%] xl:flex-none" : "w-full"}`}>
          <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-700" />
            <p>
              {data?.siat.configured
                ? "Hay credenciales SIAT configuradas, pero el emisor de notas de crédito/débito aún no está integrado. Los registros nuevos quedarán pendientes y no se reportarán como emitidos."
                : "Faltan credenciales SIAT y el emisor de notas de crédito/débito aún no está integrado. Los registros nuevos quedarán pendientes; no se realizará un envío fiscal."}
            </p>
          </div>

          <section className="grid gap-2 sm:grid-cols-2 xl:grid-cols-2">
          {[
            ["Notas en esta página", String(noteCount)],
            ["Créditos en página", String(creditCount)],
            ["Débitos en página", String(debitCount)],
            ["Pendientes en página", String(pendingCount)],
          ].map(([label, value]) => (
            <article key={label} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-sm">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{loading ? "…" : value}</p>
            </article>
          ))}
          </section>

          <form onSubmit={applyFilters} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="grid items-end gap-2 sm:grid-cols-2 lg:grid-cols-2">
          <label className="text-[11px] font-medium text-slate-600">
            Tipo de nota
            <select
              value={draftFilters.tipo}
              onChange={(event) => updateFilter("tipo", event.target.value)}
              className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">Todos</option>
              <option value="CREDITO">Crédito</option>
              <option value="DEBITO">Débito</option>
            </select>
          </label>
          <label className="text-[11px] font-medium text-slate-600">
            Estado
            <select
              value={draftFilters.estado}
              onChange={(event) => updateFilter("estado", event.target.value)}
              className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">Todos</option>
              <option value="PENDIENTE_SIAT">Pendiente SIAT</option>
              <option value="ACTIVA">Registrada</option>
              <option value="ANULADA">Anulada</option>
              <option value="RECHAZADA">Rechazada</option>
              <option value="BORRADOR">Borrador</option>
            </select>
          </label>
          <label className="text-[11px] font-medium text-slate-600">
            Desde
            <input
              type="date"
              value={draftFilters.desde}
              max={draftFilters.hasta || undefined}
              onChange={(event) => updateFilter("desde", event.target.value)}
              className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2 text-xs"
            />
          </label>
          <label className="text-[11px] font-medium text-slate-600">
            Hasta
            <input
              type="date"
              value={draftFilters.hasta}
              min={draftFilters.desde || undefined}
              onChange={(event) => updateFilter("hasta", event.target.value)}
              className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2 text-xs"
            />
          </label>
          <label className="text-[11px] font-medium text-slate-600">
            Buscar nota / factura / cliente / NIT
            <input
              value={draftFilters.buscar}
              maxLength={100}
              onChange={(event) => updateFilter("buscar", event.target.value)}
              placeholder="Escribe para buscar…"
              className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2.5 text-xs"
            />
          </label>
          <button
            type="submit"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-[var(--orbix-brand)] px-4 text-xs font-semibold text-white hover:opacity-90"
          >
            <Search size={14} /> Buscar
          </button>
        </div>
          </form>
        </main>

        {panelVisible && (
        <aside className="flex min-h-[520px] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm xl:min-h-0 xl:w-[58%] xl:flex-none">
          <div role="tablist" aria-label="Panel de notas" className="flex shrink-0 border-b border-slate-200 bg-slate-50">
            {([
              ["notas", "Notas"],
              ["facturas", "Facturas"],
            ] as const).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={panelTab === tab}
                onClick={() => { setPanelTab(tab); setPanelSearch(""); }}
                className={`flex-1 border-b-2 px-4 py-3 text-xs font-semibold ${panelTab === tab ? "border-[var(--orbix-brand)] bg-white text-[var(--orbix-brand)]" : "border-transparent text-slate-500 hover:bg-white hover:text-slate-800"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 p-3">
            <input
              value={panelSearch}
              onChange={(event) => setPanelSearch(event.target.value)}
              aria-label={`Buscar ${panelTab}`}
              placeholder={panelTab === "notas" ? "Buscar nota, factura o cliente…" : "Buscar factura o cliente…"}
              className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 px-3 text-xs"
            />
            {panelTab === "notas" && (
              <span className="shrink-0 text-[10px] text-slate-500">{panelNotes.length} / {data?.total ?? 0}</span>
            )}
          </div>
          {panelTab === "notas" && <section className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-700">Historial de notas</h2>
          <span className="text-[11px] text-slate-500">
            {loading ? "Consultando…" : `${panelNotes.length} de ${data?.total.toLocaleString("es-BO") ?? 0} registros`}
          </span>
        </div>
        {loading ? (
          <div className="flex h-48 items-center justify-center gap-2 text-xs text-slate-500">
            <LoaderCircle size={15} className="animate-spin" /> Consultando notas…
          </div>
        ) : panelNotes.length === 0 ? (
          <p className="px-4 py-12 text-center text-xs text-slate-500">
            {data?.records.length ? "No hay notas que coincidan con la búsqueda." : "No hay notas para los filtros seleccionados. Las nuevas notas requieren una factura SIAT aceptada."}
          </p>
        ) : (
          <div className="max-h-[calc(100vh-430px)] min-h-[260px] overflow-auto">
            <table className="w-full min-w-[1330px] border-collapse text-left text-[11px]">
              <thead className="sticky top-0 z-10 bg-[var(--orbix-brand)] text-[9px] uppercase tracking-wide text-white">
                <tr>
                  <th className="w-16 border-r border-white/20 px-2 py-2 text-center font-semibold">N.º</th>
                  <th className="w-28 border-r border-white/20 px-2 py-2 font-semibold">Tipo</th>
                  <th className="w-32 border-r border-white/20 px-2 py-2 font-semibold">N.º nota</th>
                  <th className="w-32 border-r border-white/20 px-2 py-2 font-semibold">Factura origen</th>
                  <th className="w-48 border-r border-white/20 px-2 py-2 font-semibold">Cliente</th>
                  <th className="w-32 border-r border-white/20 px-2 py-2 font-semibold">NIT / CI</th>
                  <th className="w-36 border-r border-white/20 px-2 py-2 font-semibold">Fecha</th>
                  <th className="w-32 border-r border-white/20 px-2 py-2 text-right font-semibold">Factura (Bs)</th>
                  <th className="w-32 border-r border-white/20 px-2 py-2 text-right font-semibold">Nota (Bs)</th>
                  <th className="w-36 border-r border-white/20 px-2 py-2 font-semibold">Estado</th>
                  <th className="w-36 border-r border-white/20 px-2 py-2 font-semibold">Estado SIAT</th>
                  <th className="w-36 px-2 py-2 text-center font-semibold">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {panelNotes.map((note, index) => (
                  <tr
                    key={note.id}
                    className={`border-b border-slate-200 ${index % 2 ? "bg-slate-50" : "bg-white"} hover:bg-[var(--orbix-brand-soft)]`}
                  >
                    <td className="px-2 py-1.5 text-center text-slate-500">#{note.id}</td>
                    <td className="px-2 py-1.5 font-medium text-slate-800">{note.tipo === "CREDITO" ? "Crédito" : "Débito"}</td>
                    <td className="px-2 py-1.5 text-slate-800">{note.nroNota ?? `Nota #${note.id}`}</td>
                    <td className="px-2 py-1.5 text-slate-700">{note.factura?.numeroFactura ?? "—"}</td>
                    <td className="px-2 py-1.5 text-slate-700">{note.nombreRazonSocial ?? "Consumidor final"}</td>
                    <td className="px-2 py-1.5 text-slate-600">{note.nitCiCex ?? "—"}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-slate-600">{dateTime.format(new Date(note.fechaNota ?? note.createdAt))}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-700">{money.format(note.totalFactura ?? 0)}</td>
                    <td className="px-2 py-1.5 text-right font-semibold tabular-nums text-slate-800">{money.format(note.totalDevolucion ?? 0)}</td>
                    <td className="px-2 py-1.5">
                      <span className={`inline-flex rounded px-1.5 py-0.5 text-[9px] font-semibold ${noteStatusClass(note.estado)}`}>
                        {noteStatusLabel(note.estado)}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-slate-600">{note.estadoSiat?.replaceAll("_", " ") ?? "Sin envío"}</td>
                    <td className="px-2 py-1.5">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          aria-label={`Ver nota ${note.id}`}
                          onClick={() => setSelectedNote(note)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                        >
                          <Eye size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={!data?.siat.emissionAvailable || note.estado !== "PENDIENTE_SIAT"}
                          title={data?.siat.configured
                            ? "El emisor SIAT de notas aún no está integrado."
                            : "Faltan credenciales SIAT y el emisor de notas aún no está integrado."}
                          className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 px-2 text-[10px] font-semibold text-slate-400 disabled:cursor-not-allowed"
                        >
                          <Send size={11} /> Emitir SIAT
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2">
          <span className="text-[10px] text-slate-500">Cada página muestra hasta {data?.pageSize ?? 25} notas.</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-[10px] font-semibold text-slate-700 disabled:opacity-40"
            >
              <ChevronLeft size={13} /> Anterior
            </button>
            <span className="whitespace-nowrap text-[10px] text-slate-500">Página {data?.page ?? page} de {data?.pages ?? 1}</span>
            <button
              type="button"
              disabled={page >= (data?.pages ?? 1) || loading}
              onClick={() => setPage((value) => value + 1)}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-[10px] font-semibold text-slate-700 disabled:opacity-40"
            >
              Siguiente <ChevronRight size={13} />
            </button>
          </div>
        </div>
          </section>}
          {panelTab === "facturas" && (
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-[var(--orbix-brand)] text-[10px] uppercase tracking-wide text-white">
                  <tr><th className="px-3 py-2.5">Factura</th><th className="px-3 py-2.5">Cliente</th><th className="px-3 py-2.5">NIT / CI</th><th className="px-3 py-2.5">Fecha</th><th className="px-3 py-2.5 text-right">Total (Bs)</th><th className="px-3 py-2.5 text-center">Acción</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {panelInvoices.map((invoice, index) => (
                    <tr key={invoice.id} className={index % 2 ? "bg-slate-50" : "bg-white"}>
                      <td className="px-3 py-2 font-medium">{invoice.numeroFactura ?? `Factura #${invoice.id}`}</td>
                      <td className="px-3 py-2">{invoice.nombreCliente ?? "Consumidor final"}</td>
                      <td className="px-3 py-2">{invoice.nitCi ?? "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{dateTime.format(new Date(invoice.fecha))}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{money.format(invoice.montoTotal)}</td>
                      <td className="px-3 py-1.5 text-center">
                        <button type="button" onClick={() => openCreate(invoice.id)} className="rounded-md bg-[var(--orbix-brand)] px-2.5 py-1.5 text-[10px] font-semibold text-white hover:opacity-90">Nueva nota</button>
                      </td>
                    </tr>
                  ))}
                  {panelInvoices.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">{data?.invoices.length ? "No hay facturas que coincidan." : "No hay facturas aceptadas disponibles."}</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </aside>
        )}
      </div>

      {createOpen && (
        <div
          className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) setCreateOpen(false);
          }}
        >
          <section role="dialog" aria-modal="true" aria-labelledby="create-note-title" className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <h2 id="create-note-title" className="text-base font-semibold text-slate-950">Preparar nota para SIAT</h2>
                <p className="mt-1 text-xs text-slate-500">Solo se permite asociar facturas aceptadas por SIAT de tus sucursales.</p>
              </div>
              <button type="button" disabled={saving} onClick={() => setCreateOpen(false)} aria-label="Cerrar" className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-50">
                <X size={17} />
              </button>
            </div>
            <form onSubmit={saveNote} className="space-y-4 p-4">
              {error && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-[11px] font-medium text-slate-600">
                  Tipo de nota
                  <select required value={form.tipo} onChange={(event) => updateForm("tipo", event.target.value === "DEBITO" ? "DEBITO" : "CREDITO")} className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs">
                    <option value="CREDITO">Nota de crédito</option>
                    <option value="DEBITO">Nota de débito</option>
                  </select>
                </label>
                <label className="text-[11px] font-medium text-slate-600">
                  Factura origen
                  <select required value={form.idFactura} onChange={(event) => updateForm("idFactura", event.target.value)} className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs">
                    <option value="">Seleccionar factura aceptada</option>
                    {data?.invoices.map((invoice) => (
                      <option key={invoice.id} value={invoice.id}>
                        {invoice.numeroFactura ?? `Factura #${invoice.id}`} · {invoice.nombreCliente ?? "Consumidor final"} · {money.format(invoice.montoTotal)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[11px] font-medium text-slate-600">
                  Número de nota
                  <input readOnly value="Se asigna al emitir por SIAT" className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-slate-50 px-2 text-xs text-slate-500" />
                </label>
                <label className="text-[11px] font-medium text-slate-600">
                  Fecha de factura
                  <input readOnly value={selectedInvoice ? dateTime.format(new Date(selectedInvoice.fecha)) : ""} className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-slate-50 px-2 text-xs text-slate-500" />
                </label>
                <label className="text-[11px] font-medium text-slate-600">
                  Cliente / razón social
                  <input readOnly value={selectedInvoice?.nombreCliente ?? ""} className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-slate-50 px-2 text-xs text-slate-500" />
                </label>
                <label className="text-[11px] font-medium text-slate-600">
                  NIT / CI
                  <input readOnly value={selectedInvoice?.nitCi ?? ""} className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-slate-50 px-2 text-xs text-slate-500" />
                </label>
              </div>
              {data?.invoices.length === 0 && (
                <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  No hay facturas aceptadas por SIAT en las sucursales asignadas que puedan usarse como origen.
                </p>
              )}
              {selectedInvoice && (
                <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4">
                  <div><p className="text-[10px] uppercase text-slate-500">Importe factura</p><p className="mt-1 text-sm font-semibold">{money.format(selectedInvoice.total)}</p></div>
                  <div><p className="text-[10px] uppercase text-slate-500">Descuento factura</p><p className="mt-1 text-sm font-semibold">{money.format(selectedInvoice.descuento)}</p></div>
                  <div><p className="text-[10px] uppercase text-slate-500">Total factura</p><p className="mt-1 text-sm font-semibold">{money.format(selectedInvoice.montoTotal)}</p></div>
                  <div><p className="text-[10px] uppercase text-slate-500">Total de la nota</p><p className="mt-1 text-sm font-semibold">{money.format(noteTotal)}</p></div>
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-[11px] font-medium text-slate-600">
                  Importe de la nota (Bs)
                  <input
                    required
                    type="number"
                    min="0.01"
                    max={form.tipo === "CREDITO" ? creditLimit : 1_000_000}
                    step="0.01"
                    value={form.importeDevolucion}
                    onChange={(event) => updateForm("importeDevolucion", event.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2 text-xs"
                  />
                </label>
                <label className="text-[11px] font-medium text-slate-600">
                  Descuento de la nota (Bs)
                  <input
                    required
                    type="number"
                    min="0"
                    max={enteredAmount || 1_000_000}
                    step="0.01"
                    value={form.descuentoDevolucion}
                    onChange={(event) => updateForm("descuentoDevolucion", event.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2 text-xs"
                  />
                </label>
                <label className="text-[11px] font-medium text-slate-600 sm:col-span-2">
                  Motivo / glosa
                  <textarea
                    required
                    minLength={3}
                    maxLength={500}
                    value={form.glosaObservacion}
                    onChange={(event) => updateForm("glosaObservacion", event.target.value)}
                    className="mt-1 min-h-20 w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs"
                    placeholder="Describe el motivo de la nota"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
                <p className="max-w-lg text-[10px] leading-4 text-amber-800">
                  La emisión SIAT aún no está conectada. Esta acción guardará la nota como pendiente, sin CUF ni efecto de emisión fiscal.
                </p>
                <div className="flex gap-2">
                  <button type="button" disabled={saving} onClick={() => setCreateOpen(false)} className="h-9 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700 disabled:opacity-50">Cancelar</button>
                  <button
                    type="submit"
                    disabled={saving || !selectedInvoice || !form.glosaObservacion.trim() || !Number.isFinite(enteredAmount) || enteredAmount <= 0 || enteredAmount > (form.tipo === "CREDITO" ? creditLimit : 1_000_000) || Number(form.descuentoDevolucion) > enteredAmount}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--orbix-brand)] px-3 text-xs font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {saving ? <LoaderCircle size={13} className="animate-spin" /> : null}
                    {saving ? "Guardando…" : "Guardar pendiente SIAT"}
                  </button>
                </div>
              </div>
            </form>
          </section>
        </div>
      )}

      {selectedNote && (
        <div
          className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedNote(null);
          }}
        >
          <section role="dialog" aria-modal="true" aria-labelledby="note-detail-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--orbix-brand)]">{selectedNote.tipo === "CREDITO" ? "Nota de crédito" : "Nota de débito"}</p>
                <h2 id="note-detail-title" className="mt-1 text-base font-semibold text-slate-950">{selectedNote.nroNota ?? `Nota #${selectedNote.id}`}</h2>
              </div>
              <button type="button" onClick={() => setSelectedNote(null)} aria-label="Cerrar detalle" className="rounded p-1 text-slate-500 hover:bg-slate-100"><X size={17} /></button>
            </div>
            <div className="grid gap-3 p-4 text-xs sm:grid-cols-2">
              <p><span className="text-slate-500">Factura origen:</span> <strong>{selectedNote.factura?.numeroFactura ?? "—"}</strong></p>
              <p><span className="text-slate-500">Fecha:</span> <strong>{dateTime.format(new Date(selectedNote.fechaNota ?? selectedNote.createdAt))}</strong></p>
              <p><span className="text-slate-500">Cliente:</span> <strong>{selectedNote.nombreRazonSocial ?? "Consumidor final"}</strong></p>
              <p><span className="text-slate-500">NIT/CI:</span> <strong>{selectedNote.nitCiCex ?? "—"}</strong></p>
              <p><span className="text-slate-500">Estado:</span> <strong>{noteStatusLabel(selectedNote.estado)}</strong></p>
              <p><span className="text-slate-500">Estado SIAT:</span> <strong>{selectedNote.estadoSiat?.replaceAll("_", " ") ?? "Sin envío"}</strong></p>
              <p><span className="text-slate-500">Importe factura:</span> <strong>{money.format(selectedNote.totalFactura ?? 0)}</strong></p>
              <p><span className="text-slate-500">Importe nota:</span> <strong>{money.format(selectedNote.totalDevolucion ?? 0)}</strong></p>
              <p className="sm:col-span-2"><span className="text-slate-500">CUF:</span> <strong className="break-all">{selectedNote.cuf ?? "Aún no asignado"}</strong></p>
              <p className="sm:col-span-2"><span className="text-slate-500">Glosa:</span> <strong>{selectedNote.glosaObservacion ?? "—"}</strong></p>
            </div>
            <div className="flex justify-end border-t border-slate-200 px-4 py-3">
              <button type="button" onClick={() => setSelectedNote(null)} className="h-9 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700">Cerrar</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
