"use client";

// Disposición de CHAVIX (finanzas/conciliacion-bancaria.blade.php). Extras de ORBIX conservados:
// filtros Sucursal y Estado, observación de la diferencia y resolver/desvincular.
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Filter, Link2, RefreshCw, Table, Upload, University } from "lucide-react";
import { toast } from "@/lib/notify";
import { useTouchLayout } from "@/lib/use-touch-layout";
import {
  FinanceDialog, api, cellClass, errorText, fieldClass, labelClass, secondaryButton, shortDate, todayInBolivia, useCardLabels,
} from "../finance-ui";
import { BotonesExportar, type Informe } from "@/components/exportar";

type Branch = { id: number; nombre: string };
type InvoiceOption = { id: number; sucursalId: number | null; numeroFactura: string | null; nombreCliente: string | null; montoTotal: number; fecha: string };
type PurchaseOption = { id: number; sucursalId: number | null; nroFactura: string | null; razonSocial: string | null; totalPagar: number; createdAt: string };
type Movement = {
  id: number;
  fecha: string;
  referencia: string | null;
  concepto: string | null;
  monto: number;
  tipo: "DEPOSITO" | "RETIRO";
  estadoConciliacion: "PENDIENTE" | "CONCILIADA" | "VARIACION_PENDIENTE";
  diferencia: number | null;
  observacion: string | null;
  numeroCuenta: string | null;
  sucursalId: number | null;
  sucursal: string;
  factura: { id: number } | null;
  compra: { id: number } | null;
};
type ReconciliationData = {
  branches: Branch[];
  movements: Movement[];
  documents: { invoices: InvoiceOption[]; purchases: PurchaseOption[] };
  summary: { total: number; pending: number; reconciled: number; variances: number; deposits: number; withdrawals: number };
};

const url = "/api/finanzas/conciliacion-bancaria";
const money = (value: number) => `Bs. ${value.toFixed(2)}`;
const documentLabel = (movement: Movement) =>
  movement.factura ? `Fact#${movement.factura.id}` : movement.compra ? `Comp#${movement.compra.id}` : "-";
const states = {
  CONCILIADA: { label: "Conciliado", className: "bg-green-600 text-white" },
  PENDIENTE: { label: "Pendiente", className: "bg-amber-400 text-slate-900" },
  VARIACION_PENDIENTE: { label: "Variación", className: "bg-red-600 text-white" },
};
const blueButton = "inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50";
const greenButton = "inline-flex h-10 items-center gap-2 rounded-lg bg-green-600 px-4 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50";
const cardTitle = "flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-800";

