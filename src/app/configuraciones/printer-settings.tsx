"use client";

import { FormEvent, useEffect, useState } from "react";
import { Check, LoaderCircle, Pencil, Plus, Printer, RotateCcw, Star, Trash2, Wifi } from "lucide-react";
import { ModalDialog } from "@/components/modal-dialog";

type PrinterType = "usb" | "network" | "serial";
type PrinterProfile = {
  id: string;
  name: string;
  type: PrinterType;
  path: string | null;
  host: string | null;
  port: number | null;
  widthMm: 58 | 80;
  horizontalOffsetMm: number;
  isDefault: boolean;
};
type Draft = {
  name: string;
  type: PrinterType;
  path: string;
  host: string;
  port: string;
  widthMm: "58" | "80";
  horizontalOffsetMm: string;
  isDefault: boolean;
};

const emptyDraft: Draft = { name: "", type: "usb", path: "", host: "", port: "9100", widthMm: "80", horizontalOffsetMm: "0", isDefault: false };
const typeLabels: Record<PrinterType, string> = { usb: "USB", network: "Red TCP/IP", serial: "Puerto serial" };

export function PrinterSettingsSection() {
  const [printers, setPrinters] = useState<PrinterProfile[]>([]);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [availablePrinters, setAvailablePrinters] = useState<string[]>([]);
  const [calibrationPrintRequested, setCalibrationPrintRequested] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (!calibrationPrintRequested) return;
    const timer = window.setTimeout(() => window.print(), 100);
    const resetAfterPrint = () => setCalibrationPrintRequested(false);
    window.addEventListener("afterprint", resetAfterPrint, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", resetAfterPrint);
    };
  }, [calibrationPrintRequested]);

  async function loadPrinters() {
    const response = await fetch("/api/configuraciones/impresoras", { cache: "no-store" });
    const result = await response.json() as { printers?: PrinterProfile[]; error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudieron cargar los perfiles de impresora.");
    setPrinters(result.printers ?? []);
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/configuraciones/impresoras", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { printers?: PrinterProfile[]; error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar los perfiles de impresora.");
        if (active) setPrinters(result.printers ?? []);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los perfiles de impresora.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function resetForm() {
    setDraft(emptyDraft);
    setEditingId(null);
    setFormOpen(false);
  }

  async function detectPrinters() {
    setDetecting(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/configuraciones/impresoras", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DETECT" }),
      });
      const result = await response.json() as { printers?: string[]; error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudieron detectar las impresoras.");
      setAvailablePrinters(result.printers ?? []);
      if (result.printers?.length) {
        setSuccess(`Se detectaron ${result.printers.length} impresora${result.printers.length === 1 ? "" : "s"} instalada${result.printers.length === 1 ? "" : "s"}.`);
        if (!draft.path || !result.printers.includes(draft.path)) updateDraft("path", result.printers[0]);
      } else {
        setSuccess("Windows no encontró impresoras instaladas.");
      }
    } catch (detectError) {
      setError(detectError instanceof Error ? detectError.message : "No se pudieron detectar las impresoras.");
    } finally {
      setDetecting(false);
    }
  }

  async function savePrinter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/configuraciones/impresoras", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SAVE",
          ...(editingId ? { id: editingId } : {}),
          name: draft.name,
          type: draft.type,
          ...(draft.type === "network" ? { host: draft.host, port: Number(draft.port) } : { path: draft.path }),
          widthMm: Number(draft.widthMm),
          horizontalOffsetMm: Number(draft.horizontalOffsetMm),
          isDefault: draft.isDefault,
        }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar la impresora.");
      await loadPrinters();
      setSuccess(editingId ? "Perfil de impresora actualizado." : "Perfil de impresora agregado.");
      resetForm();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar la impresora.");
    } finally {
      setSaving(false);
    }
  }

  function editPrinter(printer: PrinterProfile) {
    setEditingId(printer.id);
    setFormOpen(true);
    setFormOpen(true);
    setDraft({
      name: printer.name,
      type: printer.type,
      path: printer.path ?? "",
      host: printer.host ?? "",
      port: String(printer.port ?? 9100),
      widthMm: printer.widthMm === 80 ? "80" : "58",
      horizontalOffsetMm: String(printer.horizontalOffsetMm ?? 0),
      isDefault: printer.isDefault,
    });
    setError("");
    setSuccess("");
  }

  async function deletePrinter(printer: PrinterProfile) {
    if (!window.confirm(`¿Eliminar el perfil "${printer.name}"?`)) return;
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`/api/configuraciones/impresoras?id=${encodeURIComponent(printer.id)}`, { method: "DELETE" });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo eliminar la impresora.");
      await loadPrinters();
      if (editingId === printer.id) resetForm();
      setSuccess("Perfil de impresora eliminado.");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "No se pudo eliminar la impresora.");
    }
  }

  async function printTest(printer: PrinterProfile) {
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/configuraciones/impresoras", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "TEST", printerId: printer.id }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo enviar la prueba.");
      setSuccess("Prueba enviada al agente local.");
    } catch (testError) {
      setError(testError instanceof Error ? testError.message : "No se pudo imprimir la prueba.");
    }
  }

  function updateDraft<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--orbix-brand-soft)] text-[var(--orbix-brand)]"><Printer size={21} /></span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--orbix-brand)]">Configuración de impresión</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Impresoras y tickets</h1>
            <p className="mt-1 max-w-3xl text-sm text-slate-500">Conecta una impresora y define el ancho que se usará al imprimir cotizaciones en formato térmico.</p>
          </div>
        </div>
      </header>

      <p className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs leading-5 text-sky-900">
        La detección de impresoras USB/locales requiere que el agente de impresión de ORBIX esté activo en este equipo. Las impresoras de red se configuran con su dirección IP y puerto.
      </p>
      {error && !formOpen && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {success && !formOpen && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}

      {!formOpen && (
        <div className="flex justify-end">
          <button type="button" onClick={() => { resetForm(); setError(""); setSuccess(""); setFormOpen(true); }} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white hover:opacity-90">
            <Plus size={16} /> Agregar impresora
          </button>
        </div>
      )}

      {formOpen && (
        <ModalDialog
          title={editingId ? "Editar perfil de impresora" : "Configurar impresora"}
          description="Selecciona la conexión y completa los detalles del perfil."
          size="xl"
          scrollable
          busy={saving || detecting}
          onClose={resetForm}
        >
        <form onSubmit={savePrinter} className="grid gap-5">
          {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
          {success && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{success}</p>}
          <fieldset>
            <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">¿Cómo está conectada tu impresora?</legend>
            <div role="radiogroup" className="grid gap-2 sm:grid-cols-3">
              {([
                { type: "usb", title: "USB / LOCAL", detail: "Conectada directamente", icon: Printer },
                { type: "network", title: "RED / WIFI", detail: "Conectada por red", icon: Wifi },
                { type: "serial", title: "PUERTO SERIAL", detail: "Conexión COM", icon: Printer },
              ] as const).map(({ type, title, detail, icon: Icon }) => (
                <button key={type} type="button" role="radio" aria-checked={draft.type === type} onClick={() => updateDraft("type", type)} className={`flex min-h-20 items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${draft.type === type ? "border-[var(--orbix-brand)] bg-[var(--orbix-brand-soft)] text-[var(--orbix-brand)] ring-1 ring-[var(--orbix-brand)]" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                  <Icon size={20} className="shrink-0" />
                  <span><span className="block text-xs font-bold">{title}</span><span className="mt-1 block text-[11px] text-slate-500">{detail}</span></span>
                </button>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-medium text-slate-600">Nombre del perfil<input required minLength={2} maxLength={80} value={draft.name} onChange={(event) => updateDraft("name", event.target.value)} placeholder="Ej. Caja principal" className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
            {draft.type === "network" ? (
              <>
                <label className="text-xs font-medium text-slate-600">Dirección IP<input required type="text" inputMode="decimal" maxLength={45} value={draft.host} onChange={(event) => updateDraft("host", event.target.value)} placeholder="192.168.1.100" className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
                <label className="text-xs font-medium text-slate-600">Puerto<input required type="number" min={1} max={65535} value={draft.port} onChange={(event) => updateDraft("port", event.target.value)} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
              </>
            ) : (
              <div className="sm:col-span-1">
                <label className="text-xs font-medium text-slate-600">{draft.type === "usb" ? "Impresora instalada en Windows" : "Puerto COM / ruta"}</label>
                {draft.type === "usb" && availablePrinters.length > 0 ? (
                  <select required value={draft.path} onChange={(event) => updateDraft("path", event.target.value)} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">
                    <option value="">Selecciona una impresora</option>
                    {availablePrinters.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                ) : (
                  <input required maxLength={160} value={draft.path} onChange={(event) => updateDraft("path", event.target.value)} placeholder={draft.type === "usb" ? "Detecta o escribe el nombre de Windows" : "Ej. COM1"} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                )}
                {draft.type === "usb" && (
                  <button type="button" onClick={() => void detectPrinters()} disabled={detecting} className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    {detecting ? <LoaderCircle size={13} className="animate-spin" /> : <RotateCcw size={13} />}
                    {detecting ? "Detectando…" : "Detectar impresoras"}
                  </button>
                )}
              </div>
            )}
          </div>

          <fieldset>
            <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">Ancho del papel para tickets</legend>
            <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
              {(["58", "80"] as const).map((width) => (
                <button key={width} type="button" role="radio" aria-checked={draft.widthMm === width} onClick={() => updateDraft("widthMm", width)} className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${draft.widthMm === width ? "border-[var(--orbix-brand)] bg-[var(--orbix-brand-soft)] ring-1 ring-[var(--orbix-brand)]" : "border-slate-200 hover:bg-slate-50"}`}>
                  <span className={`flex h-9 items-center justify-center rounded border border-dashed text-[10px] font-bold ${width === "58" ? "w-7" : "w-10"} ${draft.widthMm === width ? "border-[var(--orbix-brand)] text-[var(--orbix-brand)]" : "border-slate-400 text-slate-500"}`}>TKT</span>
                  <span><span className="block text-sm font-semibold text-slate-800">{width} mm</span><span className="block text-[11px] text-slate-500">{width === "58" ? "Rollo compacto" : "Rollo estándar"}</span></span>
                  {draft.widthMm === width && <Check size={16} className="ml-auto text-[var(--orbix-brand)]" />}
                </button>
              ))}
            </div>
          </fieldset>

          <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Calibración horizontal</h3>
                <p className="mt-1 text-xs text-slate-500">Ajusta el desplazamiento del ticket entre −4 mm y +4 mm.</p>
              </div>
              <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700">{Number(draft.horizontalOffsetMm).toFixed(1)} mm</span>
            </div>
            <input
              aria-label="Calibración horizontal de impresión"
              type="range"
              min={-4}
              max={4}
              step={0.5}
              value={draft.horizontalOffsetMm}
              onChange={(event) => updateDraft("horizontalOffsetMm", event.target.value)}
              className="mt-4 w-full accent-[var(--orbix-brand)]"
            />
            <div className="flex justify-between text-[10px] text-slate-500"><span>−4 mm</span><span>0 · centrado</span><span>+4 mm</span></div>
            <div className="mt-4 overflow-hidden rounded-lg border border-slate-200 bg-white p-3">
              <div
                className="printer-calibration-preview mx-auto max-w-full border-x border-dashed border-slate-300 px-3 py-3 font-mono text-[10px] text-slate-700"
                style={{
                  width: `${draft.widthMm}mm`,
                  transform: `translateX(${draft.horizontalOffsetMm}mm)`,
                }}
              >
                <p className="border-b border-dashed border-slate-300 pb-2 text-center font-bold">ORBIX · PRUEBA DE ALINEACIÓN</p>
                <div className="mt-2 flex justify-between"><span>IZQUIERDA</span><span>CENTRO</span><span>DERECHA</span></div>
                <div className="mt-2 border-t border-dashed border-slate-300 pt-2">0123456789 · TICKET {draft.widthMm} mm</div>
                <div className="mt-1 flex justify-between border-t border-dashed border-slate-300 pt-2"><span>Producto</span><span>Bs 12.50</span></div>
                <div className="mt-2 border-t border-dashed border-slate-300 pt-2 text-right font-bold">TOTAL Bs 12.50</div>
              </div>
            </div>
            <div className="mt-3 flex justify-end">
              <button type="button" onClick={() => setCalibrationPrintRequested(true)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                Imprimir prueba de alineación
              </button>
            </div>
          </section>

          <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={draft.isDefault} onChange={(event) => updateDraft("isDefault", event.target.checked)} className="size-4 accent-[var(--orbix-brand)]" /> Usar como impresora predeterminada</label>
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
            <button type="button" disabled={saving} onClick={resetForm} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancelar</button>
            <button type="submit" disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"><Check size={15} />{saving ? "Guardando…" : editingId ? "Guardar cambios" : "Guardar impresora"}</button>
          </div>
        </form>
        </ModalDialog>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4"><Printer size={17} className="text-[var(--orbix-brand)]" /><h2 className="text-sm font-semibold text-slate-800">Perfiles guardados</h2><span className="ml-auto text-xs text-slate-500">{printers.length} / 50</span></div>
        {loading ? <p className="px-5 py-10 text-center text-sm text-slate-500">Cargando perfiles…</p> : printers.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">No hay perfiles guardados. Agrega una impresora para configurar el formato del ticket.</p> : (
          <div className="divide-y divide-slate-100">
            {printers.map((printer) => <article key={printer.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--orbix-brand-soft)] text-[var(--orbix-brand)]"><Printer size={18} /></div>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-800">{printer.name}{printer.isDefault && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700"><Star size={10} /> Predeterminada</span>}</p>
                <p className="mt-1 text-xs text-slate-500">{typeLabels[printer.type]} · {printer.type === "network" ? `${printer.host}:${printer.port}` : printer.path} · Papel {printer.widthMm} mm</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => printTest(printer)} className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Imprimir prueba</button>
                <button type="button" onClick={() => editPrinter(printer)} aria-label={`Editar ${printer.name}`} className="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Pencil size={14} /></button>
                <button type="button" onClick={() => void deletePrinter(printer)} aria-label={`Eliminar ${printer.name}`} className="grid size-9 place-items-center rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50"><Trash2 size={14} /></button>
              </div>
            </article>)}
          </div>
        )}
      </section>

      {calibrationPrintRequested && (
        <div
          className="printer-calibration-sheet"
          style={{
            width: `${draft.widthMm}mm`,
            transform: `translateX(${draft.horizontalOffsetMm}mm)`,
          }}
        >
          <h1>ORBIX · PRUEBA DE ALINEACIÓN</h1>
          <div className="printer-calibration-ruler"><span>IZQUIERDA</span><span>CENTRO</span><span>DERECHA</span></div>
          <p>0123456789 · TICKET {draft.widthMm} mm</p>
          <div className="printer-calibration-ruler"><span>Producto</span><span>Bs 12.50</span></div>
          <strong>TOTAL Bs 12.50</strong>
        </div>
      )}
      <style>{`
        .printer-calibration-sheet { display: none; }
        @media print {
          @page { size: ${draft.widthMm}mm auto; margin: 0; }
          body * { visibility: hidden !important; }
          .printer-calibration-sheet, .printer-calibration-sheet * { visibility: visible !important; }
          .printer-calibration-sheet {
            display: block !important;
            position: absolute;
            top: 0;
            left: 0;
            box-sizing: border-box;
            padding: 3mm;
            color: #111827;
            background: #fff;
            font: 8px monospace;
          }
          .printer-calibration-sheet h1 { margin: 0 0 8mm; text-align: center; font-size: 10px; }
          .printer-calibration-ruler { display: flex; justify-content: space-between; border-top: 1px dashed #64748b; padding-top: 2mm; }
          .printer-calibration-sheet p { margin: 5mm 0; border-top: 1px dashed #64748b; padding-top: 2mm; }
          .printer-calibration-sheet strong { display: block; margin-top: 8mm; border-top: 1px dashed #64748b; padding-top: 2mm; text-align: right; }
        }
      `}</style>
    </div>
  );
}
