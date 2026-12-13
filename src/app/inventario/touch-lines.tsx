"use client";

import { Minus, Plus } from "lucide-react";

// Piezas solo para la vista móvil (grupo e). El escritorio no las renderiza.

export type GeTab = "lineas" | "buscar" | "historial";

export function GeTabs({ value, onChange, count, historyLabel = "Historial" }: {
  value: GeTab;
  onChange: (tab: GeTab) => void;
  count: number;
  historyLabel?: string;
}) {
  const tabs: [GeTab, string][] = [["lineas", `Líneas (${count})`], ["buscar", "Buscar producto"], ["historial", historyLabel]];
  return (
    <div className="ge-tabs" role="tablist" aria-label="Secciones">
      {tabs.map(([key, label]) => (
        <button key={key} type="button" role="tab" aria-selected={value === key} onClick={() => onChange(key)}>{label}</button>
      ))}
    </div>
  );
}

/** Cantidad con botones − / +. */
export function GeQty({ value, onChange, label, readOnly = false }: {
  value: number;
  onChange: (next: number) => void;
  label: string;
  readOnly?: boolean;
}) {
  const current = Number.isFinite(value) ? value : 0;
  return (
    <span className="ge-qty">
      <button type="button" aria-label={`Disminuir ${label}`} disabled={readOnly || current <= 1} onClick={() => onChange(Math.max(1, current - 1))}><Minus size={16} /></button>
      <input type="number" inputMode="numeric" min={1} step={1} value={current || ""} readOnly={readOnly} aria-label={label} onChange={(event) => onChange(Math.trunc(Number(event.target.value)))} />
      <button type="button" aria-label={`Aumentar ${label}`} disabled={readOnly} onClick={() => onChange(current + 1)}><Plus size={16} /></button>
    </span>
  );
}
