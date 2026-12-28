"use client";

// Disposición de CHAVIX (contabilidad_plancuentas.blade.php).
import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, X } from "lucide-react";
import {
  api, errorText, fieldClass, FinanceDialog, labelClass, primaryButton, secondaryButton, useCardLabels,
} from "@/app/finanzas/finance-ui";
import { AccountMappingPanel } from "@/app/finanzas/contabilidad/account-mapping-panel";
import { toast } from "@/lib/notify";
import { BotonesExportar } from "@/components/exportar";

type Account = {
  id: number; codigo: string; nombre: string; tipo: string; naturaleza: string;
  nivel: number; idPadre: number | null; esDetalle: boolean; estado: string;
};
type Draft = Omit<Account, "id" | "idPadre"> & { id: number | null; idPadre: number | null };

const types = [
  ["ACTIVO", "Activo"], ["PASIVO", "Pasivo"], ["PATRIMONIO", "Patrimonio"],
  ["INGRESO", "Ingreso"], ["GASTO", "Gasto"], ["COSTO", "Costo"],
];
const levels = [[1, "1 - Grupo"], [2, "2 - Subgrupo"], [3, "3 - Cuenta"], [4, "4 - Subcuenta"]] as const;
const emptyDraft: Draft = {
  id: null, codigo: "", nombre: "", tipo: "ACTIVO", naturaleza: "DEUDORA",
  nivel: 3, idPadre: null, esDetalle: true, estado: "ACTIVO",
};

