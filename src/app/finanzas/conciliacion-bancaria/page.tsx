"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import { Download, Link2, RefreshCw, Upload, University } from "lucide-react";

type Branch = { id: number; nombre: string };
type InvoiceOption = {
  id: number;
  sucursalId: number | null;
  numeroFactura: string | null;
  nombreCliente: string | null;
  montoTotal: number;
  fecha: string;
};
type PurchaseOption = {
  id: number;
  sucursalId: number | null;
  nroFactura: string | null;
  razonSocial: string | null;
  totalPagar: number;
  createdAt: string;
};
type Movement = {
  id: number;
  fecha: string;
  referencia: string | null;
  concepto: string | null;
  monto: number;
  tipo: "DEPOSITO" | "RETIRO";
  conciliado: boolean;
  estadoConciliacion: string;
  diferencia: number | null;
  observacion: string | null;
  numeroCuenta: string | null;
  sucursalId: number | null;
  sucursal: string;
  factura: { id: number; numeroFactura: string | null; nombreCliente: string | null; montoTotal: number } | null;
  compra: { id: number; nroFactura: string | null; razonSocial: string | null; totalPagar: number } | null;
};
type ReconciliationData = {
  branches: Branch[];
  movements: Movement[];
  documents: { invoices: InvoiceOption[]; purchases: PurchaseOption[] };
  summary: { total: number; pending: number; reconciled: number; variances: number; deposits: number; withdrawals: number };
};
type Action = "VINCULAR" | "ACEPTAR_VARIACION" | "DESVINCULAR";

const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const dateOnly = (date: Date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
};
const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

