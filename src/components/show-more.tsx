"use client";

import { useState } from "react";
import { useTouchLayout } from "@/lib/use-touch-layout";

/** Listas largas por tandas: en el celular, donde cada fila es una tarjeta, la tanda es más corta. */
export function useShowMore<T>(items: T[], { resetKey = "", desktop = 100, mobile = 20 } = {}) {
  const size = useTouchLayout() === "mobile" ? mobile : desktop;
  const [state, setState] = useState({ key: resetKey, batches: 1 });
  const batches = state.key === resetKey ? state.batches : 1;
  const visible = items.slice(0, size * batches);
  const remaining = items.length - visible.length;
  const moreButton = remaining > 0 ? (
    <div className="flex justify-center border-t border-slate-200 py-2">
      <button type="button" onClick={() => setState({ key: resetKey, batches: batches + 1 })} className="h-9 rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50">
        Ver más (quedan {remaining})
      </button>
    </div>
  ) : null;
  return { visible, moreButton };
}
