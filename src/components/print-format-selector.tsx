"use client";

import { FileText, Receipt, X } from "lucide-react";
import type { PaperFormat } from "@/lib/desktop";

// Equivalente al modal «Seleccionar Formato de Impresión» de CHAVIX.
const formats = [
  ["letter", "Hoja Carta", "Formato estándar 8.5\" × 11\"", "Ideal para archivo y referencia", FileText, "text-blue-600 hover:border-blue-600 hover:bg-blue-50"],
  ["thermal", "Ticket", "Papel térmico de 80 mm", "Para impresoras de tickets", Receipt, "text-green-600 hover:border-green-600 hover:bg-green-50"],
] as const;

export function PrintFormatSelector({ onSelect, onClose }: { onSelect: (format: PaperFormat) => void; onClose: () => void }) {
  return (
    <div className="orbix-modal-overlay fixed inset-0 z-[70] grid place-items-center bg-slate-950/50 p-3" onClick={onClose} onKeyDown={(event) => { if (event.key === "Escape") onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Seleccionar Formato de Impresión" className="orbix-modal orbix-modal-scroll w-full max-w-md rounded-lg bg-white p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-slate-800">Seleccionar Formato de Impresión</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded p-1 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <p className="my-4 text-sm text-slate-500">Elige el formato en el que deseas imprimir el documento:</p>
        {formats.map(([format, title, detail, hint, Icon, color], index) => (
          <button key={format} type="button" autoFocus={index === 0} onClick={() => onSelect(format)} className={`mb-3 flex w-full items-center gap-4 rounded-md border-2 border-slate-200 bg-slate-50 p-4 text-left transition ${color}`}>
            <Icon size={36} className="flex-none" />
            <span>
              <strong className="block text-sm text-slate-800">{title}</strong>
              <span className="block text-xs text-slate-500">{detail}</span>
              <span className="block text-xs text-slate-500">{hint}</span>
            </span>
          </button>
        ))}
        <div className="flex justify-end border-t border-slate-100 pt-3">
          <button type="button" onClick={onClose} className="h-9 rounded-md bg-slate-500 px-5 text-sm font-semibold text-white">Cancelar</button>
        </div>
      </div>
    </div>
  );
}
