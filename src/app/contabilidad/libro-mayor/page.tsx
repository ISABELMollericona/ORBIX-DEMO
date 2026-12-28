"use client";

// Disposición de CHAVIX (contabilidad_libromayor.blade.php): Libro Mayor y Balance de Sumas y Saldos.
import { useEffect, useState } from "react";
import { BookOpen, Scale, Search } from "lucide-react";
import { api, errorText, fieldClass, labelClass, primaryButton, useCardLabels } from "@/app/finanzas/finance-ui";
import { toast } from "@/lib/notify";
import { BotonesExportar } from "@/components/exportar";

type Account = { id: number; codigo: string; nombre: string; naturaleza: string; tipo: string };
type LedgerLine = { id: number; fecha: string; nroAsiento: string; asientoGlosa: string; debe: number; haber: number };
type Ledger = { account: Account; lines: LedgerLine[] };
type BalanceRow = {
  id: number; codigo: string; nombre: string; tipo: string;
  totalDebe: number; totalHaber: number; saldoDeudor: number; saldoAcreedor: number;
};

const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" });
const money = (value: number) => (Math.round(value * 100) / 100 + 0).toFixed(2);

function dateParams(from: string, to: string, extra: Record<string, string> = {}) {
  return new URLSearchParams(Object.entries({ ...extra, desde: from, hasta: to }).filter(([, value]) => value));
}