const monthAgo = () => {
  const date = new Date(`${todayInBolivia()}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 30);
  return date.toISOString().slice(0, 10);
};

export default function BankReconciliationPage() {
  const touchLayout = useTouchLayout();
  const tableRef = useCardLabels();
  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(todayInBolivia);
  const [type, setType] = useState("");
  const [branchId, setBranchId] = useState("");
  const [status, setStatus] = useState("");
  const [data, setData] = useState<ReconciliationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importBranchId, setImportBranchId] = useState("");
  const [account, setAccount] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [selected, setSelected] = useState<Movement | null>(null);
  const [documentId, setDocumentId] = useState("");
  const [note, setNote] = useState("");

  // Al cambiar filtros seguido, una respuesta vieja no debe pisar a la nueva.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const params = new URLSearchParams({ desde: from, hasta: to });
    if (type) params.set("tipo", type);
    if (branchId) params.set("sucursalId", branchId);
    if (status) params.set("estado", status);
    try {
      const result = await api<ReconciliationData>(`${url}?${params}`);
      if (request === latest.current) setData(result);
    } catch (error) {
      if (request !== latest.current) return;
      setData(null);
      toast(errorText(error), "error");
    } finally {
      setLoading(false);
    }
  }, [from, to, type, branchId, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function run<T>(body: object, message: (result: T) => string) {
    setSaving(true);
    try {
      const result = await api<T>(url, body);
      toast(message(result), "success");
      setImporting(false);
      setSelected(null);
      await load();
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setSaving(false);
    }
  }

  function reconcile() {
    void run<{ summary: { reconciled: number; variances: number; pending: number } }>(
      { action: "RECONCILIAR", from, to, ...(branchId ? { branchId: Number(branchId) } : {}) },
      ({ summary }) => `Reconciliación completada: Conciliados: ${summary.reconciled} · Variaciones: ${summary.variances} · Pendientes: ${summary.pending}`,
    );
  }

  function openImport() {
    setImportBranchId(branchId || String(data?.branches[0]?.id ?? ""));
    setAccount("");
    setFile(null);
    setImporting(true);
  }

  async function importCsv(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!importBranchId) return toast("Selecciona la sucursal.", "error");
    if (account.trim().length < 2) return toast("Ingrese el número de cuenta.", "error");
    if (!file) return toast("Seleccione el archivo CSV.", "error");
    if (file.size > 2_000_000) return toast("El CSV no puede superar 2 MB.", "error");
    await run<{ imported: number; duplicates: number }>(
      { action: "IMPORTAR", branchId: Number(importBranchId), account, csv: await file.text() },
      (result) => `Se importaron ${result.imported} movimientos${result.duplicates ? `; duplicados omitidos: ${result.duplicates}` : ""}`,
    );
  }

  function openMovement(movement: Movement) {
    setSelected(movement);
    setDocumentId("");
    setNote("");
  }

  const isDeposit = selected?.tipo === "DEPOSITO";
  const documents = !selected || !data ? [] : isDeposit
    ? data.documents.invoices
      .filter((invoice) => invoice.sucursalId === selected.sucursalId)
      .map((invoice) => ({ id: invoice.id, label: `Fact#${invoice.id} · ${invoice.nombreCliente ?? "Cliente"} · ${money(invoice.montoTotal)} · ${shortDate(invoice.fecha)}` }))
    : data.documents.purchases
      .filter((purchase) => purchase.sucursalId === selected.sucursalId)
      .map((purchase) => ({ id: purchase.id, label: `Comp#${purchase.id} · ${purchase.razonSocial ?? "Proveedor"} · ${money(purchase.totalPagar)} · ${shortDate(purchase.createdAt)}` }));

  function link() {
    if (!selected) return;
    if (!documentId) return toast("Seleccione el documento.", "error");
    void run<{ result: { state: string } }>(
      { action: "VINCULAR", movementId: selected.id, documentType: isDeposit ? "FACTURA" : "COMPRA", documentId: Number(documentId), note },
      ({ result }) => result.state === "VARIACION_PENDIENTE" ? "Vinculación guardada con variación pendiente" : "Vinculación guardada",
    );
  }

  function resolve(action: "ACEPTAR_VARIACION" | "DESVINCULAR") {
    if (!selected) return;
    if (note.trim().length < 3) return toast("Escriba el motivo (mínimo 3 caracteres).", "error");
    void run(
      { action, movementId: selected.id, note },
      () => action === "DESVINCULAR" ? "Vínculo retirado" : "Variación aceptada",
    );
  }

  async function informe(): Promise<Informe> {
    // El archivo lleva todos los movimientos del filtro, no solo los 200 de la pantalla.
    const params = new URLSearchParams({ desde: from, hasta: to, exportar: "1" });
    if (type) params.set("tipo", type);
    if (branchId) params.set("sucursalId", branchId);
    if (status) params.set("estado", status);
    const result = await api<ReconciliationData>(`${url}?${params}`);
    const dia = (value: string) => value.slice(0, 10).split("-").reverse().join("/");
    return {
      title: "Conciliación bancaria",
      tables: [{
        headers: ["Fecha", "Tipo", "Número Transacción", "Descripción", "Monto", "Documento", "Estado", "Sucursal", "Cuenta", "Diferencia", "Observación"],
        rows: result.movements.map((movement) => [shortDate(movement.fecha), movement.tipo, movement.referencia ?? "", movement.concepto ?? "", movement.monto.toFixed(2), documentLabel(movement), states[movement.estadoConciliacion].label, movement.sucursal, movement.numeroCuenta ?? "", movement.diferencia?.toFixed(2) ?? "", movement.observacion ?? ""]),
      }],
      summary: [["Período", `${dia(from)} al ${dia(to)}`], ["Movimientos", String(result.movements.length)], ["Depósitos", money(result.summary.deposits)], ["Retiros", money(result.summary.withdrawals)]],
    };
  }

  const cards = [
    { label: "Total Movimientos", value: data?.summary.total ?? 0, accent: "border-l-blue-600", text: "text-blue-600" },
    { label: "Conciliados", value: data?.summary.reconciled ?? 0, accent: "border-l-green-600", text: "text-green-600" },
    { label: "Pendientes", value: data?.summary.pending ?? 0, accent: "border-l-amber-500", text: "text-amber-600" },
    { label: "Variaciones", value: data?.summary.variances ?? 0, accent: "border-l-red-600", text: "text-red-600" },
  ];

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-950"><University size={22} /> Conciliación Bancaria</h1>
          <p className="mt-1 text-sm text-slate-500">Reconciliar movimientos bancarios con facturas y compras</p>
        </div>
        <div className="gf-conc-op flex gap-2">
          <button type="button" onClick={openImport} className={`gf-conc-import ${blueButton}`}><Upload size={15} /> Importar CSV</button>
          <button type="button" onClick={reconcile} disabled={saving} className={greenButton}><RefreshCw size={15} /> Reconciliar</button>
        </div>
      </header>

      {touchLayout === "mobile" && <p className="gf-conc-note">Modo consulta en el teléfono. Para importar, vincular o resolver movimientos usa una tablet o la computadora.</p>}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <article key={card.label} className={`rounded-lg border border-l-4 border-slate-200 bg-white px-4 py-3 shadow-sm ${card.accent}`}>
            <p className={`text-xs font-bold uppercase ${card.text}`}>{card.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{card.value}</p>
          </article>
        ))}
      </section>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <h2 className={cardTitle}><Filter size={15} /> Filtros</h2>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <label className={labelClass}>Fecha Inicio<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className={fieldClass} /></label>
          <label className={labelClass}>Fecha Fin<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className={fieldClass} /></label>
          <label className={labelClass}>Tipo
            <select value={type} onChange={(event) => setType(event.target.value)} className={fieldClass}>
              <option value="">Todos</option>
              <option value="DEPOSITO">Depósitos</option>
              <option value="RETIRO">Retiros</option>
            </select>
          </label>
          <label className={labelClass}>Estado
            <select value={status} onChange={(event) => setStatus(event.target.value)} className={fieldClass}>
              <option value="">Todos</option>
              <option value="PENDIENTE">Pendientes</option>
              <option value="CONCILIADA">Conciliados</option>
              <option value="VARIACION_PENDIENTE">Con variación</option>
            </select>
          </label>
          <label className={labelClass}>Sucursal
            <select value={branchId} onChange={(event) => setBranchId(event.target.value)} className={fieldClass}>
              <option value="">Todas las asignadas</option>
              {data?.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
            </select>
          </label>
        </div>
      </section>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <h2 className={cardTitle}><Table size={15} /> Movimientos Bancarios</h2>
        <div className="overflow-x-auto">
          <table ref={tableRef} className="gf-cards gf-conc-table w-full text-left text-sm text-slate-700">
            <thead>
              <tr className="text-xs uppercase">
                {["Fecha", "Tipo", "Número Transacción", "Descripción", "Monto", "Documento", "Estado", "Acciones"].map((header) => <th key={header} className={cellClass}>{header}</th>)}
              </tr>
            </thead>
            <tbody>
              {loading || !data?.movements.length
                ? <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-500">{loading ? "Cargando..." : "No hay movimientos bancarios"}</td></tr>
                : data.movements.map((movement) => (
                  <tr key={movement.id} className="hover:bg-slate-50">
                    <td className={`${cellClass} whitespace-nowrap`}>{shortDate(movement.fecha)}</td>
                    <td className={cellClass}><span className={`rounded px-2 py-0.5 text-[11px] font-bold text-white ${movement.tipo === "DEPOSITO" ? "bg-green-600" : "bg-red-600"}`}>{movement.tipo}</span></td>
                    <td className={cellClass}>{movement.referencia ?? "-"}</td>
                    <td className={cellClass}>{movement.concepto ?? "-"}</td>
                    <td className={`${cellClass} whitespace-nowrap tabular-nums`}>{money(movement.monto)}</td>
                    <td className={cellClass}>{documentLabel(movement)}</td>
                    <td className={cellClass}><span title={movement.observacion ?? undefined} className={`rounded px-2 py-0.5 text-[11px] font-bold ${states[movement.estadoConciliacion].className}`}>{states[movement.estadoConciliacion].label}</span></td>
                    <td className={cellClass}>
                      <button type="button" aria-label="Vincular documento" title="Vincular documento" onClick={() => openMovement(movement)} className="rounded-md border border-blue-600 px-2 py-1 text-blue-600 hover:bg-blue-50"><Link2 size={14} /></button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <div className="gf-fill flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5">
          <span className="text-xs text-slate-500">Depósitos: {money(data?.summary.deposits ?? 0)} · Retiros: {money(data?.summary.withdrawals ?? 0)} · Máximo 200 filas</span>
          <BotonesExportar informe={informe} />
        </div>
      </section>

      {importing && (
        <FinanceDialog
          title="Importar Movimientos Bancarios"
          onClose={() => setImporting(false)}
          footer={<>
            <button type="button" onClick={() => setImporting(false)} className={secondaryButton}>Cancelar</button>
            <button type="submit" form="conc-import" disabled={saving} className={blueButton}>{saving ? "Importando..." : "Importar"}</button>
          </>}
        >
          <form id="conc-import" noValidate onSubmit={importCsv} className="space-y-3">
            {(data?.branches.length ?? 0) > 1 && (
              <label className={labelClass}>Sucursal *
                <select value={importBranchId} onChange={(event) => setImportBranchId(event.target.value)} className={fieldClass}>
                  {data?.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
                </select>
              </label>
            )}
            <label className={labelClass}>Número de Cuenta *<input maxLength={100} value={account} onChange={(event) => setAccount(event.target.value)} className={fieldClass} /></label>
            <label className={labelClass}>Archivo CSV *<input type="file" accept=".csv,text/csv" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="mt-1 block w-full text-sm" /></label>
            <p className="text-xs text-slate-500">Formato: Transacción, Descripción, Monto, Tipo, Fecha</p>
          </form>
        </FinanceDialog>
      )}

      {selected && (
        <FinanceDialog
          title={selected.estadoConciliacion === "PENDIENTE" ? "Vincular Documento" : `Documento vinculado ${documentLabel(selected)}`}
          onClose={() => setSelected(null)}
          footer={<>
            <button type="button" onClick={() => setSelected(null)} className={secondaryButton}>Cancelar</button>
            {selected.estadoConciliacion === "PENDIENTE"
              ? <button type="button" onClick={link} disabled={saving} className={blueButton}>Vincular</button>
              : <button type="button" onClick={() => resolve("DESVINCULAR")} disabled={saving} className={secondaryButton}>Desvincular</button>}
            {selected.estadoConciliacion === "VARIACION_PENDIENTE" && <button type="button" onClick={() => resolve("ACEPTAR_VARIACION")} disabled={saving} className={greenButton}>Aceptar variación</button>}
          </>}
        >
          <p className="text-sm text-slate-700">{shortDate(selected.fecha)} · {selected.tipo} · {money(selected.monto)} · {selected.concepto}</p>
          {selected.estadoConciliacion === "PENDIENTE" ? <>
            <label className={labelClass}>Tipo de Documento *
              <select value={isDeposit ? "factura" : "compra"} onChange={() => undefined} className={fieldClass}>
                <option value="factura" disabled={!isDeposit}>Factura</option>
                <option value="compra" disabled={isDeposit}>Compra</option>
              </select>
            </label>
            <label className={labelClass}>Documento *
              <select value={documentId} onChange={(event) => setDocumentId(event.target.value)} className={fieldClass}>
                <option value="">Seleccionar...</option>
                {documents.map((document) => <option key={document.id} value={document.id}>{document.label}</option>)}
              </select>
            </label>
            <label className={labelClass}>Observación (obligatoria si hay diferencia)<input maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} className={fieldClass} /></label>
          </> : <>
            {selected.diferencia !== null && <p className="text-sm text-slate-700">Diferencia: {money(selected.diferencia)}</p>}
            {selected.observacion && <p className="whitespace-pre-line text-xs text-slate-500">{selected.observacion}</p>}
            <label className={labelClass}>Motivo * (mínimo 3 caracteres)<input maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} className={fieldClass} /></label>
          </>}
        </FinanceDialog>
      )}
    </div>
  );
}
