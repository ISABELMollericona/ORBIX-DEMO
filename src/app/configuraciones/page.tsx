"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import {
  Building2,
  ChevronDown,
  CircleDollarSign,
  FileText,
  ListFilter,
  Mail,
  MapPin,
  Package,
  Phone,
  Printer,
  Settings2,
  Star,
  Send,
  ShoppingCart,
  Briefcase,
  Store,
  Upload,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { BranchPriceSettings } from "./branch-price-settings";
import { BranchSettingsSection } from "./branch-settings";
import { PrinterSettingsSection } from "./printer-settings";
import { SiatSettingsSection } from "./siat-settings";
import { SiatServicesSettings } from "./siat-services-settings";
import { ColumnResizeSetting } from "./column-resize-setting";

const companyHighlights: Array<{ key: string; label: string; icon: LucideIcon }> = [
  { key: "razon_social", label: "Razón social", icon: Building2 },
  { key: "nombre_comercial", label: "Nombre comercial", icon: Store },
  { key: "nit", label: "NIT", icon: ListFilter },
  { key: "municipio", label: "Municipio", icon: MapPin },
  { key: "telefono", label: "Teléfono", icon: Phone },
  { key: "direccion", label: "Dirección", icon: MapPin },
];

const imageFields = [
  ["empresa_logo_path", "Logo de la empresa", "Imagen que aparece en facturas y documentos"],
  ["invoice_logo_path", "Logo en ticket impreso", "Logo para la impresora térmica"],
  ["invoice_letter_background_path", "Imagen de fondo para hoja carta", "Se imprime como marca de agua; si se deja vacío, usa el logo de la empresa"],
] as const;

const invoiceToggles = [
  ["invoice_product_names_bold", "Nombres de productos en negrita", "Aplica al imprimir en hoja, PDF y ticket"],
  ["factura_descuento_por_producto", "Descuento por producto", "Permite descuento individual por ítem"],
  ["factura_mostrar_precio_compra", "Mostrar precio de compra", "Visible durante la facturación"],
  ["factura_buscar_cliente_nombre", "Buscar cliente por nombre", "Al escribir en Nombre Fiscal y presionar Enter dos veces, muestra lista de clientes coincidentes"],
  ["ventas_catalogo_tabla_resize", "Catálogo: resize de columnas", "Desactivar para mostrar tabla del catálogo como HTML simple (como tabla de detalle). Sigue funcionando el selector de columnas."],
] as const;

type ImageSettingKey = (typeof imageFields)[number][0];
type ConfigData = {
  values?: Record<string, string>;
  images?: Partial<Record<ImageSettingKey, boolean>>;
  error?: string;
};

async function readJsonResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text) {
    throw new Error(`El servidor respondió sin contenido (${response.status}).`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`El servidor respondió con un formato inválido (${response.status}).`);
  }
}

function AccordionCard({
  id,
  title,
  subtitle,
  icon: Icon,
  iconColor,
  iconBackground,
  children,
  defaultOpen = true,
}: {
  id?: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  iconColor: string;
  iconBackground: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section id={id} className="orbix-config-card">
      <button
        type="button"
        className="orbix-config-card-header"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="orbix-config-card-icon" style={{ backgroundColor: iconBackground, color: iconColor }}>
          <Icon size={17} />
        </span>
        <span className="min-w-0 flex-1 text-left">
          <span className="orbix-config-card-title">{title}</span>
          <span className="orbix-config-card-subtitle">{subtitle}</span>
        </span>
        <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="orbix-config-card-body">{children}</div>}
    </section>
  );
}

function ConfigFieldRow({ label, hint, required, children }: { label: string; hint?: string; required?: boolean; children: ReactNode }) {
  return (
    <div className="orbix-config-field">
      <div className="orbix-config-field-label">
        {label}
        {required && <span className="text-rose-600"> *</span>}
        {hint && <small>{hint}</small>}
      </div>
      <div className="orbix-config-field-control">{children}</div>
    </div>
  );
}

function ConfigToggle({
  checked,
  label,
  hint,
  onChange,
}: {
  checked: boolean;
  label: string;
  hint?: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <ConfigFieldRow label={label} hint={hint}>
      <label className="orbix-config-toggle">
        <input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(event) => onChange(event.target.checked)} />
        <span className="orbix-config-toggle-track" />
        <span className="orbix-config-toggle-label">{checked ? "Sí" : "No"}</span>
      </label>
    </ConfigFieldRow>
  );
}

