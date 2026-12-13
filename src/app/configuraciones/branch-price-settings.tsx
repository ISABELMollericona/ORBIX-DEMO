"use client";

import { useEffect, useState } from "react";

type Settings = { enabled: boolean; branchIds: number[]; branches: { id: number; nombre: string }[]; error?: string };

/** Tarjeta «Precios de venta diferentes por sucursal» de CHAVIX. */
export function BranchPriceSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/configuraciones/precios-sucursal", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as Settings;
        if (!response.ok) throw new Error(result.error);
        if (active) setSettings(result);
      })
      .catch(() => {
        if (active) setMessage("No se pudieron cargar las opciones de sucursal.");
      });
    return () => {
      active = false;
    };
  }, []);

  async function save() {
    if (!settings) return;
    setMessage("Guardando…");
    try {
      const response = await fetch("/api/configuraciones/precios-sucursal", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: settings.enabled, branchIds: settings.branchIds }),
      });
      const result = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) throw new Error(result.error);
      setMessage(result.message ?? "Guardado.");
    } catch (error) {
      setMessage(error instanceof Error && error.message ? error.message : "No se pudo guardar.");
    }
  }

  if (!settings) return <p className="text-sm text-slate-500">{message || "Cargando…"}</p>;

  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={settings.enabled} onChange={(event) => setSettings({ ...settings, enabled: event.target.checked })} className="size-4 accent-[var(--orbix-brand)]" />
        Usar precios diferentes por sucursal
      </label>
      <p className="text-xs text-slate-500">¿En qué sucursales? Las no marcadas venden con el precio general del producto. El precio de cada sucursal se define en la ficha del producto (botón «Precios por sucursal»).</p>
      <div className="flex flex-wrap gap-3">
        {settings.branches.map((branch) => (
          <label key={branch.id} className="flex items-center gap-2 text-[13px] text-slate-700">
            <input
              type="checkbox"
              checked={settings.branchIds.includes(branch.id)}
              onChange={(event) => setSettings({
                ...settings,
                branchIds: event.target.checked ? [...settings.branchIds, branch.id] : settings.branchIds.filter((id) => id !== branch.id),
              })}
              className="size-4 accent-[var(--orbix-brand)]"
            />
            {branch.nombre}
          </label>
        ))}
      </div>
      <div className="gg-actions flex items-center gap-3">
        <button type="button" onClick={() => void save()} className="h-9 rounded-lg bg-[var(--orbix-brand)] px-4 text-xs font-semibold text-white">Guardar opciones de sucursal</button>
        {message && <span role="status" className="text-xs text-slate-600">{message}</span>}
      </div>
    </div>
  );
}
