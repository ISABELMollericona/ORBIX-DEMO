"use client";

import { useEffect, useState } from "react";
import { Save } from "lucide-react";

type Account = { id: number; codigo: string; nombre: string; tipo: string };
type Mapping = {
  key: string;
  label: string;
  type: string;
  accountId: number | null;
};

async function loadMappings() {
  const response = await fetch("/api/contabilidad/mapeos", { cache: "no-store" });
  const result = (await response.json()) as {
    error?: string;
    mappings?: Mapping[];
    accounts?: Account[];
  };
  if (!response.ok) throw new Error(result.error || "No se pudieron cargar los mapeos.");
  return { mappings: result.mappings ?? [], accounts: result.accounts ?? [] };
}

export function AccountMappingPanel({ canEdit }: { canEdit: boolean }) {
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const data = await loadMappings();
        if (active) {
          setMappings(data.mappings);
          setAccounts(data.accounts);
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los mapeos.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    return () => {
      active = false;
    };
  }, []);

  function updateMapping(key: string, value: string) {
    setMappings((current) =>
      current.map((mapping) => mapping.key === key
        ? { ...mapping, accountId: value ? Number(value) : null }
        : mapping),
    );
    setSuccess("");
  }

  async function save() {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/contabilidad/mapeos", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mappings: Object.fromEntries(mappings.map(({ key, accountId }) => [key, accountId])),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudieron guardar los mapeos.");
      setSuccess("Mapeos contables guardados.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudieron guardar los mapeos.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="font-semibold text-slate-900">Mapeo contable por operación</h2>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          Opcional. Los asientos automáticos usan las cuentas fijas de CHAVIX (1.1.01 Caja, 1.1.04, 1.1.05,
          2.1.01, 4.1.01, 6.1.01…). Elige aquí una cuenta solo si quieres reemplazar alguna; si falta la
          cuenta, la operación se guarda sin asiento.
        </p>
      </div>
      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{success}</p>}
      {loading ? (
        <p className="text-sm text-slate-500">Cargando mapeos…</p>
      ) : (
        <>
          {mappings.map((mapping) => {
            const eligibleAccounts = accounts.filter((account) =>
              account.tipo === mapping.type || (mapping.key === "costo_ventas" && account.tipo === "COSTO"));
            return (
              <label key={mapping.key} className="block text-xs font-medium text-slate-600">
                {mapping.label}
                <select
                  disabled={!canEdit}
                  value={mapping.accountId ?? ""}
                  onChange={(event) => updateMapping(mapping.key, event.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 disabled:bg-slate-50"
                >
                  <option value="">Sin asignar</option>
                  {eligibleAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.codigo} · {account.nombre}
                    </option>
                  ))}
                </select>
                {eligibleAccounts.length === 0 && (
                  <span className="mt-1 block text-[11px] text-amber-700">Crea una cuenta activa de tipo {mapping.type.toLowerCase()}.</span>
                )}
              </label>
            );
          })}
          {canEdit && (
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50"
            >
              <Save size={15} />{saving ? "Guardando…" : "Guardar mapeos"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