function EmailTestSettings({ address, onChange }: { address: string; onChange: (address: string) => void }) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function sendTestEmail() {
    setSending(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/configuraciones/test-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address.trim() }),
      });
      const result = await readJsonResponse<{ error?: string; message?: string }>(response);
      if (!response.ok) throw new Error(result.error || "No se pudo enviar el correo de prueba.");
      setSuccess(result.message || "Correo de prueba enviado correctamente.");
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "No se pudo enviar el correo de prueba.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {error && <p role="alert" className="mb-3 text-sm text-rose-700">{error}</p>}
      {success && <p role="status" className="mb-3 text-sm text-emerald-700">{success}</p>}
      <ConfigFieldRow label="Correo de pruebas" hint="A dónde llegan todos los correos mientras está habilitado">
        <input
          type="email"
          value={address}
          onChange={(event) => onChange(event.target.value)}
          placeholder="pruebas@ejemplo.com"
          className="orbix-config-input"
        />
      </ConfigFieldRow>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={sending || !address.trim()}
          onClick={() => void sendTestEmail()}
          className="orbix-config-secondary-button disabled:opacity-60"
        >
          <Send size={14} /> {sending ? "Enviando…" : "Enviar correo de prueba ahora"}
        </button>
        <p className="text-xs text-slate-500">
          El asunto de cada correo redirigido incluye entre corchetes el destinatario original. Desactiva el modo al terminar las pruebas.
        </p>
      </div>
    </>
  );
}

function ImageSettingField({
  settingKey,
  label,
  hint,
  imageUrl,
  onUpload,
  onRemove,
}: {
  settingKey: ImageSettingKey;
  label: string;
  hint: string;
  imageUrl?: string;
  onUpload: (key: ImageSettingKey, file: File) => void;
  onRemove: (key: ImageSettingKey) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  return (
    <ConfigFieldRow label={label} hint={hint}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid h-[88px] w-[132px] place-items-center overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-white text-xs text-slate-500">
          {imageUrl ? (
            <Image src={imageUrl} alt={`Vista previa de ${label}`} width={128} height={84} unoptimized className="max-h-[84px] w-auto max-w-full object-contain" />
          ) : "Sin imagen"}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onUpload(settingKey, file);
            event.currentTarget.value = "";
          }}
        />
        <button type="button" className="orbix-config-save-button" onClick={() => fileInput.current?.click()}>
          <Upload size={14} /> {imageUrl ? "Cambiar imagen" : "Elegir imagen"}
        </button>
        {imageUrl && (
          <button type="button" className="orbix-config-secondary-button" onClick={() => onRemove(settingKey)}>Quitar</button>
        )}
      </div>
    </ConfigFieldRow>
  );
}

