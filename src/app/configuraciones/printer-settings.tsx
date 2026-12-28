"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Check, LoaderCircle, Printer, RotateCcw, Wifi } from "lucide-react";
import { desktopApi, savedPrinter, savedTicketPrinter, savePrinterChoice, saveTicketPrinter } from "@/lib/desktop";
import { useTouchLayout } from "@/lib/use-touch-layout";

// Como en CHAVIX: una sola impresora de tickets, sin puertos ni datos técnicos.
// Cada computadora guarda la suya (en el equipo, no en el servidor).
type Connection = "usb" | "network";
type NetworkPrinter = { name: string; host: string; port: number };
type Draft = {
  type: Connection;
  path: string;
  host: string;
  port: number;
  widthMm: 58 | 80;
  offset: number;
  cutPaper: boolean;
  openCashDrawer: boolean;
};

const emptyDraft: Draft = { type: "usb", path: "", host: "", port: 9100, widthMm: 80, offset: 0, cutPaper: true, openCashDrawer: false };

async function listInstalledPrinters(): Promise<string[]> {
  const api = desktopApi();
  if (api) return (await api.listPrinters()).map((printer) => printer.name);
  const response = await fetch("/api/configuraciones/impresoras", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "DETECT" }),
  });
  const result = await response.json() as { printers?: string[] };
  if (!response.ok) throw new Error("sin agente");
  return result.printers ?? [];
}

