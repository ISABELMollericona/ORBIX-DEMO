"use client";

import { useEffect, useState, type RefObject } from "react";
import { Store } from "lucide-react";
import { toast } from "@/lib/notify";

type PriceData = {
  enabled: boolean;
  generalPrice: number;
  branches: { id: number; nombre: string; price: number | null }[];
  error?: string;
};

/** Botón «Precios por sucursal» de la pestaña de precios del formulario, como en CHAVIX. */
export function BranchPrices({ productId, pending }: { productId?: number; pending?: RefObject<(() => Promise<string>) | null> }) {
  const [data, setData] = useState<PriceData | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const draftPrice = (id: number) => (drafts[id]?.trim() ? Number(Number(drafts[id]).toFixed(2)) : null);
  const dirty = Boolean(data?.enabled && data.branches.some((branch) => draftPrice(branch.id) !== branch.price));

  useEffect(() => {
    if (!pending) return;
    pending.current = dirty ? save : null;
  });

  async function toggle() {
    if (!productId) {
      toast("Guarde el producto primero; luego podrá definir sus precios por sucursal.", "warning");
      return;
    }
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    // Al volver a abrir no se pisa lo escrito sin guardar (salvo que guardar haya fallado).
    if (dirty && !failed) return;
    setFailed(false);
    setMessage("Cargando…");
    try {
      const response = await fetch(`/api/productos/${productId}/precios`, { cache: "no-store" });
      const result = (await response.json()) as PriceData;
      if (!response.ok) throw new Error(result.error);
      setData(result);
      setDrafts(Object.fromEntries(result.branches.map((branch) => [branch.id, branch.price?.toFixed(2) ?? ""])));
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error && error.message ? error.message : "No se pudieron cargar los precios.");
    }
  }

  /** Devuelve el mensaje de error, o "" si guardó. */
  async function save() {
    if (!data) return "";
    setMessage("Guardando…");
    try {
      const response = await fetch(`/api/productos/${productId}/precios`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prices: data.branches.map((branch) => ({
            branchId: branch.id,
            price: drafts[branch.id]?.trim() ? Number(drafts[branch.id]) : null,
            // Lo que se mostraba al abrir: no se pisa un precio que otra persona cambió.
            was: branch.price,
          })),
        }),
      });
      const result = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) throw new Error(result.error);
      setData({ ...data, branches: data.branches.map((branch) => ({ ...branch, price: drafts[branch.id]?.trim() ? Number(Number(drafts[branch.id]).toFixed(2)) : null })) });
      setFailed(false);
      setMessage(result.message ?? "Guardado.");
      return "";
    } catch (error) {
      const reason = error instanceof Error && error.message ? error.message : "No se pudo guardar.";
      setFailed(true);
      setMessage(reason);
      return reason;
    }
  }

  return (
    <div className="mt-3">
      <button type="button" onClick={() => void toggle()} aria-expanded={open} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">
        <Store size={14} /> Precios por sucursal
      </button>
      {open && (
        <div className="mt-2 space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
          {data && (!data.enabled || data.branches.length === 0) ? (
            <p className="text-slate-500">Active los precios por sucursal en Configuraciones → Sucursales.</p>
          ) : data ? (
            <>
              <p className="text-xs text-slate-500">Precio general: Bs {data.generalPrice.toFixed(2)}. Deje vacío para usar el precio general.</p>
              {data.branches.map((branch) => (
                <label key={branch.id} className="gb-branch-price flex items-center justify-between gap-3 text-slate-700">
                  {branch.nombre}
                  <input type="number" min={0} step={0.01} value={drafts[branch.id] ?? ""} onChange={(event) => setDrafts((current) => ({ ...current, [branch.id]: event.target.value }))} placeholder={data.generalPrice.toFixed(2)} className="h-9 w-32 rounded-lg border border-slate-200 px-3 text-right" />
                </label>
              ))}
              <button type="button" onClick={() => void save()} className="h-9 rounded-lg bg-[var(--orbix-brand)] px-4 text-xs font-semibold text-white">Guardar precios por sucursal</button>
            </>
          ) : null}
          {message && <p role="status" className="text-xs text-slate-600">{message}</p>}
        </div>
      )}
    </div>
  );
}
