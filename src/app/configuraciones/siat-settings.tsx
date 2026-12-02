"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ModalDialog } from "@/components/modal-dialog";

type Config = {
  nit: string; razonSocial: string; nombreEmpresa: string; municipio: string; direccion: string;
  telefono: string; actividadEconomica: string; codigoAmbiente: number; codigoModalidad: number;
  codigoSucursal: string; codigoPuntoVenta: string; activo: boolean; cuis: string; cufd: string;
  codigoControl: string; codigoSistema: string;
};
type CredentialStatus = {
  hasCuis: boolean;
  hasCufd: boolean;
  hasCodigoControl: boolean;
  hasCodigoSistema: boolean;
  credentialsEncrypted: boolean;
};
const emptyCredentialStatus: CredentialStatus = {
  hasCuis: false,
  hasCufd: false,
  hasCodigoControl: false,
  hasCodigoSistema: false,
  credentialsEncrypted: true,
};

export function SiatSettingsSection() {
  const [config, setConfig] = useState<Config>({
    nit: "", razonSocial: "", nombreEmpresa: "", municipio: "", direccion: "", telefono: "",
    actividadEconomica: "", codigoAmbiente: 2, codigoModalidad: 2, codigoSucursal: "0",
    codigoPuntoVenta: "0", activo: true, cuis: "", cufd: "", codigoControl: "", codigoSistema: "",
  });
  const [credentialStatus, setCredentialStatus] = useState(emptyCredentialStatus);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmClearCredentials, setConfirmClearCredentials] = useState(false);

  useEffect(() => {
    void fetch("/api/siat", { cache: "no-store" })
      .then(async (response) => {
      const result = await response.json() as {
        config?: Partial<Config> & CredentialStatus;
        error?: string;
      };
        if (!response.ok) throw new Error(result.error || "No se pudo cargar SIAT.");
      if (result.config) {
        setConfig((current) => ({ ...current, ...result.config, cuis: "", cufd: "", codigoControl: "", codigoSistema: "" }));
        setCredentialStatus({
          hasCuis: result.config.hasCuis,
          hasCufd: result.config.hasCufd,
          hasCodigoControl: result.config.hasCodigoControl,
          hasCodigoSistema: result.config.hasCodigoSistema,
          credentialsEncrypted: result.config.credentialsEncrypted,
        });
      }
      })
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : "Error SIAT."))
      .finally(() => setLoading(false));
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(""); setSuccess("");
    try {
      const response = await fetch("/api/siat", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(config) });
      const result = await response.json() as { error?: string; config?: CredentialStatus };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar SIAT.");
      if (result.config) setCredentialStatus(result.config);
      setConfig((current) => ({ ...current, cuis: "", cufd: "", codigoControl: "", codigoSistema: "" }));
      setSuccess("Configuración SIAT guardada. La emisión fiscal real sigue requiriendo validación contra servicios SIN.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar SIAT.");
    } finally { setSaving(false); }
  }

  async function clearCredentials() {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/siat", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...config, clearSecrets: credentialFields.map(([key]) => key) }),
      });
      const result = await response.json() as { error?: string; config?: CredentialStatus };
      if (!response.ok) throw new Error(result.error || "No se pudieron eliminar las credenciales.");
      if (result.config) setCredentialStatus(result.config);
      setConfig((current) => ({ ...current, cuis: "", cufd: "", codigoControl: "", codigoSistema: "" }));
      setSuccess("Credenciales SIAT eliminadas.");
    } catch (clearError) {
      setError(clearError instanceof Error ? clearError.message : "No se pudieron eliminar las credenciales.");
    } finally {
      setSaving(false);
    }
  }

  const set = (key: keyof Config, value: string | number) => setConfig((current) => ({ ...current, [key]: value }));
  const credentialFields: Array<[keyof Config, keyof CredentialStatus, string]> = [
    ["codigoSistema", "hasCodigoSistema", "Código de sistema"],
    ["codigoControl", "hasCodigoControl", "Código de control"],
    ["cuis", "hasCuis", "CUIS"],
    ["cufd", "hasCufd", "CUFD"],
  ];
  const fields: Array<[keyof Config, string]> = [
    ["nit", "NIT"], ["razonSocial", "Razón social"], ["nombreEmpresa", "Nombre comercial"], ["municipio", "Municipio"],
    ["direccion", "Dirección"], ["telefono", "Teléfono"], ["actividadEconomica", "Actividad económica"],
  ];

  return (
    <div className="space-y-7">
      <header><p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Impuestos</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Facturación SIAT</h1></header>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}
      {loading ? <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Cargando SIAT…</div> : (
        <form onSubmit={save} className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-2">
          {fields.map(([key, label]) => (
            <label key={key} className="text-xs font-medium text-slate-600">{label}<input value={String(config[key])} onChange={(event) => set(key, event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
          ))}
          <label className="text-xs font-medium text-slate-600">Código ambiente<input type="number" min={1} max={2} value={config.codigoAmbiente} onChange={(event) => set("codigoAmbiente", Number(event.target.value))} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
          <label className="text-xs font-medium text-slate-600">Código modalidad<input type="number" min={1} max={2} value={config.codigoModalidad} onChange={(event) => set("codigoModalidad", Number(event.target.value))} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
          <label className="text-xs font-medium text-slate-600">Código sucursal<input value={config.codigoSucursal} onChange={(event) => set("codigoSucursal", event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
          <label className="text-xs font-medium text-slate-600">Código punto de venta<input value={config.codigoPuntoVenta} onChange={(event) => set("codigoPuntoVenta", event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
          <div className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h2 className="text-sm font-semibold text-slate-900">Credenciales SIAT</h2>
            <p className="mt-1 text-xs leading-5 text-slate-600">
              Se cifran en la base de datos con AES-256-GCM y nunca se vuelven a mostrar.
              Deja el campo vacío para conservar el valor guardado. Usa únicamente credenciales oficiales de pruebas hasta validar la integración.
            </p>
            {!credentialStatus.credentialsEncrypted && (
              <p role="alert" className="mt-2 text-xs font-medium text-amber-800">
                Hay credenciales antiguas sin cifrar. Guárdalas nuevamente para protegerlas.
              </p>
            )}
          </div>
          {credentialFields.map(([key, statusKey, label]) => (
            <label key={key} className="text-xs font-medium text-slate-600">
              {label}
              <input
                type="password"
                autoComplete="new-password"
                value={String(config[key])}
                placeholder={credentialStatus[statusKey] ? "Guardado · ingresa un valor nuevo para reemplazar" : "Pendiente de configuración"}
                onChange={(event) => set(key, event.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
              />
              <span className="mt-1 block text-[11px] text-slate-500">
                {credentialStatus[statusKey] ? "Credencial guardada" : "Aún no configurada"}
              </span>
            </label>
          ))}
          <div className="flex flex-wrap gap-3 md:col-span-2">
            <button disabled={saving} className="h-10 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-60">{saving ? "Guardando…" : "Guardar configuración SIAT"}</button>
            {(credentialStatus.hasCuis || credentialStatus.hasCufd || credentialStatus.hasCodigoControl || credentialStatus.hasCodigoSistema) && (
              <button type="button" disabled={saving} onClick={() => setConfirmClearCredentials(true)} className="h-10 rounded-xl border border-rose-200 px-4 text-sm font-semibold text-rose-700 disabled:opacity-60">
                Eliminar credenciales guardadas
              </button>
            )}
          </div>
        </form>
      )}
      {confirmClearCredentials && (
        <ModalDialog
          title="Eliminar credenciales SIAT"
          description="¿Eliminar las credenciales SIAT guardadas?"
          confirmLabel="Eliminar credenciales"
          destructive
          onClose={() => setConfirmClearCredentials(false)}
          onConfirm={() => {
            setConfirmClearCredentials(false);
            void clearCredentials();
          }}
        />
      )}
    </div>
  );
}
