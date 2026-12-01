"use client";

import { useEffect, useMemo, useState } from "react";
import { BookOpenCheck } from "lucide-react";

type Account = { id: number; codigo: string; nombre: string; naturaleza: string };
type LedgerLine = {
  id: number;
  fecha: string;
  nroAsiento: string | null;
  glosa: string;
  tipoAsiento: string | null;
  referencia: string | null;
  debe: number;
  haber: number;
  saldo: number;
};
type Ledger = {
  account: Account;
  openingBalance: number;
  debitTotal: number;
  creditTotal: number;
  closingBalance: number;
  truncated: boolean;
  lines: LedgerLine[];
};
type LedgerResponse = { accounts: Account[]; ledger: Ledger | null; error?: string };
const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const toInputDate = (date: Date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
};

export default function GeneralLedgerPage() {
  const today = new Date();
  const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
  const [from, setFrom] = useState(toInputDate(firstDay));
  const [to, setTo] = useState(toInputDate(today));
  const [accountId, setAccountId] = useState("");
  const [data, setData] = useState<LedgerResponse | null>(null);
  const [loadedQuery, setLoadedQuery] = useState("");
  const [error, setError] = useState("");
  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (accountId) {
      params.set("cuentaId", accountId);
      params.set("desde", from);
      params.set("hasta", to);
    }
    return params.toString();
  }, [accountId, from, to]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/contabilidad/libro-mayor${query ? `?${query}` : ""}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as LedgerResponse;
        if (!response.ok) throw new Error(result.error || "No se pudo consultar el libro mayor.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setData(result);
        if (!accountId && result.accounts.length) setAccountId(String(result.accounts[0].id));
        setError("");
      })
      .catch((loadError: unknown) => {
        if (active) {
          setData(null);
          setError(loadError instanceof Error ? loadError.message : "No se pudo consultar el libro mayor.");
        }
      })
      .finally(() => { if (active) setLoadedQuery(query); });
    return () => { active = false; };
  }, [query, accountId]);

  const loading = loadedQuery !== query;
  const ledger = data?.ledger;
  const openingDebit = ledger
    ? ledger.account.naturaleza === "DEUDORA"
      ? Math.max(ledger.openingBalance, 0)
      : Math.max(-ledger.openingBalance, 0)
    : 0;
  const openingCredit = ledger
    ? ledger.account.naturaleza === "ACREEDORA"
      ? Math.max(ledger.openingBalance, 0)
      : Math.max(-ledger.openingBalance, 0)
    : 0;
  return (
    <div className="space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Contabilidad</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Libro Mayor</h1>
        <p className="mt-2 text-sm text-slate-500">Movimientos por cuenta del libro diario con saldo de apertura y saldo acumulado.</p>
      </header>

      <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-[minmax(220px,1.5fr)_1fr_1fr]">
        <label className="text-xs font-medium text-slate-600">Cuenta contable
          <select value={accountId} onChange={(event) => setAccountId(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
            <option value="">Selecciona cuenta</option>
            {data?.accounts.map((account) => <option key={account.id} value={account.id}>{account.codigo} · {account.nombre}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-600">Desde<input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
        <label className="text-xs font-medium text-slate-600">Hasta<input type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
      </section>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {loading ? <p className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Consultando asientos…</p> : !accountId ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No hay cuentas de detalle activas para consultar.</p>
      ) : ledger && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Saldo inicial", value: ledger.openingBalance },
              { label: "Debe del periodo", value: ledger.debitTotal },
              { label: "Haber del periodo", value: ledger.creditTotal },
              { label: "Saldo final", value: ledger.closingBalance },
            ].map((item) => <article key={item.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-xs font-medium text-slate-500">{item.label}</p><p className="mt-2 text-xl font-bold tabular-nums text-slate-950">{money.format(item.value)}</p></article>)}
          </section>
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4"><BookOpenCheck size={17} className="text-emerald-700" /><h2 className="text-sm font-semibold text-slate-800">{ledger.account.codigo} · {ledger.account.nombre}</h2><span className="ml-auto text-xs text-slate-500">Naturaleza {ledger.account.naturaleza.toLowerCase()}</span></div>
            {ledger.truncated && <p role="status" className="border-b border-amber-100 bg-amber-50 px-5 py-3 text-xs text-amber-800">Se muestran los primeros 1.000 movimientos del periodo. Reduce el rango para consultar más detalle.</p>}
            {ledger.lines.length ? <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-medium">Fecha</th><th className="px-5 py-3 font-medium">Asiento / referencia</th><th className="px-5 py-3 font-medium">Glosa</th><th className="px-5 py-3 text-right font-medium">Debe</th><th className="px-5 py-3 text-right font-medium">Haber</th><th className="px-5 py-3 text-right font-medium">Saldo</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  <tr className="bg-slate-50/60"><td className="px-5 py-3 text-slate-500">Antes del periodo</td><td className="px-5 py-3 text-slate-500">—</td><td className="px-5 py-3 font-medium text-slate-700">Saldo de apertura</td><td className="px-5 py-3 text-right tabular-nums">{money.format(openingDebit)}</td><td className="px-5 py-3 text-right tabular-nums">{money.format(openingCredit)}</td><td className="px-5 py-3 text-right font-semibold tabular-nums">{money.format(ledger.openingBalance)}</td></tr>
                  {ledger.lines.map((line) => <tr key={line.id}>
                    <td className="whitespace-nowrap px-5 py-3.5 text-slate-500">{new Intl.DateTimeFormat("es-BO", { dateStyle: "short", timeZone: "America/La_Paz" }).format(new Date(line.fecha))}</td>
                    <td className="px-5 py-3.5 text-slate-600">{line.nroAsiento || `#${line.id}`}{line.referencia && <span className="mt-0.5 block text-xs text-slate-400">{line.referencia}</span>}</td>
                    <td className="max-w-[360px] px-5 py-3.5 text-slate-700">{line.glosa}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{money.format(line.debe)}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{money.format(line.haber)}</td>
                    <td className="px-5 py-3.5 text-right font-medium tabular-nums">{money.format(line.saldo)}</td>
                  </tr>)}
                </tbody>
              </table>
            </div> : <p className="px-5 py-10 text-center text-sm text-slate-500">No hay movimientos de esta cuenta en el periodo.</p>}
          </section>
        </>
      )}
    </div>
  );
}
