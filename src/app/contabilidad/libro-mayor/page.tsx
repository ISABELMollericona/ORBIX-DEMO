"use client";

import { FormEvent, useEffect, useState } from "react";

type Account = { id: number; codigo: string; nombre: string; naturaleza: string };
type Ledger = { account: Account; from: string; to: string; openingBalance: number; debitTotal: number; creditTotal: number; closingBalance: number; truncated: boolean; lines: Array<{ id: number; fecha: string; nroAsiento: number; glosa: string; debe: number; haber: number; saldo: number }> };
type LedgerData = { accounts: Account[]; ledger: Ledger | null; error?: string };
const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const dateLabel = new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeZone: "America/La_Paz" });

export default function LedgerPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountId, setAccountId] = useState("");
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/contabilidad/libro-mayor", { cache: "no-store" })
      .then(async (response) => { const result = await response.json() as LedgerData; if (!response.ok) throw new Error(result.error || "No se pudo cargar el plan de cuentas."); return result; })
      .then((result) => { if (!active) return; setAccounts(result.accounts); setAccountId(String(result.accounts[0]?.id ?? "")); })
      .catch((loadError: unknown) => { if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo cargar el Libro Mayor."); });
    return () => { active = false; };
  }, []);

  async function consult(event: FormEvent) {
    event.preventDefault();
    if (!accountId || !from || !to) { setError("Selecciona cuenta y rango de fechas."); return; }
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ cuentaId: accountId, desde: from, hasta: to });
      const response = await fetch(`/api/contabilidad/libro-mayor?${params}`, { cache: "no-store" });
      const result = await response.json() as LedgerData;
      if (!response.ok) throw new Error(result.error || "No se pudo consultar el Libro Mayor.");
      setLedger(result.ledger);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudo consultar el Libro Mayor.");
    } finally { setLoading(false); }
  }

  return (
    <div className="space-y-7">
      <header><p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Contabilidad</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Libro Mayor</h1><p className="mt-2 text-sm text-slate-500">Movimientos contables por cuenta, saldo inicial y saldo acumulado.</p></header>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      <form onSubmit={consult} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-4">
        <label className="text-xs font-medium text-slate-600 md:col-span-2">Cuenta<select required value={accountId} onChange={(event) => setAccountId(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="">Seleccionar</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.codigo} · {account.nombre}</option>)}</select></label>
        <label className="text-xs font-medium text-slate-600">Desde<input required type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
        <label className="text-xs font-medium text-slate-600">Hasta<input required type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
        <button disabled={loading} className="h-10 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white md:col-span-4">{loading ? "Consultando…" : "Consultar Libro Mayor"}</button>
      </form>
      {ledger && (
        <>
          <section className="grid gap-3 sm:grid-cols-4">{[
            ["Saldo inicial", ledger.openingBalance],
            ["Debe", ledger.debitTotal],
            ["Haber", ledger.creditTotal],
            ["Saldo final", ledger.closingBalance],
          ].map(([label, value]) => <article key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-2 text-lg font-bold tabular-nums">{money.format(Number(value))}</p></article>)}</section>
          {ledger.truncated && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">La consulta supera 1.000 movimientos; acorta el rango para revisar todos los registros.</p>}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-100 px-5 py-4"><h2 className="font-semibold text-slate-900">{ledger.account.codigo} · {ledger.account.nombre}</h2><p className="mt-1 text-xs text-slate-500">{dateLabel.format(new Date(ledger.from))} — {dateLabel.format(new Date(ledger.to))}</p></div>{ledger.lines.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">No hay movimientos en el periodo.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Fecha</th><th className="px-4 py-3">Asiento</th><th className="px-4 py-3">Concepto</th><th className="px-4 py-3 text-right">Debe</th><th className="px-4 py-3 text-right">Haber</th><th className="px-4 py-3 text-right">Saldo</th></tr></thead><tbody className="divide-y divide-slate-100">{ledger.lines.map((line) => <tr key={line.id}><td className="px-4 py-3 text-slate-500">{dateLabel.format(new Date(line.fecha))}</td><td className="px-4 py-3 font-medium text-slate-700">#{line.nroAsiento}</td><td className="px-4 py-3 text-slate-700">{line.glosa}</td><td className="px-4 py-3 text-right tabular-nums">{money.format(line.debe)}</td><td className="px-4 py-3 text-right tabular-nums">{money.format(line.haber)}</td><td className="px-4 py-3 text-right font-semibold tabular-nums">{money.format(line.saldo)}</td></tr>)}</tbody></table></div>}</section>
        </>
      )}
    </div>
  );
}