export default function ConfigurationsPage() {
  const [values, setValues] = useState<Record<string, string>>({});
  const [images, setImages] = useState<Partial<Record<ImageSettingKey, string>>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function loadConfiguration() {
    const response = await fetch("/api/configuraciones", { cache: "no-store" });
    const result = await readJsonResponse<ConfigData>(response);
    if (!response.ok) throw new Error(result.error || "No se pudieron cargar las configuraciones.");
    setValues(result.values ?? {});
    setImages(Object.fromEntries(
      imageFields
        .filter(([key]) => result.images?.[key])
        .map(([key]) => [key, `/api/configuraciones/imagenes?key=${encodeURIComponent(key)}`]),
    ));
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/configuraciones", { cache: "no-store" })
      .then(async (response) => {
        const result = await readJsonResponse<ConfigData>(response);
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar las configuraciones.");
        if (!active) return;
        setValues(result.values ?? {});
        setImages(Object.fromEntries(
          imageFields
            .filter(([key]) => result.images?.[key])
            .map(([key]) => [key, `/api/configuraciones/imagenes?key=${encodeURIComponent(key)}`]),
        ));
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : "No se pudieron cargar las configuraciones.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function updateValue(key: string, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    setSuccess("");
  }

  async function uploadImage(key: ImageSettingKey, file: File) {
    setError("");
    setSuccess("");
    const formData = new FormData();
    formData.set("key", key);
    formData.set("image", file);
    try {
      const response = await fetch("/api/configuraciones/imagenes", { method: "POST", body: formData });
      const result = await readJsonResponse<{ error?: string; url?: string }>(response);
      if (!response.ok) throw new Error(result.error || "No se pudo subir la imagen.");
      if (!result.url) throw new Error("La respuesta no incluyó la ruta de la imagen.");
      setImages((current) => ({ ...current, [key]: result.url }));
      updateValue(key, result.url);
      setSuccess("Imagen cargada. Pulsa «Guardar todo» para guardar las demás opciones.");
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "No se pudo subir la imagen.");
    }
  }

  async function removeImage(key: ImageSettingKey) {
    setError("");
    setSuccess("");
    const formData = new FormData();
    formData.set("key", key);
    formData.set("remove", "1");
    try {
      const response = await fetch("/api/configuraciones/imagenes", { method: "POST", body: formData });
      const result = await readJsonResponse<{ error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "No se pudo quitar la imagen.");
      setImages((current) => ({ ...current, [key]: undefined }));
      updateValue(key, "");
      setSuccess("Imagen quitada.");
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "No se pudo quitar la imagen.");
    }
  }

  async function initializeDefaults() {
    if (!window.confirm("¿Crear valores por defecto para las configuraciones que faltan?")) return;
    setInitializing(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/configuraciones", { method: "POST" });
      const result = await readJsonResponse<{ error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "No se pudieron inicializar las configuraciones.");
      await loadConfiguration();
      setSuccess("Se inicializaron los valores que faltaban.");
    } catch (initError) {
      setError(initError instanceof Error ? initError.message : "No se pudieron inicializar las configuraciones.");
    } finally {
      setInitializing(false);
    }
  }

  async function saveAll() {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/configuraciones", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const result = await readJsonResponse<{ error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "No se pudieron guardar las configuraciones.");
      setSuccess("Configuraciones guardadas.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudieron guardar las configuraciones.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="orbix-config-page">
      <header className="orbix-config-toolbar">
        <div>
          <h1><Settings2 size={20} /> Configuraciones</h1>
          <p>Ajusta los parámetros del sistema</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={() => void initializeDefaults()} disabled={initializing || loading} className="orbix-config-secondary-button">
            <Settings2 size={14} /> {initializing ? "Inicializando…" : "Inicializar"}
          </button>
          <button type="button" onClick={() => void saveAll()} disabled={saving || loading} className="orbix-config-save-button">
            <FileText size={14} /> {saving ? "Guardando…" : success === "Configuraciones guardadas." ? "¡Guardado!" : "Guardar todo"}
          </button>
        </div>
      </header>

      <div className="orbix-config-scroll">
        {error && <p role="alert" className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
        {success && <p role="status" className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{success}</p>}
        {loading ? (
          <p className="py-12 text-center text-sm text-slate-500">Cargando configuraciones…</p>
        ) : (
          <>
            <section className="orbix-company-highlight">
              <h2><Star size={15} fill="currentColor" /> Datos clave de la empresa — se imprimen en cada factura</h2>
              <div className="orbix-company-highlight-grid">
                {companyHighlights.map(({ key, label, icon: Icon }) => (
                  <label key={key}>
                    <span><Icon size={13} /> {label}</span>
                    <input value={values[key] ?? ""} onChange={(event) => updateValue(key, event.target.value)} />
                  </label>
                ))}
              </div>
            </section>

            <AccordionCard title="Mi Empresa" subtitle="Correo y logos (el nombre, NIT y dirección están arriba)" icon={Building2} iconColor="var(--orbix-brand)" iconBackground="var(--orbix-brand-soft)">
              {[
                ["correo_facturacion", "Correo electrónico", ""],
              ].map(([key, label, hint]) => (
                <ConfigFieldRow key={key} label={label} hint={hint}>
                  <input
                    type={key === "correo_facturacion" ? "email" : "text"}
                    value={values[key] ?? ""}
                    onChange={(event) => updateValue(key, event.target.value)}
                    className="orbix-config-input"
                  />
                </ConfigFieldRow>
              ))}
              {imageFields.slice(0, 2).map(([key, label, hint]) => (
                <ImageSettingField
                  key={key}
                  settingKey={key}
                  label={label}
                  hint={hint}
                  imageUrl={images[key]}
                  onUpload={(imageKey, file) => void uploadImage(imageKey, file)}
                  onRemove={(imageKey) => void removeImage(imageKey)}
                />
              ))}
            </AccordionCard>

            <AccordionCard title="Facturación" subtitle="Opciones del comprobante de pago" icon={FileText} iconColor="var(--orbix-brand)" iconBackground="var(--orbix-brand-soft)">
              <ConfigToggle checked={values.invoice_include_logo === "1"} label="Mostrar logo en factura" onChange={(checked) => updateValue("invoice_include_logo", checked ? "1" : "0")} />
              <ImageSettingField
                settingKey="invoice_letter_background_path"
                label="Imagen de fondo para hoja carta"
                hint="Se imprime como marca de agua; si se deja vacío, usa el logo de la empresa"
                imageUrl={images.invoice_letter_background_path}
                onUpload={(key, file) => void uploadImage(key, file)}
                onRemove={(key) => void removeImage(key)}
              />
              <ConfigFieldRow required label="Decimales en montos">
                <input type="number" min={0} max={4} step={1} value={values.invoice_decimal_places ?? "2"} onChange={(event) => updateValue("invoice_decimal_places", event.target.value)} className="orbix-config-input orbix-config-number-input" />
              </ConfigFieldRow>
              <ConfigFieldRow required label="Tipo de cambio Bs/USD" hint="Oficial del BCB. Convierte los pagos en dólares y se declara al SIN">
                <input type="number" min={0.01} max={10000} step={0.01} value={values.siat_tipo_cambio ?? "1"} onChange={(event) => updateValue("siat_tipo_cambio", event.target.value)} className="orbix-config-input orbix-config-number-input" />
              </ConfigFieldRow>
              {invoiceToggles.map(([key, label, hint]) => (
                <ConfigToggle key={key} checked={values[key] === "1"} label={label} hint={hint} onChange={(checked) => updateValue(key, checked ? "1" : "0")} />
              ))}
            </AccordionCard>

            <AccordionCard title="Ventas" subtitle="Qué se puede vender" icon={ShoppingCart} iconColor="var(--orbix-brand)" iconBackground="var(--orbix-brand-soft)">
              <ConfigToggle checked={values.vender_vencidos === "1"} label="Vender productos vencidos" hint="Apagado: no se puede cobrar un lote vencido. Encendido: se puede, y el carrito avisa que está vencido" onChange={(checked) => updateValue("vender_vencidos", checked ? "1" : "0")} />
            </AccordionCard>

            <AccordionCard title="Actividad económica" subtitle="La que Impuestos le asignó a su negocio" icon={Briefcase} iconColor="var(--orbix-brand)" iconBackground="var(--orbix-brand-soft)">
              <ConfigFieldRow label="Código de actividad económica" hint="Aparece en los productos que no tienen uno propio">
                <input inputMode="numeric" maxLength={20} aria-label="Código de actividad económica" value={values.actividad_economica ?? ""} onChange={(event) => updateValue("actividad_economica", event.target.value)} className="orbix-config-input" />
              </ConfigFieldRow>
            </AccordionCard>

            <AccordionCard title="Moneda e Impuestos" subtitle="Símbolo de moneda, IVA e IT" icon={CircleDollarSign} iconColor="var(--orbix-brand)" iconBackground="var(--orbix-brand-soft)">
              <ConfigFieldRow label="Símbolo de moneda" hint="Ej: Bs">
                <input value={values.moneda_simbolo ?? "Bs"} onChange={(event) => updateValue("moneda_simbolo", event.target.value)} className="orbix-config-input" />
              </ConfigFieldRow>
              <ConfigFieldRow label="Nombre de moneda" hint="Ej: Bolivianos">
                <input value={values.moneda_nombre ?? "Bolivianos"} onChange={(event) => updateValue("moneda_nombre", event.target.value)} className="orbix-config-input" />
              </ConfigFieldRow>
              <ConfigFieldRow required label="Código ISO">
                <select value={values.moneda_codigo ?? "BOB"} onChange={(event) => updateValue("moneda_codigo", event.target.value)} className="orbix-config-input bg-white">
                  <option value="BOB">BOB</option>
                  <option value="USD">USD</option>
                </select>
              </ConfigFieldRow>
              <ConfigFieldRow required label="IVA (%)" hint="Impuesto al Valor Agregado">
                <input type="number" min={0} max={100} step={0.01} value={values.iva_porcentaje ?? "13"} onChange={(event) => updateValue("iva_porcentaje", event.target.value)} className="orbix-config-input orbix-config-number-input" />
              </ConfigFieldRow>
              <ConfigFieldRow required label="IT (%)" hint="Impuesto a las Transacciones">
                <input type="number" min={0} max={100} step={0.01} value={values.it_porcentaje ?? "3"} onChange={(event) => updateValue("it_porcentaje", event.target.value)} className="orbix-config-input orbix-config-number-input" />
              </ConfigFieldRow>
              <ConfigFieldRow required label="Utilidad en informes (%)" hint="Porcentaje del importe que los informes de ventas muestran como utilidad">
                <input type="number" min={0} max={100} step={0.01} value={values.reportes_utilidad_porcentaje ?? "15"} onChange={(event) => updateValue("reportes_utilidad_porcentaje", event.target.value)} className="orbix-config-input orbix-config-number-input" />
              </ConfigFieldRow>
              <ConfigToggle checked={values.mostrar_impuestos_ticket === "1"} label="Mostrar impuestos en ticket" onChange={(checked) => updateValue("mostrar_impuestos_ticket", checked ? "1" : "0")} />
            </AccordionCard>

            <AccordionCard title="Inventario" subtitle="Alertas de stock" icon={Package} iconColor="var(--orbix-brand)" iconBackground="var(--orbix-brand-soft)">
              <ConfigFieldRow required label="Stock mínimo para alerta" hint="Cantidad por debajo de la cual se genera alerta">
                <input type="number" min={0} max={100000} step={1} value={values.stock_minimo_alerta ?? "5"} onChange={(event) => updateValue("stock_minimo_alerta", event.target.value)} className="orbix-config-input orbix-config-number-input" />
              </ConfigFieldRow>
            </AccordionCard>

            <AccordionCard title="Interfaz / Tablas" subtitle="Preferencias visuales del sistema" icon={ListFilter} iconColor="var(--orbix-brand)" iconBackground="var(--orbix-brand-soft)">
              <ColumnResizeSetting checked={values.ui_guardar_resize_columnas === "1"} onChange={(checked) => updateValue("ui_guardar_resize_columnas", checked ? "1" : "0")} />
            </AccordionCard>

            <AccordionCard id="impresoras" title="Impresora" subtitle="Configura tu impresora de tickets" icon={Printer} iconColor="var(--orbix-brand)" iconBackground="var(--orbix-brand-soft)">
              <PrinterSettingsSection />
            </AccordionCard>

            <AccordionCard id="precios-sucursal" title="Sucursales" subtitle="Precios de venta diferentes por sucursal" icon={Store} iconColor="var(--orbix-brand)" iconBackground="var(--orbix-brand-soft)">
              <BranchPriceSettings />
            </AccordionCard>

            <AccordionCard id="sucursales" title="Sucursales y almacenes" subtitle="Ubicaciones, códigos SIN y usuarios asignados" icon={Building2} iconColor="var(--orbix-brand)" iconBackground="var(--orbix-brand-soft)" defaultOpen={false}>
              <BranchSettingsSection />
            </AccordionCard>

            <AccordionCard id="siat" title="Configuración avanzada SIAT" subtitle="Datos fiscales, códigos oficiales y credenciales" icon={Settings2} iconColor="var(--orbix-brand)" iconBackground="var(--orbix-brand-soft)" defaultOpen={false}>
              <SiatSettingsSection />
              <SiatServicesSettings />
            </AccordionCard>

            <AccordionCard title="Modo Pruebas de Correo" subtitle="Redirige todos los correos del sistema a una sola casilla de pruebas" icon={Mail} iconColor="var(--orbix-brand)" iconBackground="var(--orbix-brand-soft)">
              <ConfigToggle
                checked={values.correo_pruebas_habilitado === "1"}
                label="Pruebas habilitadas"
                hint="Los correos del sistema se redirigen a la casilla de pruebas"
                onChange={(checked) => updateValue("correo_pruebas_habilitado", checked ? "1" : "0")}
              />
              <EmailTestSettings
                address={values.correo_pruebas_destino ?? ""}
                onChange={(address) => updateValue("correo_pruebas_destino", address)}
              />
              <p className="mt-3 text-xs text-slate-500">
                El correo de confirmación para anular compras también respeta el modo de pruebas.
              </p>
            </AccordionCard>
          </>
        )}
      </div>
    </div>
  );
}
