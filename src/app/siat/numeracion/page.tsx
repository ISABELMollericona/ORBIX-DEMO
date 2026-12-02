"use client";

import { FormEvent, useEffect, useState } from "react";
import { AlertTriangle, Eye, Hash, Search } from "lucide-react";

type Branch = { id: number; nombre: string };
type Invoice = {
  id: number;
  number: string | null;
  date: string;
  state: string;
  siatState: string | null;
  amount: number;
  customer: string | null;
  nitCi: string | null;
  branchId: number | null;
  branch: string;
  editable: boolean;
};
type NumberingData = { branches: Branch[]; invoices: Invoice[]; lastNumber: number | null; nextNumber: number | null };
type Change = { id: number; before: string | null; after: string };

const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const dateTime = new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/La_Paz" });

export default function SiatNumberingPage() {
  const [data, setData] = useState<NumberingData | null>(null);
  const [search, setSearch] = useState("");
  const [onlyEditable, setOnlyEditable] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [mode, setMode] = useState<"UNO" | "CONSECUTIVO">("UNO");
  const [startNumber, setStartNumber] = useState("");
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [preview, setPreview] = useState<Change[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function loadNumbering() {
    const params = new URLSearchParams();
    if (search.trim()) params.set("buscar", search.trim());
    if (onlyEditable) params.set("soloEditables", "1");
    const response = await fetch(`/api/siat/numeracion?${params.toString()}`, { cache: "no-store" });
    const result = await response.json() as NumberingData & { error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudo consultar la numeración.");
    setData(result);
    if (!startNumber && result.nextNumber) setStartNumber(String(result.nextNumber));
  }

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (onlyEditable) params.set("soloEditables", "1");
    void fetch(`/api/siat/numeracion?${params.toString()}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as NumberingData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo consultar la numeración.");
        if (active) {
          setData(result);
          setStartNumber((current) => current || (result.nextNumber ? String(result.nextNumber) : ""));
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo consultar la numeración.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [onlyEditable]);

  function toggleInvoice(id: number) {
    setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }

  async function runNumbering(previewOnly: boolean) {
    setSaving(true);
    setError("");
    setSuccess("");
    setPreview(null);
    try {
      if (!selected.length) throw new Error("Selecciona al menos una factura.");
      if (mode === "UNO" && selected.length !== 1) throw new Error("El modo individual admite una sola factura.");
      if (!reason.trim()) throw new Error("Indica el motivo de la renumeración.");
      if (!previewOnly && confirmation !== "RENUMERAR") throw new Error("Escribe RENUMERAR para confirmar.");
      const response = await fetch("/api/siat/numeracion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          invoiceIds: selected,
          startNumber: Number(startNumber),
          reason,
          preview: previewOnly,
          confirmation,
        }),
      });
      const result = await response.json() as { error?: string; changes?: Change[] };
      if (!response.ok) throw new Error(result.error || "No se pudo procesar la numeración.");
      setPreview(result.changes ?? []);
      if (previewOnly) setSuccess("Vista previa generada. Ningún número fue cambiado.");
      else {
        setSuccess("Números fiscales asignados y operación registrada en auditoría.");
        setSelected([]);
        setConfirmation("");
        await loadNumbering();
      }
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "No se pudo procesar la numeración.");
    } finally {
      setSaving(false);
    }
  }

  async function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      await loadNumbering();
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "No se pudo buscar.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Impuestos</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Numeración de Facturas</h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-500">Asigna números fiscales manualmente solo a facturas pendientes, rechazadas o con error. Las facturas aceptadas o anuladas quedan bloqueadas.</p>
      </header>

      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><strong>Operación sensible:</strong> renumerar una factura requiere motivo, vista previa y confirmar con la palabra <strong>RENUMERAR</strong>.</p>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}

      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:grid-cols-[1fr_320px]">
        <div>
          <form onSubmit={applySearch} className="flex flex-col gap-2 sm:flex-row">
            <label className="relative flex-1"><Search size={15} className="absolute left-3 top-3 text-slate-400" /><input value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} placeholder="Número, cliente o NIT/CI" className="h-10 w-full rounded-xl border border-slate-200 pl-9 pr-3 text-sm" /></label>
            <button type="submit" className="h-10 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white">Buscar</button>
          </form>
          <label className="mt-3 flex items-center gap-2 text-xs font-medium text-slate-600"><input type="checkbox" checked={onlyEditable} onChange={(event) => setOnlyEditable(event.target.checked)} className="size-4 accent-emerald-700" /> Mostrar solo renumerables</label>

          <div className="mt-4 overflow-x-auto">
            {loading ? <p className="py-10 text-center text-sm text-slate-500">Cargando facturas…</p> : (data?.invoices.length ?? 0) === 0 ? <p className="py-10 text-center text-sm text-slate-500">No hay facturas para numerar.</p> : (
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-3 font-medium">Seleccionar</th><th className="px-3 py-3 font-medium">Número</th><th className="px-3 py-3 font-medium">Fecha / sucursal</th><th className="px-3 py-3 font-medium">Estado SIAT</th><th className="px-3 py-3 text-right font-medium">Monto</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{data!.invoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td className="px-3 py-3"><input type="checkbox" disabled={!invoice.editable} checked={selected.includes(invoice.id)} onChange={() => toggleInvoice(invoice.id)} className="size-4 accent-emerald-700 disabled:opacity-40" /></td>
                    <td className="px-3 py-3"><span className="block font-semibold text-slate-800">{invoice.number ?? `Factura #${invoice.id}`}</span><span className="text-xs text-slate-500">{invoice.customer ?? "Consumidor final"}</span></td>
                    <td className="px-3 py-3"><span className="block text-slate-700">{dateTime.format(new Date(invoice.date))}</span><span className="text-xs text-slate-500">{invoice.branch}</span></td>
                    <td className="px-3 py-3"><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${invoice.editable ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{invoice.siatState ?? "SIN REGISTRO"}</span><span className="mt-1 block max-w-[180px] text-[10px] text-slate-500">{invoice.editable ? "Renumerable" : "Bloqueada por estado"}</span></td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-800">{money.format(invoice.amount)}</td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </div>
        </div>

        <aside className="space-y-3 rounded-2xl bg-slate-50 p-4">
          <div className="flex items-center gap-2"><Hash size={17} className="text-emerald-700" /><h2 className="text-sm font-semibold text-slate-900">Asignación</h2></div>
          <p className="text-xs text-slate-500">Último usado: {data?.lastNumber ?? "ninguno"} · Próximo sugerido: {data?.nextNumber ?? "1"}</p>
          <label className="block text-xs font-medium text-slate-600">Modo<select value={mode} onChange={(event) => setMode(event.target.value as "UNO" | "CONSECUTIVO")} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="UNO">Una factura</option><option value="CONSECUTIVO">Consecutivo seleccionado</option></select></label>
          <label className="block text-xs font-medium text-slate-600">Número inicial<input type="number" min={1} max={2_000_000_000} value={startNumber} onChange={(event) => setStartNumber(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
          <label className="block text-xs font-medium text-slate-600">Motivo<input maxLength={200} minLength={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ej. corrección administrativa" className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
          <label className="block text-xs font-medium text-slate-600">Confirmación<input maxLength={20} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Escribe RENUMERAR" className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
          <p className="text-xs text-slate-500">{selected.length} factura(s) seleccionada(s)</p>
          <div className="grid gap-2">
            <button type="button" disabled={saving || selected.length === 0} onClick={() => void runNumbering(true)} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-50"><Eye size={15} /> Vista previa</button>
            <button type="button" disabled={saving || selected.length === 0 || confirmation !== "RENUMERAR"} onClick={() => void runNumbering(false)} className="h-10 rounded-xl bg-emerald-700 px-3 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Procesando…" : "Aplicar renumeración"}</button>
          </div>
        </aside>
      </section>

      {preview && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2"><AlertTriangle size={17} className="text-amber-700" /><h2 className="text-sm font-semibold text-slate-900">Vista previa de cambios</h2></div>
        {preview.length === 0 ? <p className="mt-3 text-sm text-slate-500">No hay cambios propuestos.</p> : <ul className="mt-3 space-y-2 text-sm">{preview.map((change) => <li key={change.id} className="rounded-lg border border-slate-100 px-3 py-2"><strong>Factura #{change.id}:</strong> {change.before ?? "sin número"} → {change.after}</li>)}</ul>}
      </section>}
    </div>
  );
}
