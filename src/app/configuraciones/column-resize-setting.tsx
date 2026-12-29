"use client";

import { useState } from "react";
import { Database } from "lucide-react";
import { columnResizeKeys, saveColumnWidths } from "@/lib/column-resize";

// «Guardar tamaño de columnas» + «Migrar desde este dispositivo», como en CHAVIX.
export function ColumnResizeSetting({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ text: "", ok: false });

  async function migrate() {
    setBusy(true);
    setStatus({ text: "Migrando...", ok: false });
    let migrated = 0;
    let empty = 0;
    for (const key of columnResizeKeys) {
      let widths: Record<string, number> = {};
      try {
        const parsed = JSON.parse(localStorage.getItem(key) ?? "null") as Record<string, unknown> | null;
        // Facturación guarda { order, widths, hidden }; Productos guarda solo los anchos.
        const source = (parsed?.widths ?? parsed ?? {}) as Record<string, unknown>;
        widths = Object.fromEntries(Object.entries(source).filter((entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] > 0));
      } catch {
        widths = {};
      }
      if (Object.keys(widths).length === 0) empty++;
      else if (await saveColumnWidths(key, widths)) migrated++;
    }
    setBusy(false);
    setStatus(migrated > 0
      ? { text: `${migrated} tabla(s) migrada(s) al servidor`, ok: true }
      : { text: empty === columnResizeKeys.length ? "Sin datos guardados en este dispositivo" : "Sin datos para migrar", ok: false });
  }

  return (
    <div className="orbix-config-field">
      <div className="orbix-config-field-label">
        Guardar tamaño de columnas
        <small>Recuerda el ancho de cada columna en Productos y Facturación</small>
      </div>
      <div className="orbix-config-field-control">
        <div className="flex flex-wrap items-center gap-3">
          <label className="orbix-config-toggle">
            <input type="checkbox" role="switch" aria-label="Guardar tamaño de columnas" checked={checked} onChange={(event) => onChange(event.target.checked)} />
            <span className="orbix-config-toggle-track" />
            <span className="orbix-config-toggle-label">{checked ? "Sí" : "No"}</span>
          </label>
          <button
            type="button"
            className="orbix-config-secondary-button"
            disabled={busy}
            title="Copia los anchos guardados en este navegador hacia el servidor"
            onClick={() => void migrate()}
          >
            <Database size={14} /> Migrar desde este dispositivo
          </button>
          <span role="status" className={`text-xs ${status.ok ? "text-green-700" : "text-slate-500"}`}>{status.text}</span>
        </div>
      </div>
    </div>
  );
}
