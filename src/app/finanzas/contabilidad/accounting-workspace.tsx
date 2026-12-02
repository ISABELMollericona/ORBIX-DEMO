"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { BookOpenCheck, CirclePlus, FilePlus2, RotateCcw, Save, X } from "lucide-react";
import { AccountMappingPanel } from "./account-mapping-panel";
import { ModalDialog } from "@/components/modal-dialog";

type AccountType = "ACTIVO" | "PASIVO" | "PATRIMONIO" | "INGRESO" | "GASTO";
type Account = {
  id: number;
  codigo: string;
  nombre: string;
  tipo: AccountType;
  naturaleza: string;
  nivel: number;
  idPadre: number | null;
  esDetalle: boolean;
  estado: string;
  padre: { codigo: string; nombre: string } | null;
  _count: { detallesAsiento: number; hijos: number };
};
type EntryLine = {
  id: number;
  cuenta: { id: number; codigo: string; nombre: string };
  debe: number;
  haber: number;
  glosa: string | null;
};
type JournalEntry = {
  id: number;
  fecha: string;
  glosa: string | null;
  tipoAsiento: string | null;
  referencia: string | null;
  detalles: EntryLine[];
};
type DraftLine = {
  key: number;
  accountId: string;
  side: "DEBE" | "HABER";
  amount: string;
};

const accountTypes: AccountType[] = ["ACTIVO", "PASIVO", "PATRIMONIO", "INGRESO", "GASTO"];
const accountTypeNames: Record<AccountType, string> = {
  ACTIVO: "Activo",
  PASIVO: "Pasivo",
  PATRIMONIO: "Patrimonio",
  INGRESO: "Ingreso",
  GASTO: "Gasto",
};
const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });

function localDateValue() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

async function fetchAccountingData() {
  const [accountResponse, entryResponse] = await Promise.all([
    fetch("/api/contabilidad/cuentas", { cache: "no-store" }),
    fetch("/api/contabilidad/asientos", { cache: "no-store" }),
  ]);
  const [accountResult, entryResult] = (await Promise.all([
    accountResponse.json(),
    entryResponse.json(),
  ])) as [
    { error?: string; accounts?: Account[] },
    { error?: string; entries?: JournalEntry[] },
  ];
  if (!accountResponse.ok) throw new Error(accountResult.error || "No se pudo cargar el plan de cuentas.");
  if (!entryResponse.ok) throw new Error(entryResult.error || "No se pudo cargar el libro diario.");
  return {
    accounts: accountResult.accounts ?? [],
    entries: entryResult.entries ?? [],
  };
}