export default function BankReconciliationPage() {
  const today = new Date();
  const prior = new Date(today);
  prior.setDate(today.getDate() - 29);
  const [from, setFrom] = useState(dateOnly(prior));
  const [to, setTo] = useState(dateOnly(today));
  const [branchId, setBranchId] = useState("");
  const [status, setStatus] = useState("");
  const [data, setData] = useState<ReconciliationData | null>(null);
  const [loadedQuery, setLoadedQuery] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedMovementId, setSelectedMovementId] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [note, setNote] = useState("");
  const [account, setAccount] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const query = useMemo(() => {
    const params = new URLSearchParams({ desde: from, hasta: to });
    if (branchId) params.set("sucursalId", branchId);
    if (status) params.set("estado", status);
    return params.toString();
  }, [from, to, branchId, status]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/finanzas/conciliacion-bancaria?${query}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as ReconciliationData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo consultar la conciliación.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setData(result);
        if (!branchId && result.branches.length === 1) setBranchId(String(result.branches[0].id));
        setError("");
      })
      .catch((loadError: unknown) => {
        if (active) {
          setData(null);
          setError(loadError instanceof Error ? loadError.message : "No se pudo consultar la conciliación.");
        }
      })
      .finally(() => { if (active) setLoadedQuery(query); });
    return () => { active = false; };
  }, [query, branchId]);

  const loading = loadedQuery !== query;
  const selectedMovement = data?.movements.find((movement) => String(movement.id) === selectedMovementId);
  const documentOptions = selectedMovement?.tipo === "DEPOSITO"
    ? data?.documents.invoices.filter((invoice) => invoice.sucursalId === selectedMovement.sucursalId) ?? []
    : data?.documents.purchases.filter((purchase) => purchase.sucursalId === selectedMovement?.sucursalId) ?? [];
  const selectedDocument = documentOptions.find((document) => String(document.id) === documentId);

  async function reload() {
    const response = await fetch(`/api/finanzas/conciliacion-bancaria?${query}`, { cache: "no-store" });
    const result = await response.json() as ReconciliationData & { error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudo actualizar la conciliación.");
    setData(result);
  }

  async function postAction(action: Action, movementId: number, extra: Record<string, string | number>) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/finanzas/conciliacion-bancaria", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, movementId, ...extra }),
      });
      const result = await response.json() as { error?: string; result?: { state: string; difference?: number } };
      if (!response.ok) throw new Error(result.error || "No se pudo completar la conciliación.");
      setNotice(result.result?.state === "VARIACION_PENDIENTE"
        ? `Vínculo guardado con diferencia de ${money.format(result.result.difference ?? 0)}; requiere revisión.`
        : result.result?.state === "CONCILIADA" ? "Movimiento conciliado." : "Movimiento actualizado.");
      setSelectedMovementId("");
      setDocumentId("");
      setNote("");
      await reload();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "No se pudo completar la conciliación.");
    } finally {
      setSaving(false);
    }
  }

  async function linkDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedMovement || !selectedDocument) return;
    const type = selectedMovement.tipo === "DEPOSITO" ? "FACTURA" : "COMPRA";
    await postAction("VINCULAR", selectedMovement.id, { documentType: type, documentId: selectedDocument.id, note });
  }

  async function importCsv(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !branchId) return;
    const form = event.currentTarget;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      if (file.size > 2_000_000) throw new Error("El CSV no puede superar 2 MB.");
      const response = await fetch("/api/finanzas/conciliacion-bancaria", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "IMPORTAR", branchId: Number(branchId), account, csv: await file.text() }),
      });
      const result = await response.json() as { error?: string; imported?: number; duplicates?: number };
      if (!response.ok) throw new Error(result.error || "No se pudo importar el archivo.");
      setNotice(`Importados ${result.imported ?? 0} movimientos; duplicados omitidos: ${result.duplicates ?? 0}.`);
      setFile(null);
      form.reset();
      await reload();
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : "No se pudo importar el archivo.");
    } finally {
      setSaving(false);
    }
  }

  function exportCsv() {
    if (!data) return;
    const rows = [
      ["Fecha", "Sucursal", "Cuenta", "Tipo", "Referencia", "Concepto", "Monto", "Estado", "Diferencia", "Documento", "Observación"],
      ...data.movements.map((movement) => [
        movement.fecha.slice(0, 10),
        movement.sucursal,
        movement.numeroCuenta ?? "",
        movement.tipo,
        movement.referencia ?? "",
        movement.concepto ?? "",
        movement.monto.toFixed(2),
        movement.estadoConciliacion,
        movement.diferencia?.toFixed(2) ?? "",
        movement.factura ? `Factura #${movement.factura.numeroFactura ?? movement.factura.id}` :
          movement.compra ? `Compra #${movement.compra.nroFactura ?? movement.compra.id}` : "",
        movement.observacion ?? "",
      ]),
    ];
    const blob = new Blob(["\uFEFF", rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `conciliacion-${from}-${to}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function fileChanged(event: ChangeEvent<HTMLInputElement>) {
    setFile(event.target.files?.[0] ?? null);
  }

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Finanzas</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Conciliación Bancaria</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">Importa movimientos, vincula depósitos con facturas y retiros con compras. Los documentos se limitan a tus sucursales y al periodo seleccionado.</p>
        </div>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{notice}</p>}

      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm xl:grid-cols-[1fr_1.2fr]">
        <form onSubmit={importCsv} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
          <h2 className="text-sm font-semibold text-slate-900 sm:col-span-2 xl:col-span-1">Importar extracto CSV</h2>
          <label className="text-xs font-medium text-slate-600">Número de cuenta<input required minLength={2} maxLength={100} value={account} onChange={(event) => setAccount(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
          <label className="text-xs font-medium text-slate-600">Archivo CSV<input required type="file" accept=".csv,text/csv" onChange={fileChanged} className="mt-1.5 block w-full text-sm file:mr-3 file:h-10 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:text-xs file:font-semibold" /></label>
          <p className="text-xs text-slate-500 sm:col-span-2 xl:col-span-1">Encabezados en orden: Transacción, Descripción, Monto, Tipo, Fecha. Fecha ISO o DD/MM/AAAA; monto decimal con punto. Máximo 5.000 filas y 2 MB.</p>
          <button type="submit" disabled={saving || !branchId || !file || !account.trim()} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 sm:col-span-2 xl:col-span-1"><Upload size={15} />{saving ? "Procesando…" : "Importar movimientos"}</button>
        </form>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="text-xs font-medium text-slate-600">Sucursal<select value={branchId} onChange={(event) => setBranchId(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="">Todas las asignadas</option>{data?.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}</select></label>
          <label className="text-xs font-medium text-slate-600">Desde<input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
          <label className="text-xs font-medium text-slate-600">Hasta<input type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
          <label className="text-xs font-medium text-slate-600">Estado<select value={status} onChange={(event) => setStatus(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="">Todos</option><option value="PENDIENTE">Pendientes</option><option value="CONCILIADA">Conciliados</option><option value="VARIACION_PENDIENTE">Con variación</option></select></label>
          <div className="flex gap-2 sm:col-span-2 xl:col-span-4">
            <button type="button" onClick={exportCsv} disabled={!data?.movements.length} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Download size={15} /> Exportar CSV</button>
            <span className="ml-auto inline-flex items-center gap-2 text-xs text-slate-500"><University size={15} /> Máximo 200 movimientos por consulta</span>
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        {[
          { label: "Movimientos", value: data?.summary.total ?? 0 },
          { label: "Pendientes", value: data?.summary.pending ?? 0 },
          { label: "Conciliados", value: data?.summary.reconciled ?? 0 },
          { label: "Variaciones", value: data?.summary.variances ?? 0 },
          { label: "Depósitos", value: money.format(data?.summary.deposits ?? 0) },
          { label: "Retiros", value: money.format(data?.summary.withdrawals ?? 0) },
        ].map((item) => <article key={item.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-xs font-medium text-slate-500">{item.label}</p><p className="mt-2 text-xl font-bold tabular-nums text-slate-950">{typeof item.value === "number" ? item.value.toLocaleString("es-BO") : item.value}</p></article>)}
      </section>

      {selectedMovement?.estadoConciliacion === "PENDIENTE" && (
        <form onSubmit={linkDocument} className="grid gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)_minmax(0,1.4fr)_auto] md:items-end">
          <p className="text-sm font-semibold text-slate-800">Vincular #{selectedMovement.id} · {selectedMovement.tipo} · {money.format(selectedMovement.monto)}</p>
          <label className="text-xs font-medium text-slate-600">{selectedMovement.tipo === "DEPOSITO" ? "Factura" : "Compra"}
            <select required value={documentId} onChange={(event) => setDocumentId(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
              <option value="">Selecciona documento</option>
              {documentOptions.map((document) => {
                const isInvoice = "montoTotal" in document;
                const date = isInvoice ? document.fecha : document.createdAt;
                const label = isInvoice
                  ? `Factura ${document.numeroFactura ?? `#${document.id}`} · ${document.nombreCliente ?? "Cliente"} · ${money.format(document.montoTotal)} · ${dateOnly(new Date(date))}`
                  : `Compra ${document.nroFactura ?? `#${document.id}`} · ${document.razonSocial ?? "Proveedor"} · ${money.format(document.totalPagar)} · ${dateOnly(new Date(date))}`;
                return <option key={document.id} value={document.id}>{label}</option>;
              })}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">Observación (obligatoria si hay diferencia)<input maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm" /></label>
          <button type="submit" disabled={saving || !selectedDocument} className="h-10 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Guardando…" : "Vincular"}</button>
        </form>
      )}
      {selectedMovement?.estadoConciliacion === "VARIACION_PENDIENTE" && (
        <section className="grid gap-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto_auto] md:items-end">
          <p className="text-sm font-semibold text-slate-800">Resolver variación · movimiento #{selectedMovement.id}</p>
          <label className="text-xs font-medium text-slate-600">Motivo de resolución (mínimo 3 caracteres)<input required minLength={3} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm" /></label>
          <button type="button" disabled={saving || note.trim().length < 3} onClick={() => void postAction("ACEPTAR_VARIACION", selectedMovement.id, { note })} className="h-10 rounded-xl bg-emerald-700 px-3 text-sm font-semibold text-white disabled:opacity-50">Aceptar</button>
          <button type="button" disabled={saving || note.trim().length < 3} onClick={() => void postAction("DESVINCULAR", selectedMovement.id, { note })} className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-50">Desvincular</button>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4"><RefreshCw size={17} className="text-emerald-700" /><h2 className="text-sm font-semibold text-slate-800">Movimientos bancarios</h2><span className="ml-auto text-xs text-slate-500">{data?.movements.length ?? 0} mostrados</span></div>
        {loading ? <p className="px-5 py-10 text-center text-sm text-slate-500">Consultando extractos…</p> : (data?.movements.length ?? 0) > 0 ? <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3 font-medium">Fecha / cuenta</th><th className="px-4 py-3 font-medium">Tipo / concepto</th><th className="px-4 py-3 text-right font-medium">Monto</th><th className="px-4 py-3 font-medium">Documento</th><th className="px-4 py-3 text-right font-medium">Diferencia</th><th className="px-4 py-3 font-medium">Estado</th><th className="px-4 py-3 font-medium">Acciones</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{data!.movements.map((movement) => {
              const documentLabel = movement.factura
                ? `Factura ${movement.factura.numeroFactura ?? `#${movement.factura.id}`}`
                : movement.compra ? `Compra ${movement.compra.nroFactura ?? `#${movement.compra.id}`}` : "—";
              return <tr key={movement.id}>
                <td className="px-4 py-3.5"><span className="block whitespace-nowrap text-slate-700">{new Intl.DateTimeFormat("es-BO", { dateStyle: "short", timeZone: "America/La_Paz" }).format(new Date(movement.fecha))}</span><span className="text-xs text-slate-500">{movement.sucursal} · {movement.numeroCuenta ?? "Sin cuenta"} · {movement.referencia ?? "Sin referencia"}</span></td>
                <td className="px-4 py-3.5"><span className="block font-medium text-slate-800">{movement.tipo}</span><span className="text-xs text-slate-500">{movement.concepto ?? "—"}</span></td>
                <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-slate-800">{money.format(movement.monto)}</td>
                <td className="px-4 py-3.5 text-slate-700">{documentLabel}</td>
                <td className="px-4 py-3.5 text-right tabular-nums">{movement.diferencia === null ? "—" : money.format(movement.diferencia)}</td>
                <td className="px-4 py-3.5"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${movement.estadoConciliacion === "CONCILIADA" ? "bg-emerald-50 text-emerald-700" : movement.estadoConciliacion === "VARIACION_PENDIENTE" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600"}`}>{movement.estadoConciliacion}</span>{movement.observacion && <span className="mt-1 block max-w-[190px] truncate text-xs text-slate-500" title={movement.observacion}>{movement.observacion}</span>}</td>
                <td className="px-4 py-3.5"><div className="flex gap-2">
                  {movement.estadoConciliacion === "PENDIENTE" && <button type="button" onClick={() => { setSelectedMovementId(String(movement.id)); setDocumentId(""); setNote(""); }} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Link2 size={13} /> Vincular</button>}
                  {movement.estadoConciliacion === "VARIACION_PENDIENTE" && <button type="button" onClick={() => { setSelectedMovementId(String(movement.id)); setNote(""); }} className="h-8 rounded-lg border border-amber-200 px-2 text-xs font-semibold text-amber-800 hover:bg-amber-50">Resolver</button>}
                </div></td>
              </tr>;
            })}</tbody>
          </table>
        </div> : <p className="px-5 py-10 text-center text-sm text-slate-500">No hay movimientos bancarios en el periodo y filtros seleccionados.</p>}
      </section>
    </div>
  );
}
