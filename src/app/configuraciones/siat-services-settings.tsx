"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Save } from "lucide-react";

type Environment = 1 | 2;
type Service = {
  id: string;
  name: string;
  description: string;
  type: "wsdl" | "qr";
  required: boolean;
};
type EnvironmentConfiguration = {
  urls: Record<string, string>;
  urlSources: Record<string, string>;
  tokenConfigured: boolean;
  tokenEncrypted: boolean;
  fiscalCredentialsConfigured: boolean;
};
type Configuration = {
  activeEnvironment: Environment | null;
  productionHosts: string[];
  environments: Record<Environment, EnvironmentConfiguration>;
  services: Service[];
  diagnostic: {
    environment: Environment | null;
    localConfigurationComplete: boolean;
    integrationAvailable: boolean;
    missing: string[];
    message: string;
  };
  message?: string;
};

const emptyEnvironment: EnvironmentConfiguration = {
  urls: {},
  urlSources: {},
  tokenConfigured: false,
  tokenEncrypted: true,
  fiscalCredentialsConfigured: false,
};

export function SiatServicesSettings() {
  const [configuration, setConfiguration] = useState<Configuration | null>(null);
  const [editingEnvironment, setEditingEnvironment] = useState<Environment>(2);
  const [urlDrafts, setUrlDrafts] = useState<Record<Environment, Record<string, string>>>({ 1: {}, 2: {} });
  const [tokenDrafts, setTokenDrafts] = useState<Record<Environment, string>>({ 1: "", 2: "" });
  const [productionHosts, setProductionHosts] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/siat/configuracion", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as Configuration & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo cargar la configuración avanzada SIAT.");
        if (!active) return;
        setConfiguration(result);
        setEditingEnvironment(result.activeEnvironment ?? 2);
        setUrlDrafts({
          1: { ...result.environments[1].urls },
          2: { ...result.environments[2].urls },
        });
        setProductionHosts(result.productionHosts.join("\n"));
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo cargar la configuración avanzada SIAT.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function save() {
    if (!configuration) return;
    setSaving(true);
    setError("");
    setSuccess("");

    const savedEnvironment = configuration.environments[editingEnvironment];
    const changedUrls = Object.fromEntries(
      configuration.services
        .filter((service) => urlDrafts[editingEnvironment][service.id] !== savedEnvironment.urls[service.id])
        .map((service) => [service.id, urlDrafts[editingEnvironment][service.id] ?? ""]),
    );
    const hostsDraft = productionHosts.split(/[\r\n,;]+/).map((host) => host.trim()).filter(Boolean).join("\n");
    const hostsSaved = configuration.productionHosts.join("\n");

    try {
      const response = await fetch("/api/siat/configuracion", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          editingEnvironment,
          urls: changedUrls,
          token: tokenDrafts[editingEnvironment],
          ...(editingEnvironment === 1 && hostsDraft !== hostsSaved ? { productionHosts: hostsDraft } : {}),
        }),
      });
      const result = await response.json() as Configuration & { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar la configuración avanzada SIAT.");
      setConfiguration(result);
      setUrlDrafts({
        1: { ...result.environments[1].urls },
        2: { ...result.environments[2].urls },
      });
      setTokenDrafts((current) => ({ ...current, [editingEnvironment]: "" }));
      setProductionHosts(result.productionHosts.join("\n"));
      setSuccess(result.message || "Configuración guardada localmente.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar la configuración avanzada SIAT.");
    } finally {
      setSaving(false);
    }
  }

  const environmentData = configuration?.environments[editingEnvironment] ?? emptyEnvironment;
  const diagnostic = configuration?.diagnostic;

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <header>
        <h2 className="text-sm font-semibold text-slate-900">Servicios SIAT (WSDL y QR)</h2>
        <p className="mt-1 text-xs leading-5 text-slate-600">
          Configura las direcciones y el token por ambiente. Guardar o ejecutar el diagnóstico local no contacta al SIN.
        </p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{success}</p>}

      {loading ? (
        <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">Cargando servicios SIAT…</p>
      ) : configuration && (
        <>
          <div className={`flex items-start gap-2 rounded-xl border px-3 py-3 text-xs leading-5 ${configuration.activeEnvironment === 1 ? "border-rose-200 bg-rose-50 text-rose-900" : "border-sky-200 bg-sky-50 text-sky-900"}`}>
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>
              Ambiente activo: <strong>{configuration.activeEnvironment === 1 ? "Producción" : configuration.activeEnvironment === 2 ? "Pruebas / Piloto" : "No definido"}</strong>.
              {" "}Se lee de la configuración fiscal existente. Esta pantalla no cambia el ambiente ni habilita emisión, anulación o envío SIAT en ORBIX.
            </span>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-700">Direcciones del ambiente</p>
            <div className="mt-2 flex gap-2">
              {([2, 1] as const).map((environment) => (
                <button
                  key={environment}
                  type="button"
                  onClick={() => setEditingEnvironment(environment)}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold ${editingEnvironment === environment ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 bg-white text-slate-700"}`}
                >
                  {environment === 2 ? "Pruebas / Piloto" : "Producción"}
                </button>
              ))}
            </div>
          </div>

          {editingEnvironment === 1 && (
            <label className="block text-xs font-medium text-slate-700">
              Hosts de Producción autorizados
              <textarea
                value={productionHosts}
                onChange={(event) => setProductionHosts(event.target.value)}
                rows={3}
                placeholder="Un dominio .gob.bo por línea, sin https://"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
              />
              <span className="mt-1 block font-normal text-slate-500">Solo se aceptan hosts .gob.bo que registres aquí. Los hosts de Piloto no se aceptan para Producción.</span>
            </label>
          )}

          <div className="space-y-3">
            {configuration.services.map((service) => (
              <label key={service.id} className="block text-xs font-medium text-slate-700">
                {service.name}{service.required ? " · obligatoria" : " · opcional"}
                <span className="mt-0.5 block font-normal text-slate-500">{service.description}</span>
                <input
                  value={urlDrafts[editingEnvironment][service.id] ?? ""}
                  onChange={(event) => setUrlDrafts((current) => ({
                    ...current,
                    [editingEnvironment]: { ...current[editingEnvironment], [service.id]: event.target.value },
                  }))}
                  maxLength={500}
                  spellCheck={false}
                  placeholder={service.type === "qr" ? "https://…/consulta/QR" : "https://…?wsdl"}
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 font-mono text-xs"
                />
                <span className="mt-1 block font-normal text-slate-500">
                  {environmentData.urlSources[service.id] ?? "sin configurar"}
                </span>
              </label>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h3 className="text-xs font-semibold text-slate-800">
              Token (API key) · {editingEnvironment === 2 ? "Pruebas / Piloto" : "Producción"}
            </h3>
            <input
              type="password"
              autoComplete="new-password"
              value={tokenDrafts[editingEnvironment]}
              onChange={(event) => setTokenDrafts((current) => ({ ...current, [editingEnvironment]: event.target.value }))}
              maxLength={4096}
              placeholder={environmentData.tokenConfigured ? "Guardado · ingresa un valor nuevo para reemplazar" : "Pega el token de este ambiente"}
              className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              {environmentData.tokenConfigured
                ? `Token guardado${environmentData.tokenEncrypted ? " y cifrado" : " sin cifrar; ingresa uno nuevo para reemplazarlo"}.`
                : "Aún no configurado. El campo vacío conserva el valor guardado."}
              {" "}El token nunca se devuelve desde la API.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-start gap-2">
              {diagnostic?.localConfigurationComplete
                ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-700" />
                : <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-700" />}
              <div>
                <h3 className="text-xs font-semibold text-slate-800">Diagnóstico local · sin conexión</h3>
                <p className="mt-1 text-xs leading-5 text-slate-600">{diagnostic?.message ?? "No se pudo evaluar la configuración."}</p>
                {diagnostic?.missing.length ? <p className="mt-1 text-xs text-amber-800">Pendiente: {diagnostic.missing.join(", ")}.</p> : null}
                {diagnostic?.localConfigurationComplete && <p className="mt-1 text-xs text-emerald-800">Los campos obligatorios están configurados localmente; esto no comprueba conectividad ni habilita emisión.</p>}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            <Save size={15} /> {saving ? "Guardando…" : "Guardar configuración SIAT"}
          </button>
        </>
      )}
    </section>
  );
}