export default function LedgerPage() {
  const [tab, setTab] = useState<"mayor" | "balance">("mayor");
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountId, setAccountId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [balanceFrom, setBalanceFrom] = useState("");
  const [balanceTo, setBalanceTo] = useState("");
  const [balance, setBalance] = useState<BalanceRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const ledgerRef = useCardLabels();
  const balanceRef = useCardLabels();

  useEffect(() => {
    api<{ accounts: Account[] }>("/api/contabilidad/libro-mayor")
      .then((result) => setAccounts(result.accounts))
      .catch((error: unknown) => toast(errorText(error), "error"));
  }, []);

  async function consult() {
    if (!accountId) { toast("Seleccione una cuenta", "warning"); return; }
    setLoading(true);
    try {
      const result = await api<{ ledger: Ledger }>(`/api/contabilidad/libro-mayor?${dateParams(from, to, { cuentaId: accountId })}`);
      setLedger(result.ledger);
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setLoading(false);
    }
  }

  async function consultBalance() {
    setLoading(true);
    try {
      const result = await api<{ balance: BalanceRow[] }>(`/api/contabilidad/balance?${dateParams(balanceFrom, balanceTo)}`);
      setBalance(result.balance);
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setLoading(false);
    }
  }

  // El saldo se acumula dentro del período consultado, como en CHAVIX.
  const debitNature = ledger?.account.naturaleza === "DEUDORA";
  const rows = (ledger?.lines ?? []).reduce<(LedgerLine & { saldo: number })[]>((list, line) => {
    const previous = list.at(-1)?.saldo ?? 0;
    return [...list, { ...line, saldo: previous + (debitNature ? line.debe - line.haber : line.haber - line.debe) }];
  }, []);
  const finalBalance = rows.at(-1)?.saldo ?? 0;
  const sum = (values: number[]) => money(values.reduce((total, value) => total + value, 0));

  const tabClass = (name: string) =>
    `inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold ${tab === name ? "border-emerald-700 bg-white text-emerald-700" : "border-transparent text-slate-500"}`;

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div role="tablist" className="gf-tabs flex border-b border-slate-200 bg-slate-50">
        <button type="button" role="tab" aria-selected={tab === "mayor"} onClick={() => setTab("mayor")} className={tabClass("mayor")}><BookOpen size={15} /> Libro Mayor</button>
        <button type="button" role="tab" aria-selected={tab === "balance"} onClick={() => setTab("balance")} className={tabClass("balance")}><Scale size={15} /> Balance de Sumas y Saldos</button>
      </div>

      {tab === "mayor" ? (
        <>
          <div className="gf-filters flex flex-wrap items-end gap-2 border-b border-slate-200 p-3">
            <label className={`${labelClass} min-w-[250px] flex-1`}>Cuenta
              <select value={accountId} onChange={(event) => setAccountId(event.target.value)} className={fieldClass}>
                <option value="">Seleccionar cuenta...</option>
                {accounts.map((account) => <option key={account.id} value={account.id}>{account.codigo} - {account.nombre}</option>)}
              </select>
            </label>
            <label className={labelClass}>Desde<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className={fieldClass} /></label>
            <label className={labelClass}>Hasta<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className={fieldClass} /></label>
            <button type="button" disabled={loading} onClick={() => void consult()} className={primaryButton}><Search size={14} /> Consultar</button>
            <BotonesExportar disabled={!ledger} informe={() => ({
              title: "Libro Mayor",
              tables: [{ headers: ["Fecha", "Nro. Asiento", "Glosa", "Debe", "Haber", "Saldo"], rows: rows.map((line) => [day.format(new Date(line.fecha)).split("-").reverse().join("/"), line.nroAsiento, line.asientoGlosa, line.debe > 0 ? money(line.debe) : "", line.haber > 0 ? money(line.haber) : "", money(line.saldo)]) }],
              summary: [["Cuenta", `${ledger!.account.codigo} - ${ledger!.account.nombre}`], ["Período", from || to ? `${from ? from.split("-").reverse().join("/") : "inicio"} al ${to ? to.split("-").reverse().join("/") : "hoy"}` : "Todo"], ["Total Debe", sum(rows.map((line) => line.debe))], ["Total Haber", sum(rows.map((line) => line.haber))], ["Saldo", `${money(finalBalance)} Bs`]],
            })} />
          </div>

          {ledger && (
            <>
              <div className="gf-ledger-head flex flex-wrap items-center gap-6 border-b border-slate-200 bg-emerald-50 px-4 py-3">
                {[["Código", ledger.account.codigo], ["Cuenta", ledger.account.nombre], ["Tipo", ledger.account.tipo], ["Naturaleza", ledger.account.naturaleza]].map(([label, value]) => (
                  <p key={label}><span className="block text-[11px] text-slate-500">{label}</span><strong className="text-sm">{value}</strong></p>
                ))}
                <p className="gf-saldo ml-auto text-right">
                  <span className="block text-[11px] text-slate-500">Saldo</span>
                  <strong className={`text-lg ${finalBalance >= 0 ? "text-green-700" : "text-rose-700"}`}>{money(finalBalance)} Bs</strong>
                </p>
              </div>
              {rows.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-slate-400">No hay movimientos para esta cuenta en el período</p>
              ) : (
                <div className="overflow-x-auto">
                  <table ref={ledgerRef} className="gf-cards gf-compact w-full text-left">
                    <thead><tr><th>Fecha</th><th className="text-center">Nro. Asiento</th><th>Glosa</th><th className="text-right">Debe</th><th className="text-right">Haber</th><th className="text-right">Saldo</th></tr></thead>
                    <tbody>
                      {rows.map((line) => (
                        <tr key={line.id}>
                          <td>{day.format(new Date(line.fecha))}</td>
                          <td className="text-center">{line.nroAsiento}</td>
                          <td>{line.asientoGlosa}</td>
                          <td className="text-right tabular-nums">{line.debe > 0 ? money(line.debe) : ""}</td>
                          <td className="text-right tabular-nums">{line.haber > 0 ? money(line.haber) : ""}</td>
                          <td className="text-right tabular-nums">{money(line.saldo)}</td>
                        </tr>
                      ))}
                      <tr className="font-bold">
                        <td /><td /><td>Totales:</td>
                        <td className="text-right tabular-nums">{sum(rows.map((line) => line.debe))}</td>
                        <td className="text-right tabular-nums">{sum(rows.map((line) => line.haber))}</td>
                        <td className="text-right tabular-nums">{money(finalBalance)} Bs</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <div className="gf-filters flex flex-wrap items-end gap-2 border-b border-slate-200 p-3">
            <label className={labelClass}>Desde<input type="date" value={balanceFrom} onChange={(event) => setBalanceFrom(event.target.value)} className={fieldClass} /></label>
            <label className={labelClass}>Hasta<input type="date" value={balanceTo} onChange={(event) => setBalanceTo(event.target.value)} className={fieldClass} /></label>
            <button type="button" disabled={loading} onClick={() => void consultBalance()} className={primaryButton}><Search size={14} /> Consultar Balance</button>
            <BotonesExportar disabled={!balance} informe={() => ({
              title: "Balance de Sumas y Saldos",
              tables: [{ headers: ["Código", "Cuenta", "Tipo", "Total Debe", "Total Haber", "Saldo Deudor", "Saldo Acreedor"], rows: (balance ?? []).map((row) => [row.codigo, row.nombre, row.tipo, money(row.totalDebe), money(row.totalHaber), row.saldoDeudor > 0 ? money(row.saldoDeudor) : "", row.saldoAcreedor > 0 ? money(row.saldoAcreedor) : ""]) }],
              summary: [["Período", balanceFrom || balanceTo ? `${balanceFrom ? balanceFrom.split("-").reverse().join("/") : "inicio"} al ${balanceTo ? balanceTo.split("-").reverse().join("/") : "hoy"}` : "Todo"], ["Total Debe", sum((balance ?? []).map((row) => row.totalDebe))], ["Total Haber", sum((balance ?? []).map((row) => row.totalHaber))], ["Saldo Deudor", sum((balance ?? []).map((row) => row.saldoDeudor))], ["Saldo Acreedor", sum((balance ?? []).map((row) => row.saldoAcreedor))]],
            })} />
          </div>
          {balance && (balance.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-slate-400">No hay movimientos contables en el período</p>
          ) : (
            <div className="overflow-x-auto">
              <table ref={balanceRef} className="gf-cards gf-compact w-full text-left">
                <thead><tr><th>Código</th><th>Cuenta</th><th>Tipo</th><th className="text-right">Total Debe</th><th className="text-right">Total Haber</th><th className="text-right">Saldo Deudor</th><th className="text-right">Saldo Acreedor</th></tr></thead>
                <tbody>
                  {balance.map((row) => (
                    <tr key={row.id}>
                      <td>{row.codigo}</td><td>{row.nombre}</td><td>{row.tipo}</td>
                      <td className="text-right tabular-nums">{money(row.totalDebe)}</td>
                      <td className="text-right tabular-nums">{money(row.totalHaber)}</td>
                      <td className="text-right tabular-nums">{row.saldoDeudor > 0 ? money(row.saldoDeudor) : ""}</td>
                      <td className="text-right tabular-nums">{row.saldoAcreedor > 0 ? money(row.saldoAcreedor) : ""}</td>
                    </tr>
                  ))}
                  <tr className="font-bold">
                    <td /><td /><td>Totales:</td>
                    <td className="text-right tabular-nums">{sum(balance.map((row) => row.totalDebe))}</td>
                    <td className="text-right tabular-nums">{sum(balance.map((row) => row.totalHaber))}</td>
                    <td className="text-right tabular-nums">{sum(balance.map((row) => row.saldoDeudor))}</td>
                    <td className="text-right tabular-nums">{sum(balance.map((row) => row.saldoAcreedor))}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
