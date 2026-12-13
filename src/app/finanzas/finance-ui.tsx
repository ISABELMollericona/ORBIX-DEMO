"use client";

// Piezas comunes de las pantallas de Finanzas, con la disposición de CHAVIX.
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useTouchLayout } from "@/lib/use-touch-layout";

export const fieldClass =
  "mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-800 outline-none focus:border-emerald-600";
export const areaClass = `${fieldClass} h-auto py-2`;
export const labelClass = "block text-xs font-semibold text-slate-600";
export const primaryButton =
  "inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50";
export const secondaryButton =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50";
export const cellClass = "border-b border-slate-100 px-3 py-2.5";

export const decimal = (value: number) =>
  value.toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const shortDate = (value: string) =>
  new Date(value.length === 10 ? `${value}T12:00:00Z` : value).toLocaleDateString("es-BO", {
    timeZone: "America/La_Paz", day: "2-digit", month: "2-digit", year: "numeric",
  });
export const todayInBolivia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());

export async function api<T>(url: string, body?: object): Promise<T> {
  const response = await fetch(url, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : { cache: "no-store" });
  const result = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(result.error || "No se pudo completar la operación.");
  return result as T;
}

export const errorText = (error: unknown) => (error instanceof Error ? error.message : "No se pudo completar la operación.");

// Solo en móvil: copia el texto de cada encabezado al atributo data-label de las celdas para que el CSS (gf-cards) dibuje tarjetas.
export function useCardLabels() {
  const layout = useTouchLayout();
  const ref = useRef<HTMLTableElement>(null);
  useEffect(() => {
    const table = ref.current;
    if (!table || layout !== "mobile") return;
    const labels = Array.from(table.querySelectorAll("thead th")).map((th) => th.textContent?.trim() ?? "");
    table.querySelectorAll("tbody tr").forEach((row) => {
      const cells = Array.from(row.children);
      if (cells.length !== labels.length) return;
      cells.forEach((cell, index) => {
        if (!cell.hasAttribute("data-label")) cell.setAttribute("data-label", labels[index]);
      });
    });
  });
  return ref;
}

export function FinanceHeader({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) {
  return (
    <header className="gf-header flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-950">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
      </div>
      {children}
    </header>
  );
}

export function TableCard({ title, extra, headers, rightFrom, empty, children }: {
  title: string;
  extra?: ReactNode;
  headers: string[];
  rightFrom?: string[];
  empty: string | null;
  children: ReactNode;
}) {
  const tableRef = useCardLabels();
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white">
        <span>{title}</span>
        {extra}
      </div>
      <div className="overflow-x-auto">
        <table ref={tableRef} className="gf-cards w-full text-left text-sm text-slate-700">
          <thead>
            <tr className="text-xs uppercase">
              {headers.map((header) => (
                <th key={header} className={`${cellClass} ${rightFrom?.includes(header) ? "text-right" : ""}`}>{header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {empty ? <tr><td colSpan={headers.length} className="px-3 py-12 text-center text-slate-500">{empty}</td></tr> : children}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function FinanceDialog({ title, onClose, footer, children }: {
  title: string;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="orbix-modal-overlay fixed inset-0 z-[70] grid place-items-center bg-slate-950/50 p-4">
      <section role="dialog" aria-modal="true" aria-label={title} className="orbix-modal gf-dialog flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <header className="flex items-center justify-between bg-emerald-700 px-4 py-3 text-white">
          <h2 className="text-sm font-bold">{title}</h2>
          <button type="button" aria-label="Cerrar" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="min-h-0 space-y-3 overflow-y-auto p-4">{children}</div>
        <footer className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">{footer}</footer>
      </section>
    </div>
  );
}
