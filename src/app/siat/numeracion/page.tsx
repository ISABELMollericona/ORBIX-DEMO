"use client";

import { FormEvent, useEffect, useState } from "react";
import { AlertTriangle, Eye, Hash, Search } from "lucide-react";
import { useShowMore } from "@/components/show-more";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { BotonesExportar } from "@/components/exportar";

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

type CounterEnv = { ambiente: number; nombre: string; activo: boolean; ultimo: number; proximo: number; mayor_usado: number };
type CounterState = { ambientes: CounterEnv[]; historial: Array<{ fecha: string; usuario: string; ambiente: number; anterior: number | null; nuevo: number }>; puede_editar: boolean };

// Réplica de CHAVIX «Numeración de facturas SIAT»: contador propio por ambiente (último número usado).
function InvoiceCounterCard() {
  const [state, setState] = useState<CounterState | null>(null);
  const [values, setValues] = useState<Record<number, string>>({});
  const [loadError, setLoadError] = useState("");
  const [result, setResult] = useState<{ kind: "ok" | "err" | "info"; html: string } | null>(null);
  const [errAmb, setErrAmb] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const response = await fetch("/api/siat/numeracion/contador", { cache: "no-store" });
    const data = await response.json() as CounterState & { success?: boolean; message?: string };
    if (!response.ok || !data.success) { setLoadError(data.message || "sin permiso"); return; }
    setState(data);
    setValues(Object.fromEntries(data.ambientes.map((a) => [a.ambiente, String(a.ultimo)])));
  }
  useEffect(() => {
    let active = true;
    void fetch("/api/siat/numeracion/contador", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json() as CounterState & { success?: boolean; message?: string };
        if (!active) return;
        if (!response.ok || !data.success) { setLoadError(data.message || "sin permiso"); return; }
        setState(data);
        setValues(Object.fromEntries(data.ambientes.map((a) => [a.ambiente, String(a.ultimo)])));
      })
      .catch(() => { if (active) setLoadError("sin conexión"); });
    return () => { active = false; };
  }, []);

  async function save() {
    if (!state) return;
    setSaving(true);
    setErrAmb(null);
    try {
      const changed = state.ambientes.filter((a) => values[a.ambiente] !== String(a.ultimo));
      if (!changed.length) { setResult({ kind: "info", html: "No había cambios que guardar." }); return; }
      for (const a of changed) {
        const raw = values[a.ambiente];
        const response = await fetch("/api/siat/numeracion/contador", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ambiente: a.ambiente, ultimo: raw === "" ? null : Number(raw) }),
        });
        const data = await response.json() as { success?: boolean; message?: string; errores?: string[] };
        if (!data.success) {
          setErrAmb(a.ambiente);
          const errs = (data.errores ?? [data.message || "Error al guardar"]).map((e) => e.replace(/&/g, "&amp;").replace(/</g, "&lt;")).join("<br>");
          setResult({ kind: "err", html: `<strong>No se guardó el número de ${a.ambiente === 1 ? "Producción" : "Pruebas"}.</strong><br>${errs}` });
          return;
        }
      }
      await load();
      setResult({ kind: "ok", html: "<strong>Numeración guardada.</strong> La próxima factura usará el número indicado + 1." });
    } finally { setSaving(false); }
  }

  const palette = { ok: "border-emerald-200 bg-emerald-50 text-emerald-900", err: "border-rose-200 bg-rose-50 text-rose-800", info: "border-sky-200 bg-sky-50 text-sky-900" };
  return (
    <section className="max-w-[900px] rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
        <span className="flex size-9 items-center justify-center rounded-lg bg-sky-50 text-sky-800"><Hash size={16} /></span>
        <div><h2 className="text-sm font-bold text-slate-900">Numeración de facturas SIAT</h2><p className="text-[11px] text-slate-400">Contador propio de facturas, distinto de las notas de venta (que salen con el id de la venta)</p></div>
      </div>
      {loadError ? <p className="mt-3 text-xs text-slate-500">No se pudo cargar la numeración: {loadError}</p> : !state ? <p className="mt-3 text-xs text-slate-500">Cargando numeración…</p> : (
        <div className="mt-3">
          <p className="text-xs text-slate-500">Escriba el <strong>último número de factura ya usado</strong>: la próxima factura será ese número + 1. Las notas de venta no gastan este contador. Cada ambiente (Pruebas / Producción) lleva el suyo.</p>
          <table className="gg-counter-table mt-2 w-full text-left text-xs">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-2 py-2">Ambiente</th><th className="w-1/5 px-2 py-2">Último número usado *</th><th className="w-[18%] px-2 py-2">Próxima factura</th><th className="w-1/5 px-2 py-2">Mayor ya emitido</th></tr></thead>
            <tbody>{state.ambientes.map((a) => {
              const n = parseInt(values[a.ambiente] ?? "", 10);
              return (
                <tr key={a.ambiente} className="border-b border-slate-100">
                  <td className="px-2 py-2"><strong>{a.nombre}</strong> {a.activo && <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">ambiente activo</span>}</td>
                  <td className="px-2 py-2"><input type="number" min={0} step={1} readOnly={!state.puede_editar} value={values[a.ambiente] ?? ""} onChange={(event) => setValues((c) => ({ ...c, [a.ambiente]: event.target.value }))} className={`w-full rounded-md border px-2 py-1 font-mono text-xs ${errAmb === a.ambiente ? "border-rose-500 bg-rose-50" : "border-slate-300"}`} /></td>
                  <td className="px-2 py-2"><strong>{Number.isFinite(n) && n >= 0 ? `F-${String(n + 1).padStart(6, "0")}` : "—"}</strong></td>
                  <td className="px-2 py-2">{a.mayor_usado}</td>
                </tr>
              );
            })}</tbody>
          </table>
          <div className="gg-actions mt-3 flex">{state.puede_editar
            ? <button type="button" disabled={saving} onClick={() => void save()} className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">Guardar números</button>
            : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">Solo lectura: no tiene permiso para modificar la numeración</span>}</div>
          {result && <div className={`mt-3 rounded-md border px-3 py-2 text-[13px] ${palette[result.kind]}`} dangerouslySetInnerHTML={{ __html: result.html }} />}
          {state.historial.length > 0 && (
            <details className="mt-3"><summary className="cursor-pointer text-xs">Historial de cambios (últimos {state.historial.length})</summary>
              <ul className="mt-1 text-xs">{state.historial.map((x, i) => <li key={i} className="my-1">{x.fecha} — {x.usuario}: {x.ambiente === 1 ? "Producción" : "Pruebas"} {x.anterior ?? "∅"} → {x.nuevo}</li>)}</ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

export default function SiatNumberingPage() {
  const touchLayout = useTouchLayout();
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

  const invoiceList = useShowMore(data?.invoices ?? [], { resetKey: String(onlyEditable), desktop: 50 });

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

      <InvoiceCounterCard />

      {touchLayout === "mobile" && <p role="note" className="gg-consult-note">Modo consulta: la renumeración se realiza desde una tablet o computador.</p>}
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><strong>Operación sensible:</strong> renumerar una factura requiere motivo, vista previa y confirmar con la palabra <strong>RENUMERAR</strong>.</p>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}

      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="gg-min0">
          <form onSubmit={applySearch} className="flex flex-col gap-2 sm:flex-row">
            <label className="relative flex-1"><Search size={15} className="absolute left-3 top-3 text-slate-400" /><input value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} placeholder="Número, cliente o NIT/CI" className="h-10 w-full rounded-xl border border-slate-200 pl-9 pr-3 text-sm" /></label>
            <button type="submit" className="h-10 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white">Buscar</button>
          </form>
          <label className="gg-check mt-3 flex items-center gap-2 text-xs font-medium text-slate-600"><input type="checkbox" checked={onlyEditable} onChange={(event) => setOnlyEditable(event.target.checked)} className="size-4 accent-emerald-700" /> Mostrar solo renumerables</label>

          <BotonesExportar className="mt-3 justify-end" informe={() => ({
            title: "Facturas para numeración",
            tables: [{ headers: ["Número", "Cliente", "Fecha", "Sucursal", "Estado SIAT", "Renumerable", "Monto"], rows: (data?.invoices ?? []).map((invoice) => [invoice.number ?? `Factura #${invoice.id}`, invoice.customer ?? "Consumidor final", dateTime.format(new Date(invoice.date)), invoice.branch, invoice.siatState ?? "SIN REGISTRO", invoice.editable ? "Sí" : "No", invoice.amount.toFixed(2)]) }],
          })} />
          <div className="gg-table-wrap mt-4 overflow-x-auto">
            {loading ? <p className="py-10 text-center text-sm text-slate-500">Cargando facturas…</p> : (data?.invoices.length ?? 0) === 0 ? <p className="py-10 text-center text-sm text-slate-500">No hay facturas para numerar.</p> : (
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-3 font-medium">Seleccionar</th><th className="px-3 py-3 font-medium">Número</th><th className="px-3 py-3 font-medium">Fecha / sucursal</th><th className="px-3 py-3 font-medium">Estado SIAT</th><th className="px-3 py-3 text-right font-medium">Monto</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{invoiceList.visible.map((invoice) => (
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
          {touchLayout === "mobile" && !loading && (data?.invoices.length ?? 0) > 0 && (
            <div className="gg-card-list">
              {invoiceList.visible.map((invoice) => (
                <article key={invoice.id} className={`gg-card ${invoice.editable ? "" : "gg-card-off"}`}>
                  <div className="gg-card-head">
                    <h2>{invoice.number ?? `Factura #${invoice.id}`}</h2>
                    <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${invoice.editable ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{invoice.siatState ?? "SIN REGISTRO"}</span>
                  </div>
                  <dl className="gg-card-details">
                    <div><dt>Fecha</dt><dd>{dateTime.format(new Date(invoice.date))}</dd></div>
                    <div><dt>Monto</dt><dd>{money.format(invoice.amount)}</dd></div>
                    <div><dt>Sucursal</dt><dd>{invoice.branch}</dd></div>
                    <div><dt>Cliente</dt><dd>{invoice.customer ?? "Consumidor final"}</dd></div>
                    <div className="gg-wide"><dt>Renumeración</dt><dd>{invoice.editable ? "Renumerable" : "Bloqueada por estado"}</dd></div>
                  </dl>
                </article>
              ))}
            </div>
          )}
          {!loading && invoiceList.moreButton}
        </div>

        {touchLayout !== "mobile" && <aside className="space-y-3 rounded-2xl bg-slate-50 p-4">
          <div className="flex items-center gap-2"><Hash size={17} className="text-emerald-700" /><h2 className="text-sm font-semibold text-slate-900">Asignación</h2></div>
          <p className="text-xs text-slate-500">Último usado: {data?.lastNumber ?? "ninguno"} · Próximo sugerido: {data?.nextNumber ?? "1"}</p>
          <label className="block text-xs font-medium text-slate-600">Modo <span className="text-rose-600">*</span><select value={mode} onChange={(event) => setMode(event.target.value as "UNO" | "CONSECUTIVO")} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="UNO">Una factura</option><option value="CONSECUTIVO">Consecutivo seleccionado</option></select></label>
          <label className="block text-xs font-medium text-slate-600">Número inicial <span className="text-rose-600">*</span><input type="number" min={1} max={2_000_000_000} value={startNumber} onChange={(event) => setStartNumber(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
          <label className="block text-xs font-medium text-slate-600">Motivo <span className="text-rose-600">*</span><input maxLength={200} minLength={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ej. corrección administrativa" className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
          <label className="block text-xs font-medium text-slate-600">Confirmación <span className="text-rose-600">*</span><input maxLength={20} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Escribe RENUMERAR" className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
          <p className="text-xs text-slate-500">{selected.length} factura(s) seleccionada(s)</p>
          <div className="grid gap-2">
            <button type="button" disabled={saving || selected.length === 0} onClick={() => void runNumbering(true)} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-50"><Eye size={15} /> Vista previa</button>
            <button type="button" disabled={saving || selected.length === 0 || confirmation !== "RENUMERAR"} onClick={() => void runNumbering(false)} className="h-10 rounded-xl bg-emerald-700 px-3 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Procesando…" : "Aplicar renumeración"}</button>
          </div>
        </aside>}
      </section>

      {preview && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2"><AlertTriangle size={17} className="text-amber-700" /><h2 className="text-sm font-semibold text-slate-900">Vista previa de cambios</h2></div>
        {preview.length === 0 ? <p className="mt-3 text-sm text-slate-500">No hay cambios propuestos.</p> : <ul className="mt-3 space-y-2 text-sm">{preview.map((change) => <li key={change.id} className="rounded-lg border border-slate-100 px-3 py-2"><strong>Factura #{change.id}:</strong> {change.before ?? "sin número"} → {change.after}</li>)}</ul>}
      </section>}
    </div>
  );
}