export function PrinterSettingsSection() {
  const touchLayout = useTouchLayout();
  const desktop = useSyncExternalStore(() => () => {}, () => desktopApi() !== null, () => false);
  const locked = touchLayout !== "desktop" && !desktop;
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [loading, setLoading] = useState(true);
  // null = buscando.
  const [installed, setInstalled] = useState<string[] | null>(null);
  const [network, setNetwork] = useState<NetworkPrinter[] | null>(null);
  const [round, setRound] = useState(0);
  const [printSheet, setPrintSheet] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      const saved = savedTicketPrinter();
      if (saved) {
        setDraft({
          type: saved.type,
          path: saved.path ?? savedPrinter("thermal"),
          host: saved.host,
          port: saved.port,
          widthMm: saved.widthMm,
          offset: saved.offsetMm,
          cutPaper: saved.cutPaper,
          openCashDrawer: saved.openCashDrawer,
        });
      } else {
        setDraft((current) => ({ ...current, path: savedPrinter("thermal") }));
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  // La búsqueda empieza sola al entrar o al cambiar el tipo de conexión.
  useEffect(() => {
    if (locked) return;
    let active = true;
    if (draft.type === "usb") {
      void listInstalledPrinters().catch(() => []).then((found) => { if (active) setInstalled(found); });
    } else {
      void Promise.resolve(desktopApi()?.discoverNetworkPrinters() ?? []).catch(() => []).then((found) => { if (active) setNetwork(found); });
    }
    return () => { active = false; };
  }, [draft.type, round, locked]);

  useEffect(() => {
    if (!printSheet) return;
    const timer = window.setTimeout(() => window.print(), 100);
    const done = () => setPrintSheet(false);
    window.addEventListener("afterprint", done, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", done);
    };
  }, [printSheet]);

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setSuccess("");
  }

  function searchAgain() {
    if (draft.type === "usb") setInstalled(null);
    else setNetwork(null);
    setRound((current) => current + 1);
  }

  /** Guarda en este equipo. Devuelve false si falta algo. */
  function save() {
    setError("");
    setSuccess("");
    if (draft.type === "usb" && !draft.path) {
      setError("Elige tu impresora de la lista.");
      return false;
    }
    if (draft.type === "network" && !draft.host.trim()) {
      setError("Elige tu impresora de la lista.");
      return false;
    }
    try {
      savePrinterChoice("thermal", draft.type === "usb" ? draft.path : "");
      saveTicketPrinter({ type: draft.type, path: draft.path, host: draft.host.trim(), port: draft.port, widthMm: draft.widthMm, offsetMm: draft.offset, cutPaper: draft.cutPaper, openCashDrawer: draft.openCashDrawer });
    } catch {
      setError("No se pudo guardar la impresora en este equipo.");
      return false;
    }
    setSuccess("Impresora guardada en este equipo.");
    return true;
  }

  async function printTest() {
    if (!save()) return;
    const api = desktopApi();
    if (!api) {
      setPrintSheet(true);
      return;
    }
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:3mm;width:${draft.widthMm}mm;font:12px monospace;text-align:center;transform:translateX(${draft.offset}mm)">ORBIX<br>PRUEBA DE IMPRESIÓN<br>--------------------------<br>${new Date().toLocaleString("es-BO")}<br>&nbsp;</body></html>`;
    const result = draft.type === "network"
      ? await api.printHtmlNetwork(html, { host: draft.host.trim(), port: draft.port, widthMm: draft.widthMm, cutPaper: draft.cutPaper, openCashDrawer: draft.openCashDrawer })
      : await api.printSilent(html, { formato: "thermal", deviceName: draft.path });
    if (result.ok) setSuccess("Prueba enviada a la impresora.");
    else {
      setSuccess("");
      setError(result.error || "No se pudo imprimir la prueba.");
    }
  }

  const choice = "flex min-h-24 flex-col items-center justify-center gap-1 rounded-xl border px-3 py-3 text-center transition-colors";
  const chosen = "border-[var(--orbix-brand)] bg-[var(--orbix-brand-soft)] text-[var(--orbix-brand)] ring-1 ring-[var(--orbix-brand)]";
  const notChosen = "border-slate-200 text-slate-600 hover:bg-slate-50";
  const searching = draft.type === "usb" ? installed === null : network === null;
  const options = installed && draft.path && !installed.includes(draft.path) ? [draft.path, ...installed] : installed ?? [];

  return (
    <div className={`mx-auto max-w-3xl space-y-4${locked ? " gg-printer-locked" : ""}`}>
      {locked && <p role="note" className="gg-printer-note">La configuración de impresoras requiere la aplicación de escritorio.</p>}
      <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <header className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--orbix-brand-soft)] text-[var(--orbix-brand)]"><Printer size={21} /></span>
          <div>
            <h2 className="text-lg font-semibold text-slate-950">Impresora</h2>
            <p className="text-sm text-slate-500">Impresora de tickets de este equipo. Cada computadora elige la suya.</p>
          </div>
        </header>

        {loading ? <p className="py-6 text-center text-sm text-slate-500">Cargando…</p> : (
          <fieldset disabled={locked} className="space-y-5">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">¿Cómo está conectada tu impresora?</p>
              <div role="radiogroup" aria-label="Tipo de conexión" className="grid grid-cols-2 gap-2">
                {([
                  ["usb", "USB / Local", "Conectada a esta computadora", Printer],
                  ["network", "Red / WiFi", "Por cable de red o WiFi", Wifi],
                ] as const).map(([type, title, detail, Icon]) => (
                  <button key={type} type="button" role="radio" aria-checked={draft.type === type} onClick={() => { update("type", type); setError(""); }} className={`${choice} ${draft.type === type ? chosen : notChosen}`}>
                    <Icon size={24} />
                    <span className="text-sm font-bold">{title}</span>
                    <span className="text-[11px] text-slate-500">{detail}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  {searching && !locked && <LoaderCircle size={14} className="animate-spin" />}
                  {draft.type === "usb" ? "Impresora instalada" : "Impresoras encontradas en tu red"}
                </p>
                <button type="button" onClick={searchAgain} disabled={searching} className="gg-printer-op inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  <RotateCcw size={13} /> Buscar de nuevo
                </button>
              </div>
              {draft.type === "usb" ? (
                <>
                  <select aria-label="Impresora instalada" value={draft.path} onChange={(event) => update("path", event.target.value)} className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">
                    <option value="">{searching && !locked ? "Buscando impresoras…" : "Selecciona tu impresora"}</option>
                    {options.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                  {installed?.length === 0 && !locked && (
                    <p className="text-xs text-slate-500">{desktop ? "No encontramos impresoras. Enciéndela, conéctala e instálala en Windows." : "Para buscar impresoras abre ORBIX desde la aplicación de escritorio."}</p>
                  )}
                </>
              ) : (
                <>
                  {network?.map((found) => (
                    <button key={found.host} type="button" aria-pressed={draft.host === found.host} onClick={() => setDraft((current) => ({ ...current, host: found.host, port: found.port }))} className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm ${draft.host === found.host ? chosen : notChosen}`}>
                      <span className="font-semibold">{found.name}</span>
                      {draft.host === found.host && <Check size={16} />}
                    </button>
                  ))}
                  {network?.length === 0 && !locked && (
                    <p className="text-xs text-slate-500">{desktop ? "No encontramos impresoras. Revisa que esté encendida y en la misma red." : "Para buscar impresoras abre ORBIX desde la aplicación de escritorio."}</p>
                  )}
                  {draft.host && !network?.some((found) => found.host === draft.host) && <p className="text-xs font-semibold text-slate-600">Ya tienes una impresora de red guardada.</p>}
                  <details className="text-xs text-slate-500">
                    <summary className="cursor-pointer py-1">¿No aparece? Ayuda para el técnico</summary>
                    <label className="mt-2 block">Dirección de la impresora
                      <input type="text" inputMode="decimal" maxLength={45} value={draft.host} onChange={(event) => update("host", event.target.value)} className="mt-1 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                    </label>
                  </details>
                </>
              )}
            </div>

            <div className="border-t border-slate-100 pt-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">Ancho del ticket</p>
              <div role="radiogroup" aria-label="Ancho del ticket" className="gg-actions flex gap-2">
                {([58, 80] as const).map((width) => (
                  <button key={width} type="button" role="radio" aria-checked={draft.widthMm === width} onClick={() => update("widthMm", width)} className={`h-10 rounded-lg border px-5 text-sm font-semibold ${draft.widthMm === width ? chosen : notChosen}`}>{width} mm</button>
                ))}
              </div>
            </div>

            <label className="block text-sm text-slate-700">
              <span className="flex justify-between gap-2">
                <span className="font-semibold">Si el ticket sale corrido, muévelo</span>
                <span className="text-xs text-slate-500">{draft.offset === 0 ? "Centrado" : `${Math.abs(draft.offset).toFixed(1)} mm a la ${draft.offset < 0 ? "izquierda" : "derecha"}`}</span>
              </span>
              <input type="range" min={-4} max={4} step={0.5} value={draft.offset} onChange={(event) => update("offset", Number(event.target.value))} className="mt-2 w-full accent-[var(--orbix-brand)]" />
            </label>

            <div className="rounded-xl border border-slate-200 px-4">
              {([
                ["cutPaper", "Cortar papel al imprimir", ""],
                ["openCashDrawer", "Abrir cajón de efectivo", "Al imprimir ticket"],
              ] as const).map(([key, label, hint]) => (
                <div key={key} className="orbix-config-field">
                  <div className="orbix-config-field-label">{label}{hint && <small>{hint}</small>}</div>
                  <div className="orbix-config-field-control">
                    <label className="orbix-config-toggle">
                      <input type="checkbox" aria-label={label} checked={draft[key]} onChange={(event) => update(key, event.target.checked)} />
                      <span className="orbix-config-toggle-track" />
                      <span className="orbix-config-toggle-label">{draft[key] ? "Sí" : "No"}</span>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </fieldset>
        )}

        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
        {success && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{success}</p>}

        <div className="gg-printer-op flex flex-wrap justify-end gap-2">
          <button type="button" disabled={loading} onClick={() => void printTest()} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Imprimir prueba</button>
          <button type="button" disabled={loading} onClick={save} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--orbix-brand)] px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"><Check size={15} />Guardar</button>
        </div>
      </section>

      {printSheet && (
        <div className="printer-test-sheet">
          <strong>ORBIX · PRUEBA DE IMPRESIÓN</strong>
          <p>TICKET {draft.widthMm} mm</p>
          <p>TOTAL Bs 12.50</p>
        </div>
      )}
      <style>{`
        .printer-test-sheet { display: none; }
        @media print {
          body * { visibility: hidden !important; }
          .printer-test-sheet, .printer-test-sheet * { visibility: visible !important; }
          .printer-test-sheet { display: block !important; position: absolute; top: 0; left: 0; width: ${draft.widthMm}mm; transform: translateX(${draft.offset}mm); padding: 3mm; background: #fff; color: #000; font: 10px monospace; text-align: center; }
        }
      `}</style>
    </div>
  );
}
