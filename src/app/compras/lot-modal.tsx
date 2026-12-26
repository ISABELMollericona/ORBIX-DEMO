"use client";

import { useState } from "react";
import { Check, Plus, Tags, X } from "lucide-react";
import type { Line, Lot } from "./purchase-types";

type ExistingLot = { number: string; expiryDate: string; quantity: number };

export function LotModal({
  line,
  onChange,
  onClose,
}: {
  line: Line;
  onChange: (lots: Lot[]) => void;
  onClose: () => void;
}) {
  const [existing, setExisting] = useState<ExistingLot[]>([]);
  const [openRow, setOpenRow] = useState<number | null>(null);

  async function search(index: number, text: string) {
    const params = new URLSearchParams({ lotsFor: String(line.productId), q: text.trim() });
    const response = await fetch(`/api/compras?${params}`, { cache: "no-store" });
    if (!response.ok) return;
    const result = (await response.json()) as { lots: ExistingLot[] };
    setExisting(result.lots);
    setOpenRow(index);
  }

  const update = (index: number, patch: Partial<Lot>) =>
    onChange(line.lots.map((lot, position) => (position === index ? { ...lot, ...patch } : lot)));

  return (
    <div className="orbix-modal-overlay fixed inset-0 z-[60] grid place-items-center bg-black/50 p-4">
      <section role="dialog" aria-modal="true" aria-label="Gestionar Lotes y Vencimientos" className="orbix-modal gc-lot flex max-h-[85vh] w-full max-w-[700px] flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <header className="flex items-center justify-between bg-[var(--orbix-brand)] px-5 py-3 text-white">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold"><Tags size={17} /> Gestionar Lotes y Vencimientos</h2>
            <p className="text-sm opacity-90">{line.name}</p>
          </div>
          <button type="button" aria-label="Cerrar" onClick={onClose}><X size={22} /></button>
        </header>
        <div className="min-h-[300px] flex-1 overflow-y-auto px-5 py-4">
          <p className="mb-4 rounded border-l-4 border-blue-600 bg-blue-50 px-3.5 py-3 text-sm text-blue-900">
            <strong>Instrucciones:</strong> Cada lote es un grupo de unidades del mismo número de lote y vencimiento. Especifica la cantidad de unidades que recibiste de cada lote. La cantidad total se calcula automáticamente.
          </p>
          <table className="gc-lot-table w-full text-sm">
            <thead className="border-b-2 border-slate-300 bg-slate-100">
              <tr><th className="p-2 text-left">N° de Lote <span className="text-red-600">*</span></th><th className="p-2 text-left">Fecha Vencimiento <span className="text-red-600">*</span></th><th className="p-2">Cant. Unidades <span className="text-red-600">*</span></th><th className="p-2">Quitar</th></tr>
            </thead>
            <tbody>
              {line.lots.map((lot, index) => (
                <tr key={index} className="align-top">
                  <td className="relative p-2">
                    <input
                      aria-label={`Número de lote ${index + 1}`}
                      value={lot.number}
                      maxLength={100}
                      autoComplete="off"
                      placeholder="Ej: LOTE123"
                      onFocus={() => void search(index, lot.number)}
                      onBlur={() => window.setTimeout(() => setOpenRow(null), 150)}
                      onChange={(event) => { update(index, { number: event.target.value }); void search(index, event.target.value); }}
                      className="h-8 w-full rounded border border-slate-400 px-2 font-mono"
                    />
                    {openRow === index && existing.length > 0 && (
                      <div className="absolute inset-x-2 top-full z-10 max-h-44 overflow-y-auto rounded border border-slate-300 bg-white shadow-lg">
                        {existing.map((item) => (
                          <button
                            key={item.number}
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => { update(index, { number: item.number, expiryDate: item.expiryDate || lot.expiryDate }); setOpenRow(null); }}
                            className="flex w-full justify-between gap-2 border-b border-slate-100 px-2.5 py-1.5 text-left font-mono text-xs hover:bg-blue-50"
                          >
                            <span><strong>{item.number}</strong> <span className="text-slate-500">Vence: {item.expiryDate || "—"}</span></span>
                            <span className="font-semibold text-green-700">{item.quantity} uds</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="p-2">
                    <input aria-label={`Vencimiento del lote ${index + 1}`} type="date" value={lot.expiryDate} onChange={(event) => update(index, { expiryDate: event.target.value })} className="h-8 w-full rounded border border-slate-400 px-2" />
                  </td>
                  <td className="p-2 text-center">
                    <input aria-label={`Unidades del lote ${index + 1}`} type="number" min="1" value={lot.quantity} onChange={(event) => update(index, { quantity: Math.max(1, Math.trunc(Number(event.target.value)) || 1) })} className="h-8 w-24 rounded border border-slate-400 px-2 text-center font-semibold" />
                  </td>
                  <td className="p-2 text-center">
                    <button type="button" onClick={() => onChange(line.lots.filter((_, position) => position !== index))} className="inline-flex h-8 items-center gap-1 rounded bg-red-600 px-2.5 text-xs font-semibold text-white"><X size={13} /> Quitar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 flex items-center gap-3">
            <button type="button" onClick={() => onChange([...line.lots, { number: "", expiryDate: "", quantity: 1 }])} className="inline-flex h-9 items-center gap-1 rounded bg-green-600 px-4 text-sm font-bold text-white"><Plus size={15} /> Agregar Lote</button>
            <span className="rounded border border-yellow-300 bg-yellow-50 px-3 py-1.5 text-sm font-bold">Total unidades: {line.lots.reduce((sum, lot) => sum + lot.quantity, 0)}</span>
          </div>
        </div>
        <footer className="flex justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button type="button" onClick={onClose} className="h-9 rounded bg-slate-500 px-5 text-sm font-semibold text-white">Cancelar</button>
          <button type="button" onClick={onClose} className="inline-flex h-9 items-center gap-1 rounded bg-[var(--orbix-brand)] px-6 text-sm font-bold text-white"><Check size={15} /> Confirmar</button>
        </footer>
      </section>
    </div>
  );
}
