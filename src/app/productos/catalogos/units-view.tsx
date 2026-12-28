"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, RefreshCw, Ruler } from "lucide-react";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { BotonesExportar } from "@/components/exportar";

type Unit = { id: number; nombre: string; abreviatura: string | null; codigoSiat: number | null; estado: string };

/** Catálogo oficial SIAT de unidades de medida: solo lectura, como en CHAVIX. */
export function UnitsView({ units }: { units: Unit[] }) {
  const router = useRouter();
  const touchLayout = useTouchLayout();
  const [query, setQuery] = useState("");
  const term = query.trim().toLocaleLowerCase("es");
  // El estado se compara desde el inicio: «activo» no debe traer también las inactivas.
  const visible = units.filter((unit) =>
    [unit.codigoSiat, unit.nombre, unit.abreviatura].join(" ").toLocaleLowerCase("es").includes(term)
      || unit.estado.toLocaleLowerCase("es").startsWith(term),
  );

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Ruler size={17} className="text-[var(--orbix-brand)]" /> Unidades de Medida
          </h1>
          <p className="text-xs text-slate-500">Catálogo oficial SIAT Bolivia — solo lectura</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <BotonesExportar informe={() => ({
            title: "Unidades de Medida",
            tables: [{ headers: ["Código SIAT", "Descripción", "Abreviatura", "Estado"], rows: visible.map((unit) => [unit.codigoSiat ?? "", unit.nombre, unit.abreviatura ?? "", unit.estado]) }],
            summary: term ? [["Búsqueda", query.trim()]] : [],
          })} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar nombre o código..."
            aria-label="Buscar nombre o código"
            className="h-9 min-w-[220px] rounded-md border border-slate-300 bg-white px-3 text-sm outline-none focus:border-[var(--orbix-brand)]"
          />
          <button type="button" onClick={() => router.refresh()} className="inline-flex h-9 items-center gap-2 rounded-md bg-[var(--orbix-brand)] px-3.5 text-sm text-white">
            <RefreshCw size={14} /> F5
          </button>
        </div>
      </div>
      <p className="mb-3 flex items-center gap-2 rounded-md border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-[13px] text-blue-800">
        <Lock size={15} className="shrink-0" />
        <span>Catálogo oficial de unidades de medida del SIAT Bolivia. El <strong>Código SIAT</strong> es el valor que se envía en la factura electrónica dentro del campo <code className="normal-case">&lt;unidadMedida&gt;</code>.</span>
      </p>
      {units.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm font-semibold text-slate-700">No hay unidades registradas</p>
      ) : (
        <>
          {touchLayout === "mobile" ? (
            <ul className="gb-cat-list" aria-label="Unidades de medida">
              {visible.map((unit) => (
                <li key={unit.id} className="gb-cat-row">
                  <div className="gb-cat-main">
                    <span className="gb-cat-top">
                      <strong>{unit.nombre}</strong>
                      <em data-status={unit.estado}>{unit.estado}</em>
                    </span>
                    <span className="gb-cat-sub">SIAT {unit.codigoSiat ?? "—"} · {unit.abreviatura || "—"}</span>
                  </div>
                </li>
              ))}
              {!visible.length && <li className="gb-empty">Sin resultados</li>}
            </ul>
          ) : (
          <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full border-collapse text-[13px]">
              <thead className="sticky top-0 bg-[var(--orbix-brand)] uppercase text-white">
                <tr>
                  <th className="w-28 px-3.5 py-2.5 text-center">Código SIAT</th>
                  <th className="px-3.5 py-2.5 text-left">Descripción</th>
                  <th className="w-36 px-3.5 py-2.5 text-center">Abreviatura</th>
                  <th className="w-24 px-3.5 py-2.5 text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((unit) => (
                  <tr key={unit.id} className="even:bg-slate-50">
                    <td className="px-3.5 py-2 text-center">
                      {unit.codigoSiat
                        ? <span className="inline-block min-w-9 rounded-full bg-indigo-100 px-2.5 py-0.5 font-mono font-bold text-indigo-800">{unit.codigoSiat}</span>
                        : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="px-3.5 py-2 font-medium text-slate-800">{unit.nombre}</td>
                    <td className="px-3.5 py-2 text-center font-mono text-xs text-slate-600">{unit.abreviatura || "—"}</td>
                    <td className="px-3.5 py-2 text-center">
                      <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${unit.estado === "ACTIVO" ? "border-emerald-200 bg-emerald-100 text-emerald-800" : "border-rose-200 bg-rose-100 text-rose-800"}`}>
                        {unit.estado}
                      </span>
                    </td>
                  </tr>
                ))}
                {!visible.length && (
                  <tr><td colSpan={4} className="px-3.5 py-6 text-center text-slate-500">Sin resultados</td></tr>
                )}
              </tbody>
            </table>
          </div>
          )}
          <p className="mt-2 text-right text-xs text-slate-400">{units.length} unidades en el catálogo</p>
        </>
      )}
    </section>
  );
}
