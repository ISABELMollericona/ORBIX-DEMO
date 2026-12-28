"use client";

import { FormEvent, useEffect, useState } from "react";
import { BotonesExportar } from "@/components/exportar";

type Receivable = { id: number; monto: number; montoPagado: number; saldo: number; fechaVencimiento: string | null; estado: string; cliente: string; factura: { id: number; numeroFactura: string | null; fecha: string; sucursal: string } | null };
type Collection = { id: number; concepto: string; monto: number; metodoPago: string | null; createdAt: string; sucursal: string };
type Data = { receivables: Receivable[]; collections: Collection[] };
const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });

export function Receivables() {
  const [data, setData] = useState<Data>({ receivables: [], collections: [] });
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("EFECTIVO");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    const response = await fetch("/api/finanzas", { cache: "no-store" });
    const result = await response.json() as Data & { error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudieron cargar los cobros.");
    setData(result);
    setAccountId((current) => result.receivables.some((item) => String(item.id) === current) ? current : String(result.receivables[0]?.id ?? ""));
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/finanzas", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as Data & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar los cobros.");
        if (active) {
          setData(result);
          setAccountId(String(result.receivables[0]?.id ?? ""));
        }
      })
      .catch((loadError: unknown) => { if (active) setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los cobros."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true); setError(""); setSuccess("");
    try {
      const response = await fetch("/api/finanzas/cobros", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId: Number(accountId), amount: Number(amount), method }) });
      const result = await response.json() as { collection?: { balance: number }; error?: string; message?: string; offline?: boolean };
      if (!response.ok) throw new Error(result.error || "No se pudo registrar el cobro.");
      setSuccess(result.offline ? result.message ?? "" : `Cobro registrado. Saldo pendiente: ${money.format(result.collection?.balance ?? 0)}.`);
      setAmount("");
      if (!result.offline) await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo registrar el cobro.");
    } finally { setSaving(false); }
  }

  const selected = data.receivables.find((item) => String(item.id) === accountId);
  return (
    <div className="space-y-7">
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}
      {loading ? <p className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Cargando cobros…</p> : (
        <section className="grid gap-5 xl:grid-cols-[1fr_360px]">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 font-semibold text-slate-900">Cuentas por cobrar<BotonesExportar informe={() => ({
            title: "Cuentas por cobrar",
            tables: [{ headers: ["Cliente", "Factura", "Estado", "Monto", "Pagado", "Saldo", "Vence"], rows: data.receivables.map((item) => [item.cliente, item.factura?.numeroFactura ?? "", item.estado, item.monto.toFixed(2), item.montoPagado.toFixed(2), item.saldo.toFixed(2), item.fechaVencimiento ? new Date(item.fechaVencimiento).toLocaleDateString("es-BO", { timeZone: "UTC" }) : ""]) }],
            summary: [["Saldo pendiente", money.format(data.receivables.reduce((total, item) => total + item.saldo, 0))]],
          })} /></div>{data.receivables.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">No hay cuentas pendientes.</p> : <div className="divide-y divide-slate-100">{data.receivables.map((item) => <button type="button" key={item.id} onClick={() => setAccountId(String(item.id))} className={`flex w-full items-center gap-4 px-5 py-4 text-left ${String(item.id) === accountId ? "bg-emerald-50/60" : "hover:bg-slate-50"}`}><span className="min-w-0 flex-1"><strong className="block text-slate-800">{item.cliente}</strong><span className="text-xs text-slate-500">{item.factura?.numeroFactura ? `Factura ${item.factura.numeroFactura}` : `Cuenta #${item.id}`} · {item.factura?.sucursal ?? ""}</span></span><strong>{money.format(item.saldo)}</strong></button>)}</div>}</div>
          <form onSubmit={submit} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold text-slate-900">Registrar cobro</h2>{selected ? <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{selected.cliente}<strong className="block mt-1">{money.format(selected.saldo)} pendiente</strong></p> : <p className="text-sm text-slate-500">No hay una cuenta seleccionable.</p>}<label className="block text-xs font-medium text-slate-600">Monto *<input required type="number" min="0.01" step="0.01" max={selected?.saldo} value={amount} onChange={(event) => setAmount(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label><label className="block text-xs font-medium text-slate-600">Método *<select value={method} onChange={(event) => setMethod(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option>EFECTIVO</option><option>TARJETA</option><option>TRANSFERENCIA</option><option>DEPOSITO</option></select></label><button disabled={saving || !selected} className="h-10 w-full rounded-xl bg-emerald-700 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Registrando…" : "Registrar cobro"}</button></form>
        </section>
      )}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 font-semibold text-slate-900">Últimos cobros<BotonesExportar informe={() => ({
        title: "Últimos cobros",
        tables: [{ headers: ["Fecha", "Concepto", "Sucursal", "Método", "Monto"], rows: data.collections.map((item) => [new Date(item.createdAt).toLocaleDateString("es-BO", { timeZone: "America/La_Paz" }), item.concepto, item.sucursal, item.metodoPago ?? "", item.monto.toFixed(2)]) }],
      })} /></div>{data.collections.length === 0 ? <p className="px-5 py-8 text-center text-sm text-slate-500">Sin movimientos registrados.</p> : <div className="divide-y divide-slate-100">{data.collections.map((item) => <div key={item.id} className="flex items-center gap-3 px-5 py-3.5"><span className="flex-1 text-sm text-slate-700">{item.concepto}<span className="block text-xs text-slate-500">{item.sucursal} · {item.metodoPago}</span></span><strong className="text-sm">{money.format(item.monto)}</strong></div>)}</div>}</section>
    </div>
  );
}