export function ChartOfAccounts({ canMap }: { canMap: boolean }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [type, setType] = useState("");
  const [term, setTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [mappingOpen, setMappingOpen] = useState(false);
  const tableRef = useCardLabels();

  const load = useCallback(() => api<{ accounts: Account[] }>("/api/contabilidad/cuentas")
    .then((result) => setAccounts(result.accounts))
    .catch((error: unknown) => toast(errorText(error), "error"))
    .finally(() => setLoading(false)), []);

  useEffect(() => { void load(); }, [load]);

  const needle = term.trim().toLowerCase();
  const rows = accounts.filter((account) =>
    (!type || account.tipo === type) &&
    (!needle || account.codigo.toLowerCase().includes(needle) || account.nombre.toLowerCase().includes(needle)));

  const close = useCallback(() => setDraft(null), []);
  const change = (patch: Partial<Draft>) => setDraft((current) => (current ? { ...current, ...patch } : current));

  async function save() {
    if (!draft) return;
    if (!draft.codigo.trim() || !draft.nombre.trim()) { toast("Código y Nombre son obligatorios", "warning"); return; }
    setSaving(true);
    try {
      const result = await api<{ message: string }>("/api/contabilidad/cuentas", draft);
      toast(result.message, "success");
      setDraft(null);
      await load();
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="gf-filters flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-white p-3">
        <div className="min-w-[260px] flex-1">
          <span className={labelClass}>Buscar en Plan de Cuentas</span>
          <div className="gf-pair flex gap-2">
            <select aria-label="Tipo de cuenta" value={type} onChange={(event) => setType(event.target.value)} className={`${fieldClass} max-w-[180px]`}>
              <option value="">Todos los tipos</option>
              {types.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <input aria-label="Buscar cuenta" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Buscar por código o nombre..." className={fieldClass} />
          </div>
        </div>
        {canMap && <button type="button" onClick={() => setMappingOpen(true)} className={`gf-op ${secondaryButton}`}>Mapeo contable</button>}
        <button type="button" onClick={() => setDraft(emptyDraft)} className={`gf-op ${primaryButton}`}><Plus size={15} /> Nueva Cuenta</button>
        <BotonesExportar disabled={loading} informe={() => ({
          title: "Plan de Cuentas",
          tables: [{ headers: ["Código", "Nombre de cuenta", "Tipo", "Naturaleza", "Nivel", "Detalle", "Estado"], rows: rows.map((account) => [account.codigo, account.nombre, account.tipo, account.naturaleza, account.nivel, account.esDetalle ? "Sí" : "No", account.estado]) }],
          summary: [["Tipo", types.find(([value]) => value === type)?.[1] ?? "Todos"], ...(needle ? [["Búsqueda", term.trim()] as [string, string]] : [])],
        })} />
        <button type="button" aria-label="Recargar" onClick={() => void load()} className={`gf-reload ${secondaryButton}`}><RefreshCw size={15} /></button>
      </div>

      <div className="gf-full-list max-h-[calc(100vh-230px)] overflow-auto rounded-lg border border-slate-200 bg-white">
        <table ref={tableRef} className="gf-cards gf-compact gf-accounts w-full text-left text-slate-700">
          <thead className="sticky top-0">
            <tr>
              <th>Código</th><th>Nombre de cuenta</th><th>Tipo</th><th>Naturaleza</th>
              <th className="text-center">Nivel</th><th className="text-center">Detalle</th><th className="text-center">Estado</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={7} className="py-10 text-center text-slate-500">{loading ? "Cargando..." : "Sin datos"}</td></tr>
            ) : rows.map((account) => (
              <tr
                key={account.id}
                tabIndex={0}
                onClick={() => setSelected(account.id)}
                onDoubleClick={() => setDraft(account)}
                onKeyDown={(event) => { if (event.key === "Enter") setDraft(account); }}
                className={`cursor-pointer ${selected === account.id ? "outline outline-2 -outline-offset-2 outline-emerald-700" : ""}`}
              >
                <td className="whitespace-pre">{"  ".repeat(Math.max(account.nivel - 1, 0)) + account.codigo}</td>
                <td className="whitespace-pre">{"  ".repeat(Math.max(account.nivel - 1, 0)) + account.nombre}</td>
                <td>{account.tipo}</td>
                <td>{account.naturaleza}</td>
                <td className="text-center">{account.nivel}</td>
                <td className="text-center">{account.esDetalle ? "Sí" : "No"}</td>
                <td className="text-center">{account.estado}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {draft && (
        <FinanceDialog
          title={draft.id ? "Editar Cuenta" : "Nueva Cuenta"}
          onClose={close}
          footer={<>
            <button type="button" onClick={close} className={secondaryButton}>Cancelar</button>
            <button type="button" disabled={saving} onClick={() => void save()} className={primaryButton}>Guardar</button>
          </>}
        >
          <div className="grid grid-cols-2 gap-3">
            <label className={labelClass}>Código *
              <input maxLength={20} value={draft.codigo} onChange={(event) => change({ codigo: event.target.value })} placeholder="Ej: 1.1.08" className={fieldClass} />
            </label>
            <label className={labelClass}>Nivel
              <select value={draft.nivel} onChange={(event) => change({ nivel: Number(event.target.value) })} className={fieldClass}>
                {levels.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className={`${labelClass} col-span-2`}>Nombre *
              <input maxLength={255} value={draft.nombre} onChange={(event) => change({ nombre: event.target.value })} placeholder="Nombre de la cuenta" className={fieldClass} />
            </label>
            <label className={labelClass}>Tipo *
              <select
                value={draft.tipo}
                onChange={(event) => change({
                  tipo: event.target.value,
                  naturaleza: ["ACTIVO", "GASTO", "COSTO"].includes(event.target.value) ? "DEUDORA" : "ACREEDORA",
                })}
                className={fieldClass}
              >
                {types.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className={labelClass}>Naturaleza *
              <select value={draft.naturaleza} onChange={(event) => change({ naturaleza: event.target.value })} className={fieldClass}>
                <option value="DEUDORA">Deudora</option>
                <option value="ACREEDORA">Acreedora</option>
              </select>
            </label>
            <label className={labelClass}>Cuenta Padre
              <select value={draft.idPadre ?? ""} onChange={(event) => change({ idPadre: event.target.value ? Number(event.target.value) : null })} className={fieldClass}>
                <option value="">-- Ninguna (Raíz) --</option>
                {accounts.filter((account) => account.id === draft.idPadre || (!account.esDetalle && account.id !== draft.id)).map((account) => (
                  <option key={account.id} value={account.id}>{account.codigo} - {account.nombre}</option>
                ))}
              </select>
            </label>
            <label className={labelClass}>¿Es cuenta de detalle?
              <select value={draft.esDetalle ? "1" : "0"} onChange={(event) => change({ esDetalle: event.target.value === "1" })} className={fieldClass}>
                <option value="0">No (Agrupadora)</option>
                <option value="1">Sí (Permite asientos)</option>
              </select>
            </label>
            <label className={`${labelClass} col-span-2`}>Estado
              <select value={draft.estado} onChange={(event) => change({ estado: event.target.value })} className={fieldClass}>
                <option value="ACTIVO">Activo</option>
                <option value="INACTIVO">Inactivo</option>
              </select>
            </label>
          </div>
        </FinanceDialog>
      )}

      {mappingOpen && (
        <div className="orbix-modal-overlay fixed inset-0 z-[70] grid place-items-center bg-slate-950/50 p-4">
          <div role="dialog" aria-modal="true" aria-label="Mapeo contable" className="orbix-modal gf-map relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white">
            <button type="button" aria-label="Cerrar" onClick={() => setMappingOpen(false)} className="absolute right-3 top-3 z-10 text-slate-500"><X size={18} /></button>
            <AccountMappingPanel canEdit={canMap} />
          </div>
        </div>
      )}
    </div>
  );
}