export function AccountingWorkspace({
  canCreate,
  canEdit,
  canDeactivate,
  canMap,
}: {
  canCreate: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
  canMap: boolean;
}) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [accountCode, setAccountCode] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountType, setAccountType] = useState<AccountType>("ACTIVO");
  const [parentId, setParentId] = useState("");
  const [isDetail, setIsDetail] = useState(true);
  const [accountSaving, setAccountSaving] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [entryDate, setEntryDate] = useState(localDateValue);
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([
    { key: 1, accountId: "", side: "DEBE", amount: "" },
    { key: 2, accountId: "", side: "HABER", amount: "" },
  ]);
  const [entrySaving, setEntrySaving] = useState(false);
  const nextLineKey = useRef(3);
  const accountFormRef = useRef<HTMLFormElement>(null);

  async function load() {
    const data = await fetchAccountingData();
    setAccounts(data.accounts);
    setEntries(data.entries);
  }

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const data = await fetchAccountingData();
        if (active) {
          setAccounts(data.accounts);
          setEntries(data.entries);
          setError("");
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo cargar contabilidad.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (loading) return;
    function scrollToAccountingSection() {
      const sectionId = window.location.hash.slice(1);
      if (sectionId !== "plan-cuentas" && sectionId !== "libro-diario") return;
      document.getElementById(sectionId)?.scrollIntoView({ block: "start" });
    }
    scrollToAccountingSection();
    window.addEventListener("hashchange", scrollToAccountingSection);
    return () => window.removeEventListener("hashchange", scrollToAccountingSection);
  }, [loading]);

  const parentOptions = useMemo(
    () => accounts.filter((account) => account.estado === "ACTIVO" && !account.esDetalle && account.tipo === accountType),
    [accounts, accountType],
  );
  const detailAccounts = useMemo(
    () => accounts.filter((account) => account.estado === "ACTIVO" && account.esDetalle),
    [accounts],
  );
  const debitTotal = lines.reduce(
    (total, line) => total + (line.side === "DEBE" ? Math.round((Number(line.amount) || 0) * 100) : 0),
    0,
  );
  const creditTotal = lines.reduce(
    (total, line) => total + (line.side === "HABER" ? Math.round((Number(line.amount) || 0) * 100) : 0),
    0,
  );

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountError("");
    setSuccess("");
    setAccountSaving(true);
    try {
      const response = await fetch("/api/contabilidad/cuentas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codigo: accountCode,
          nombre: accountName,
          tipo: accountType,
          esDetalle: isDetail,
          idPadre: parentId ? Number(parentId) : null,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo crear la cuenta.");
      setAccountCode("");
      setAccountName("");
      setParentId("");
      setIsDetail(true);
      setSuccess("Cuenta contable creada.");
      await load();
      setAccountModalOpen(false);
    } catch (saveError) {
      setAccountError(saveError instanceof Error ? saveError.message : "No se pudo crear la cuenta.");
    } finally {
      setAccountSaving(false);
    }
  }

  async function createEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setEntrySaving(true);
    try {
      const response = await fetch("/api/contabilidad/asientos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: entryDate,
          description,
          reference,
          lines: lines.map((line) => ({
            accountId: Number(line.accountId),
            debit: line.side === "DEBE" ? Number(line.amount) : 0,
            credit: line.side === "HABER" ? Number(line.amount) : 0,
          })),
        }),
      });
      const result = (await response.json()) as { error?: string; entry?: { id: number } };
      if (!response.ok || !result.entry) {
        throw new Error(result.error || "No se pudo registrar el asiento.");
      }
      setSuccess(`Asiento #${result.entry.id} registrado y cuadrado.`);
      setDescription("");
      setReference("");
      setEntryDate(localDateValue());
      setLines([
        { key: nextLineKey.current++, accountId: "", side: "DEBE", amount: "" },
        { key: nextLineKey.current++, accountId: "", side: "HABER", amount: "" },
      ]);
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo registrar el asiento.");
    } finally {
      setEntrySaving(false);
    }
  }

  async function updateAccount(
    id: number,
    body: Record<string, unknown>,
  ) {
    setError("");
    setSuccess("");
    const response = await fetch("/api/contabilidad/cuentas", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...body }),
    });
    const result = (await response.json()) as { error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudo actualizar la cuenta.");
    setSuccess("Plan de cuentas actualizado.");
    await load();
  }

  function updateLine(key: number, patch: Partial<DraftLine>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line));
  }

  return (
    <div className="space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Administración</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Contabilidad</h1>
        <p className="mt-2 text-sm text-slate-500">
          Configura el plan de cuentas y registra asientos manuales balanceados.
        </p>
      </header>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}
      <AccountMappingPanel canEdit={canMap} />

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Cargando libro contable…</div>
      ) : (
        <>
          {canCreate && (
            <div className="flex justify-end">
              <button type="button" onClick={() => { setAccountError(""); setAccountModalOpen(true); }} className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">
                <CirclePlus size={16} /> Agregar cuenta
              </button>
              {accountModalOpen && (
                <ModalDialog
                  title="Agregar cuenta al plan"
                  description="Define el código, tipo y jerarquía de la nueva cuenta."
                  confirmLabel={accountSaving ? "Guardando…" : "Crear cuenta"}
                  size="lg"
                  busy={accountSaving}
                  onClose={() => setAccountModalOpen(false)}
                  onConfirm={() => accountFormRef.current?.requestSubmit()}
                >
                  <form ref={accountFormRef} onSubmit={createAccount} className="grid gap-3 sm:grid-cols-2">
                    {accountError && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 sm:col-span-2">{accountError}</p>}
                    <label className="space-y-1 text-xs font-medium text-slate-600">
                      Código
                      <input required maxLength={40} value={accountCode} onChange={(event) => setAccountCode(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                    </label>
                    <label className="space-y-1 text-xs font-medium text-slate-600">
                      Nombre
                      <input required minLength={2} maxLength={180} value={accountName} onChange={(event) => setAccountName(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                    </label>
                    <label className="space-y-1 text-xs font-medium text-slate-600">
                      Tipo
                      <select value={accountType} onChange={(event) => { setAccountType(event.target.value as AccountType); setParentId(""); }} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">
                        {accountTypes.map((type) => <option key={type} value={type}>{accountTypeNames[type]}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1 text-xs font-medium text-slate-600">
                      Cuenta padre (opcional)
                      <select value={parentId} onChange={(event) => setParentId(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">
                        <option value="">Nivel principal</option>
                        {parentOptions.map((account) => <option key={account.id} value={account.id}>{account.codigo} · {account.nombre}</option>)}
                      </select>
                    </label>
                    <label className="flex items-center gap-2 self-end pb-2 text-xs font-medium text-slate-600 sm:col-span-2">
                      <input type="checkbox" checked={isDetail} onChange={(event) => setIsDetail(event.target.checked)} className="size-4 accent-emerald-700" />
                      Permite movimientos
                    </label>
                    <p className="text-xs text-slate-500 sm:col-span-2">La naturaleza se asigna según el tipo de cuenta; una cuenta padre debe tener cuentas hijas antes de registrar movimientos.</p>
                  </form>
                </ModalDialog>
              )}
            </div>
          )}

          <section id="plan-cuentas" className="scroll-mt-24 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
              <BookOpenCheck size={17} className="text-emerald-700" />
              <h2 className="font-semibold text-slate-900">Plan de cuentas</h2>
              <span className="ml-auto text-xs text-slate-500">{accounts.length} cuentas</span>
            </div>
            {accounts.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3 font-medium">Código</th>
                      <th className="px-5 py-3 font-medium">Cuenta</th>
                      <th className="px-5 py-3 font-medium">Tipo / naturaleza</th>
                      <th className="px-5 py-3 font-medium">Jerarquía</th>
                      <th className="px-5 py-3 text-center font-medium">Estado</th>
                      <th className="px-5 py-3 text-right font-medium">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {accounts.map((account) => (
                      <AccountRow
                        key={account.id}
                        account={account}
                        canEdit={canEdit}
                        canDeactivate={canDeactivate}
                        onUpdate={updateAccount}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-5 py-10 text-center text-sm text-slate-500">Crea la primera cuenta contable para comenzar.</p>
            )}
          </section>

          {canCreate && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center gap-2">
                <FilePlus2 size={17} className="text-emerald-700" />
                <h2 className="font-semibold text-slate-900">Registrar asiento manual</h2>
              </div>
              <form onSubmit={createEntry} className="space-y-4">
                <div className="grid gap-3 md:grid-cols-3">
                  <label className="space-y-1 text-xs font-medium text-slate-600">
                    Fecha
                    <input required type="date" value={entryDate} onChange={(event) => setEntryDate(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-slate-600 md:col-span-2">
                    Glosa
                    <input required minLength={3} maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-slate-600 md:col-span-3">
                    Referencia (opcional)
                    <input maxLength={120} value={reference} onChange={(event) => setReference(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                  </label>
                </div>

                <div className="space-y-2">
                  {lines.map((line) => (
                    <div key={line.key} className="grid gap-2 rounded-xl border border-slate-100 p-3 sm:grid-cols-[minmax(0,1.5fr)_140px_160px_40px]">
                      <select required value={line.accountId} onChange={(event) => updateLine(line.key, { accountId: event.target.value })} className="h-10 min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-sm">
                        <option value="">Selecciona cuenta de detalle</option>
                        {detailAccounts.map((account) => <option key={account.id} value={account.id}>{account.codigo} · {account.nombre}</option>)}
                      </select>
                      <select value={line.side} onChange={(event) => updateLine(line.key, { side: event.target.value as DraftLine["side"] })} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm">
                        <option value="DEBE">Debe</option>
                        <option value="HABER">Haber</option>
                      </select>
                      <input required type="number" min="0.01" max="1000000000" step="0.01" value={line.amount} onChange={(event) => updateLine(line.key, { amount: event.target.value })} placeholder="Monto BOB" className="h-10 rounded-lg border border-slate-200 px-3 text-right text-sm tabular-nums" />
                      <button type="button" disabled={lines.length <= 2} onClick={() => setLines((current) => current.filter((entry) => entry.key !== line.key))} className="grid size-10 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-30" aria-label="Quitar línea">
                        <X size={15} />
                      </button>
                    </div>
                  ))}
                  <button type="button" onClick={() => setLines((current) => [...current, { key: nextLineKey.current++, accountId: "", side: "DEBE", amount: "" }])} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <CirclePlus size={14} /> Agregar línea
                  </button>
                </div>

                <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl p-3 ${debitTotal === creditTotal && debitTotal > 0 ? "bg-emerald-50" : "bg-amber-50"}`}>
                  <span className="text-sm font-semibold text-slate-800">
                    Debe {money.format(debitTotal / 100)} · Haber {money.format(creditTotal / 100)}
                  </span>
                  <span className={`text-xs font-semibold ${debitTotal === creditTotal && debitTotal > 0 ? "text-emerald-800" : "text-amber-800"}`}>
                    {debitTotal === creditTotal && debitTotal > 0 ? "Asiento cuadrado" : "Debe y haber deben coincidir"}
                  </span>
                </div>
                <button type="submit" disabled={entrySaving || detailAccounts.length === 0 || debitTotal <= 0 || debitTotal !== creditTotal} className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50">
                  <Save size={15} />{entrySaving ? "Registrando…" : "Guardar asiento"}
                </button>
                {detailAccounts.length === 0 && <p className="text-xs text-slate-500">Crea cuentas de detalle activas para registrar asientos.</p>}
              </form>
              <p className="mt-3 text-xs leading-5 text-slate-500">
                Estos asientos son manuales. Ventas, compras, cobros y pagos generan asientos automáticos únicamente cuando las cuentas correspondientes están configuradas arriba.
              </p>
            </section>
          )}

          <section id="libro-diario" className="scroll-mt-24 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
              <BookOpenCheck size={17} className="text-emerald-700" />
              <h2 className="font-semibold text-slate-900">Libro diario reciente</h2>
              <span className="ml-auto text-xs text-slate-500">Últimos {entries.length}</span>
            </div>
            {entries.length ? (
              <div className="divide-y divide-slate-100">
                {entries.map((entry) => (
                  <details key={entry.id} className="group px-5 py-3">
                    <summary className="flex cursor-pointer flex-wrap items-center gap-3 text-sm">
                      <span className="w-24 text-xs text-slate-500">{new Date(entry.fecha).toLocaleDateString("es-BO")}</span>
                      <span className="min-w-0 flex-1 font-medium text-slate-800">Asiento #{entry.id} · {entry.glosa || "Sin glosa"}</span>
                      <span className="text-xs text-slate-500">{entry.referencia || entry.tipoAsiento || "Manual"}</span>
                      <span className="text-sm font-semibold tabular-nums text-slate-900">
                        {money.format(entry.detalles.reduce((total, line) => total + line.debe, 0))}
                      </span>
                    </summary>
                    <div className="mt-3 overflow-x-auto rounded-lg bg-slate-50">
                      <table className="w-full min-w-[520px] text-left text-xs">
                        <thead className="text-slate-500">
                          <tr><th className="px-3 py-2">Cuenta</th><th className="px-3 py-2 text-right">Debe</th><th className="px-3 py-2 text-right">Haber</th></tr>
                        </thead>
                        <tbody>
                          {entry.detalles.map((line) => (
                            <tr key={line.id} className="border-t border-slate-200">
                              <td className="px-3 py-2 text-slate-700">{line.cuenta.codigo} · {line.cuenta.nombre}</td>
                              <td className="px-3 py-2 text-right tabular-nums">{line.debe ? money.format(line.debe) : "—"}</td>
                              <td className="px-3 py-2 text-right tabular-nums">{line.haber ? money.format(line.haber) : "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                ))}
              </div>
            ) : (
              <p className="px-5 py-8 text-center text-sm text-slate-500">Todavía no hay asientos registrados.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function AccountRow({
  account,
  canEdit,
  canDeactivate,
  onUpdate,
}: {
  account: Account;
  canEdit: boolean;
  canDeactivate: boolean;
  onUpdate: (id: number, body: Record<string, unknown>) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [code, setCode] = useState(account.codigo);
  const [name, setName] = useState(account.nombre);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setSaving(true);
    setError("");
    try {
      await onUpdate(account.id, { codigo: code, nombre: name });
      setEditing(false);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar la cuenta.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus() {
    setSaving(true);
    setError("");
    try {
      await onUpdate(account.id, {
        operation: "estado",
        estado: account.estado === "ACTIVO" ? "INACTIVO" : "ACTIVO",
      });
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : "No se pudo cambiar el estado.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <tr>
        <td className="px-5 py-3.5 font-mono text-xs text-slate-600">{account.codigo}</td>
        <td className="px-5 py-3.5">
          <span className="block font-medium text-slate-800" style={{ paddingLeft: `${Math.min(account.nivel - 1, 5) * 12}px` }}>{account.nombre}</span>
          {!account.esDetalle && <span className="mt-1 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">Agrupadora</span>}
        </td>
        <td className="px-5 py-3.5 text-slate-600">{accountTypeNames[account.tipo]} · {account.naturaleza}</td>
        <td className="px-5 py-3.5 text-xs text-slate-500">{account.padre ? `${account.padre.codigo} · ${account.padre.nombre}` : `Nivel ${account.nivel}`}</td>
        <td className="px-5 py-3.5 text-center">
          <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${account.estado === "ACTIVO" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{account.estado}</span>
        </td>
        <td className="px-5 py-3.5 text-right">
          <div className="flex justify-end gap-2">
            {canEdit && <button type="button" onClick={() => setEditing((current) => !current)} className="h-8 rounded-lg border border-slate-200 px-2 text-xs font-medium text-slate-700">Editar</button>}
            {(account.estado === "ACTIVO" ? canDeactivate : canEdit) && (
              <button type="button" disabled={saving} onClick={() => void toggleStatus()} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-medium text-slate-700 disabled:opacity-50">
                {account.estado === "ACTIVO" ? <X size={12} /> : <RotateCcw size={12} />}
                {account.estado === "ACTIVO" ? "Desactivar" : "Activar"}
              </button>
            )}
          </div>
          {error && !editing && <p role="alert" className="mt-2 text-xs text-rose-700">{error}</p>}
        </td>
      </tr>
      {editing && canEdit && (
        <ModalDialog
          title="Editar cuenta"
          description="Actualiza el código o nombre de esta cuenta."
          confirmLabel={saving ? "Guardando…" : "Guardar cambios"}
          busy={saving}
          onClose={() => setEditing(false)}
          onConfirm={() => void save()}
        >
          <div className="space-y-3">
            {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
            <label className="block space-y-1 text-xs font-medium text-slate-600">Código<input value={code} onChange={(event) => setCode(event.target.value)} maxLength={40} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
            <label className="block space-y-1 text-xs font-medium text-slate-600">Nombre<input value={name} onChange={(event) => setName(event.target.value)} maxLength={180} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
          </div>
        </ModalDialog>
      )}
    </>
  );
}
