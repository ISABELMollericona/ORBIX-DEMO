"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { Banknote, LockKeyhole, Plus, ReceiptText } from "lucide-react";

type Branch = { id: number; nombre: string };
type PettyCashMovement = {
  id: number;
  tipo: string;
  concepto: string;
  comprobante: string | null;
  monto: number;
  saldoAnterior: number;
  saldoPosterior: number;
  createdAt: string;
  usuario: { nombre: string };
};
type PettyCashFund = {
  id: number;
  nombre: string;
  sucursalId: number;
  sucursal: string;
  saldoInicial: number;
  saldoActual: number;
  estado: string;
  movimientos: PettyCashMovement[];
};
type PettyCashData = { branches: Branch[]; funds: PettyCashFund[] };
type Action = "REPOSICION" | "EGRESO" | "CERRAR";

const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const dateTime = new Intl.DateTimeFormat("es-BO", { dateStyle: "short", timeStyle: "short" });

export default function PettyCashPage() {
  const [data, setData] = useState<PettyCashData>({ branches: [], funds: [] });
  const [branchId, setBranchId] = useState("");
  const [fundId, setFundId] = useState("");
  const [fundName, setFundName] = useState("Caja chica");
  const [openingAmount, setOpeningAmount] = useState("");
  const [openingConcept, setOpeningConcept] = useState("Apertura de fondo");
  const [action, setAction] = useState<Action>("EGRESO");
  const [amount, setAmount] = useState("");
  const [concept, setConcept] = useState("");
  const [receipt, setReceipt] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    const response = await fetch("/api/finanzas/caja-chica", { cache: "no-store" });
    const result = await response.json() as PettyCashData & { error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudo consultar Caja Chica.");
    setData(result);
    if (!branchId && result.branches.length) setBranchId(String(result.branches[0].id));
    if (!fundId && result.funds.length) setFundId(String(result.funds[0].id));
    if (fundId && !result.funds.some((fund) => String(fund.id) === fundId)) {
      setFundId(String(result.funds[0]?.id ?? ""));
    }
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/finanzas/caja-chica", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as PettyCashData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo consultar Caja Chica.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setData(result);
        if (result.branches.length) setBranchId(String(result.branches[0].id));
        if (result.funds.length) setFundId(String(result.funds[0].id));
        setError("");
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo consultar Caja Chica.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const selectedFund = data.funds.find((fund) => String(fund.id) === fundId);
  const branchFunds = useMemo(
    () => data.funds.filter((fund) => String(fund.sucursalId) === branchId),
    [data.funds, branchId],
  );

  async function submit(actionName: "APERTURA" | Action, event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const payload = actionName === "APERTURA"
        ? {
            action: actionName,
            branchId: Number(branchId),
            name: fundName,
            amount: Number(openingAmount),
            concept: openingConcept,
          }
        : actionName === "CERRAR"
          ? { action: actionName, fundId: Number(fundId) }
          : {
              action: actionName,
              fundId: Number(fundId),
              amount: Number(amount),
              concept,
              receipt,
            };
      const response = await fetch("/api/finanzas/caja-chica", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json() as { error?: string; fund?: { id: number } };
      if (!response.ok) throw new Error(result.error || "No se pudo completar la operación.");
      if (result.fund) setFundId(String(result.fund.id));
      setNotice(actionName === "APERTURA" ? "Fondo de caja chica abierto y registrado." :
        actionName === "CERRAR" ? "Caja chica cerrada. El historial queda conservado." :
          actionName === "EGRESO" ? "Egreso registrado." : "Reposición registrada.");
      if (actionName === "APERTURA") {
        setOpeningAmount("");
        setOpeningConcept("Apertura de fondo");
      } else {
        setAmount("");
        setConcept("");
        setReceipt("");
      }
      await load();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "No se pudo completar la operación.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Finanzas</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Caja Chica</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">Control de fondos menores por sucursal, con registro inalterable de aperturas, reposiciones, egresos y cierres.</p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{notice}</p>}

      {loading ? <p className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Cargando fondos…</p> : (
        <>
          {data.branches.length === 0 ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No tienes sucursales asignadas para gestionar fondos.</section>
          ) : (
            <section className="grid gap-5 xl:grid-cols-[1fr_380px]">
              <div className="space-y-5">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="mb-4 flex items-center gap-2"><Plus size={17} className="text-emerald-700" /><h2 className="font-semibold text-slate-900">Abrir fondo</h2></div>
                  <form onSubmit={(event) => void submit("APERTURA", event)} className="grid gap-3 md:grid-cols-2">
                    <label className="text-xs font-medium text-slate-600">Sucursal<select required value={branchId} onChange={(event) => { setBranchId(event.target.value); setFundId(""); }} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">{data.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}</select></label>
                    <label className="text-xs font-medium text-slate-600">Nombre del fondo<input required minLength={2} maxLength={80} value={fundName} onChange={(event) => setFundName(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
                    <label className="text-xs font-medium text-slate-600">Monto inicial (BOB)<input required type="number" min="0.01" max="1000000" step="0.01" value={openingAmount} onChange={(event) => setOpeningAmount(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
                    <label className="text-xs font-medium text-slate-600">Concepto de apertura<input required minLength={3} maxLength={250} value={openingConcept} onChange={(event) => setOpeningConcept(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
                    <p className="text-xs text-slate-500 md:col-span-2">Cada nombre de fondo solo puede existir una vez por sucursal. Un fondo cerrado no se puede reabrir ni borrar.</p>
                    <button disabled={saving || !branchId} className="h-10 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 md:col-span-2">{saving ? "Guardando…" : "Abrir caja chica"}</button>
                  </form>
                </section>

                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4"><Banknote size={17} className="text-emerald-700" /><h2 className="text-sm font-semibold text-slate-800">Fondos de la sucursal</h2></div>
                  {branchFunds.length ? <div className="divide-y divide-slate-100">{branchFunds.map((fund) => (
                    <button key={fund.id} type="button" onClick={() => setFundId(String(fund.id))} className={`flex w-full flex-col gap-2 px-5 py-4 text-left sm:flex-row sm:items-center ${fundId === String(fund.id) ? "bg-emerald-50/60" : "hover:bg-slate-50"}`}>
                      <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-800">{fund.nombre}</span><span className="mt-1 block text-xs text-slate-500">{fund.sucursal} · Fondo inicial {money.format(fund.saldoInicial)}</span></span>
                      <span className="text-sm font-bold text-slate-900">{money.format(fund.saldoActual)}</span>
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${fund.estado === "ACTIVA" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{fund.estado}</span>
                    </button>
                  ))}</div> : <p className="px-5 py-8 text-center text-sm text-slate-500">No hay fondos creados en esta sucursal.</p>}
                </section>
              </div>

              <section className="h-fit space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-2"><ReceiptText size={17} className="text-emerald-700" /><h2 className="font-semibold text-slate-900">Registrar movimiento</h2></div>
                {selectedFund ? (
                  selectedFund.estado === "ACTIVA" ? <>
                    <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700"><strong>{selectedFund.nombre}</strong><span className="mt-1 block">Saldo disponible <strong>{money.format(selectedFund.saldoActual)}</strong></span></div>
                    <label className="block text-xs font-medium text-slate-600">Tipo<select value={action} onChange={(event) => setAction(event.target.value as Action)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="EGRESO">Egreso</option><option value="REPOSICION">Reposición</option></select></label>
                    <label className="block text-xs font-medium text-slate-600">Monto (BOB)<input required type="number" min="0.01" max="1000000" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
                    <label className="block text-xs font-medium text-slate-600">Concepto<input required minLength={3} maxLength={250} value={concept} onChange={(event) => setConcept(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
                    <label className="block text-xs font-medium text-slate-600">N.º de comprobante (opcional)<input maxLength={100} value={receipt} onChange={(event) => setReceipt(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
                    <button type="button" disabled={saving} onClick={() => void submit(action)} className="h-10 w-full rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{saving ? "Guardando…" : action === "EGRESO" ? "Registrar egreso" : "Registrar reposición"}</button>
                    <button type="button" disabled={saving} onClick={() => { if (window.confirm("¿Cerrar este fondo? No podrá registrar más movimientos ni reabrirse.")) void submit("CERRAR"); }} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-rose-200 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"><LockKeyhole size={15} /> Cerrar fondo</button>
                  </> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Este fondo está cerrado. Su saldo y movimientos se conservan para consulta.</p>
                ) : <p className="text-sm text-slate-500">Selecciona un fondo o crea uno nuevo.</p>}
              </section>
            </section>
          )}

          {selectedFund && <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4"><ReceiptText size={17} className="text-emerald-700" /><h2 className="text-sm font-semibold text-slate-800">Movimientos · {selectedFund.nombre}</h2><span className="ml-auto text-xs text-slate-500">Últimos {selectedFund.movimientos.length} · máximo 50</span></div>
            {selectedFund.movimientos.length ? <div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-medium">Fecha</th><th className="px-5 py-3 font-medium">Tipo</th><th className="px-5 py-3 font-medium">Concepto</th><th className="px-5 py-3 font-medium">Comprobante</th><th className="px-5 py-3 font-medium">Usuario</th><th className="px-5 py-3 text-right font-medium">Monto</th><th className="px-5 py-3 text-right font-medium">Saldo posterior</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{selectedFund.movimientos.map((movement) => <tr key={movement.id}>
                <td className="whitespace-nowrap px-5 py-3.5 text-slate-500">{dateTime.format(new Date(movement.createdAt))}</td><td className="px-5 py-3.5 text-slate-700">{movement.tipo}</td><td className="px-5 py-3.5 text-slate-800">{movement.concepto}</td><td className="px-5 py-3.5 text-slate-500">{movement.comprobante ?? "—"}</td><td className="px-5 py-3.5 text-slate-600">{movement.usuario.nombre}</td><td className="px-5 py-3.5 text-right tabular-nums">{money.format(movement.monto)}</td><td className="px-5 py-3.5 text-right font-medium tabular-nums">{money.format(movement.saldoPosterior)}</td>
              </tr>)}</tbody>
            </table></div> : <p className="px-5 py-8 text-center text-sm text-slate-500">Sin movimientos registrados.</p>}
          </section>}
        </>
      )}
    </div>
  );
}
