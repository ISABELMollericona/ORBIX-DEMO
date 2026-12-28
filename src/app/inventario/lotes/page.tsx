"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Eye, MoreVertical, Pencil, RotateCw, TriangleAlert } from "lucide-react";
import { ProductDetailsDialog, type ProductDetailField } from "@/components/product-details-dialog";
import { ProductEditDialogLauncher } from "@/components/product-edit-dialog-launcher";
import { useRowContextMenu } from "@/components/row-context-menu";
import { BranchViewSelect } from "@/components/branch-view-select";
import { toast } from "@/lib/notify";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { BotonesExportar } from "@/components/exportar";

type Branch = { id: number; nombre: string };
type Lot = {
  id: number;
  numeroLote: string;
  fechaVencimiento: string | null;
  cantidadInicial: number;
  cantidadDisponible: number;
  estado: string;
  proveedor: string | null;
  producto: {
    id: number;
    nombre: string;
    codigo: string | null;
    ubicacion: string | null;
  };
};
type LotsResponse = {
  error?: string;
  branches?: Branch[];
  selectedBranchId?: number | null;
  lotes?: Lot[];
};
type LotContextTarget = {
  id: number;
  name: string;
  fields: ProductDetailField[];
};

function formatDate(value: string | null) {
  if (!value) return "Sin fecha";
  const date = new Date(`${value.slice(0, 10)}T12:00:00-04:00`);
  return new Intl.DateTimeFormat("es-BO", {
    dateStyle: "medium",
    timeZone: "America/La_Paz",
  }).format(date);
}

// Días que faltan para vencer, contados desde hoy en Bolivia.
function daysLeft(value: string | null) {
  if (!value) return null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());
  return Math.round((Date.parse(`${value.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

// Un lote descartado o sin existencia sigue en la lista, pero no suma ni alerta.
function hasStock(lot: Lot) {
  return lot.estado !== "DESCARTADO" && lot.cantidadDisponible > 0;
}

export default function LotsPage() {
  const touchLayout = useTouchLayout();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState("");
  const [lots, setLots] = useState<Lot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [detailsTarget, setDetailsTarget] = useState<LotContextTarget | null>(null);
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [discarding, setDiscarding] = useState<Lot | null>(null);
  const [saving, setSaving] = useState(false);
  const emptyFilters = { search: "", product: "", from: "", to: "" };
  const [filters, setFilters] = useState(emptyFilters);
  const [status, setStatus] = useState<"todos" | "proximos" | "vencidos">("todos");
  const lotContextMenu = useRowContextMenu<LotContextTarget>((target) => [
    {
      label: "Editar producto",
      icon: <Pencil size={14} />,
      onSelect: () => setEditingProductId(target.id),
    },
    {
      label: "Ver detalles",
      icon: <Eye size={14} />,
      onSelect: () => setDetailsTarget(target),
    },
  ]);

  useEffect(() => {
    let active = true;
    const url = branchId ? `/api/lotes?branchId=${encodeURIComponent(branchId)}` : "/api/lotes";
    void fetch(url, { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as LotsResponse;
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar los lotes.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        const availableBranches = result.branches ?? [];
        setBranches(availableBranches);
        setLots(result.lotes ?? []);
        if (!branchId && result.selectedBranchId) {
          setBranchId(String(result.selectedBranchId));
        }
        setError("");
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "No se pudieron cargar los lotes.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [branchId, refreshVersion]);

  const withDays = lots.map((lot) => ({ lot, days: daysLeft(lot.fechaVencimiento) }));
  const current = withDays.filter(({ lot }) => hasStock(lot));
  const expired = current.filter(({ days }) => days !== null && days < 0).length;
  const soon = current.filter(({ days }) => days !== null && days >= 0 && days < 30).length;

  const productOptions = [...new Map(lots.map((lot) => [lot.producto.id, lot.producto.nombre]))]
    .sort((a, b) => a[1].localeCompare(b[1], "es"));
  const term = filters.search.trim().toLocaleLowerCase("es");
  const shown = withDays.filter(({ lot, days }) => {
    const expiry = lot.fechaVencimiento?.slice(0, 10) ?? "";
    if (term && !`${lot.producto.nombre} ${lot.producto.codigo ?? ""} ${lot.numeroLote}`.toLocaleLowerCase("es").includes(term)) return false;
    if (filters.product && String(lot.producto.id) !== filters.product) return false;
    if (filters.from && (!expiry || expiry < filters.from)) return false;
    if (filters.to && (!expiry || expiry > filters.to)) return false;
    if (status !== "todos" && !hasStock(lot)) return false;
    if (status === "vencidos") return days !== null && days < 0;
    if (status === "proximos") return days !== null && days >= 0 && days < 30;
    return true;
  });

  async function discard() {
    if (!discarding || saving) return;
    setSaving(true);
    try {
      const response = await fetch("/api/inventario/movimientos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo: "DESCARTE", loteId: discarding.id, motivo: "Descarte manual desde inventario" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudo descartar el lote.");
      toast(result.message, "success");
      setDiscarding(null);
      setRefreshVersion((version) => version + 1);
    } catch (discardError) {
      toast(discardError instanceof Error ? discardError.message : "No se pudo descartar el lote.", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="gd-lots space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <h1 className="text-3xl font-semibold">Control de Lotes</h1>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={() => { setLoading(true); setRefreshVersion((version) => version + 1); }} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white"><RotateCw size={15} /> Actualizar</button>
          <button type="button" aria-pressed={status === "proximos"} onClick={() => setStatus((current) => (current === "proximos" ? "todos" : "proximos"))} className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-white ${status === "proximos" ? "bg-amber-600 ring-2 ring-amber-300" : "bg-slate-500"}`}><CalendarDays size={15} /> Próximos a Vencer</button>
          <button type="button" aria-pressed={status === "vencidos"} onClick={() => setStatus((current) => (current === "vencidos" ? "todos" : "vencidos"))} className={`inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-sm font-semibold text-white ${status === "vencidos" ? "ring-2 ring-rose-300" : ""}`}><TriangleAlert size={15} /> Vencidos</button>
          {branches.length > 0 && (
            <BranchViewSelect branches={branches} value={branchId} onChange={(value) => { setLoading(true); setFilters(emptyFilters); setBranchId(value); }} />
          )}
        </div>
      </header>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </p>
      )}

      {loading ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          Cargando lotes…
        </section>
      ) : branches.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500">
          No tienes sucursales activas asignadas.
        </section>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {([
              ["Lotes Activos", current.length - expired - soon, "border-emerald-200 bg-emerald-50 text-emerald-900"],
              ["Próximos a Vencer (< 30 días)", soon, "border-amber-200 bg-amber-50 text-amber-900"],
              ["Vencidos", expired, "border-rose-200 bg-rose-50 text-rose-900"],
            ] as const).map(([label, value, color]) => (
              <section key={label} className={`rounded-2xl border p-4 ${color}`}>
                <p className="text-xs font-semibold uppercase tracking-wide">{label}</p>
                <p className="mt-1 text-2xl font-bold">{value}</p>
              </section>
            ))}
          </div>
          <div className="gd-filters flex flex-wrap items-center gap-2">
            <input value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} placeholder="Buscar producto..." aria-label="Buscar producto" className="h-9 min-w-48 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm" />
            <select value={filters.product} onChange={(event) => setFilters({ ...filters, product: event.target.value })} aria-label="Producto" className="h-9 max-w-64 rounded-lg border border-slate-200 bg-white px-2 text-sm">
              <option value="">Todos los productos</option>
              {productOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
            <input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} aria-label="Vencimiento desde" title="Vencimiento desde" className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm" />
            <input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} aria-label="Vencimiento hasta" title="Vencimiento hasta" className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm" />
            <button type="button" onClick={() => { setFilters(emptyFilters); setStatus("todos"); }} className="h-9 rounded-lg bg-slate-500 px-4 text-sm font-semibold text-white">Limpiar</button>
            <BotonesExportar informe={() => ({
              title: "Control de Lotes",
              tables: [{ headers: ["Producto", "Lote", "Stock", "Vencimiento", "Días para Vencer", "Alerta", "Proveedor"], rows: shown.map(({ lot, days }) => [lot.producto.nombre, lot.numeroLote, lot.cantidadDisponible, formatDate(lot.fechaVencimiento), days === null ? "" : days, !hasStock(lot) ? (lot.estado === "DESCARTADO" ? "DESCARTADO" : "AGOTADO") : days !== null && days < 30 ? (days < 0 ? "VENCIDO" : days < 7 ? "CRÍTICO" : "PRÓXIMO") : "", lot.proveedor ?? ""]) }],
              summary: [["Sucursal", branches.find((branch) => String(branch.id) === branchId)?.nombre ?? "Todas"], ["Ver", status === "proximos" ? "Próximos a vencer" : status === "vencidos" ? "Vencidos" : "Todos"], ["Lotes", String(shown.length)], ...(filters.search.trim() ? [["Búsqueda", filters.search.trim()] as [string, string]] : []), ...(filters.from ? [["Vence desde", filters.from.split("-").reverse().join("/")] as [string, string]] : []), ...(filters.to ? [["Vence hasta", filters.to.split("-").reverse().join("/")] as [string, string]] : [])],
            })} />
          </div>
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto gd-wide-table">
              <table className="w-full min-w-[1000px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    {["Producto", "Lote", "Stock", "Vencimiento", "Días para Vencer", "Alerta", "Proveedor", "Acciones"].map((title) => (
                      <th key={title} className="px-5 py-3 font-medium">{title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shown.map(({ lot, days }) => (
                    <tr
                      key={lot.id}
                      onContextMenu={(event) => lotContextMenu.openContextMenu(event, {
                        id: lot.producto.id,
                        name: lot.producto.nombre,
                        fields: [
                          { label: "Código", value: lot.producto.codigo ?? "—" },
                          { label: "Ubicación", value: lot.producto.ubicacion ?? "—" },
                          { label: "N.º de lote", value: lot.numeroLote },
                          { label: "Vencimiento", value: formatDate(lot.fechaVencimiento) },
                          { label: "Proveedor", value: lot.proveedor ?? "—" },
                          { label: "Disponible", value: lot.cantidadDisponible.toLocaleString("es-BO") },
                          { label: "Recibido", value: lot.cantidadInicial.toLocaleString("es-BO") },
                          { label: "Estado del lote", value: lot.estado },
                        ],
                      })}
                    >
                      <td className="px-5 py-3.5 font-medium text-slate-800">{lot.producto.nombre}</td>
                      <td className="px-5 py-3.5">{lot.numeroLote}</td>
                      <td className="px-5 py-3.5 tabular-nums">{lot.cantidadDisponible}</td>
                      <td className="px-5 py-3.5">{formatDate(lot.fechaVencimiento)}</td>
                      <td className="px-5 py-3.5 tabular-nums">{days === null ? "—" : `${days} días`}</td>
                      <td className="px-5 py-3.5">
                        {!hasStock(lot) ? (
                          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-600">{lot.estado === "DESCARTADO" ? "DESCARTADO" : "AGOTADO"}</span>
                        ) : days !== null && days < 30 && (
                          <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${days < 0 ? "bg-rose-100 text-rose-800" : days < 7 ? "bg-orange-100 text-orange-800" : "bg-amber-100 text-amber-800"}`}>
                            {days < 0 ? "VENCIDO" : days < 7 ? "CRÍTICO" : "PRÓXIMO"}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">{lot.proveedor || "N/A"}</td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <button type="button" onClick={() => toast(`Lote: ${lot.numeroLote}\nStock: ${lot.cantidadDisponible}\nVencimiento: ${formatDate(lot.fechaVencimiento)}`, "info")} className="mr-3 text-sky-700 hover:underline">Ver</button>
                        {days !== null && days < 0 && lot.cantidadDisponible > 0 && (
                          <button type="button" onClick={() => setDiscarding(lot)} className="text-rose-700 hover:underline">Descartar</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {touchLayout === "mobile" && (
              <ul className="gd-cards">
                {shown.map(({ lot, days }) => {
                  const tone = !hasStock(lot) || days === null ? "gd-lot-ok" : days < 0 ? "gd-lot-expired" : days < 7 ? "gd-lot-critical" : days < 30 ? "gd-lot-soon" : "gd-lot-ok";
                  return (
                    <li key={lot.id} className={`gd-card ${tone}`}>
                      <div className="gd-card-head">
                        <div className="gd-card-title">
                          <strong>{lot.producto.nombre}</strong>
                          <span>Lote {lot.numeroLote}</span>
                        </div>
                        <button
                          type="button"
                          className="gd-card-menu"
                          aria-label={`Acciones de ${lot.producto.nombre}`}
                          onClick={(event) => lotContextMenu.openContextMenu(event, {
                            id: lot.producto.id,
                            name: lot.producto.nombre,
                            fields: [
                              { label: "Código", value: lot.producto.codigo ?? "—" },
                              { label: "Ubicación", value: lot.producto.ubicacion ?? "—" },
                              { label: "N.º de lote", value: lot.numeroLote },
                              { label: "Vencimiento", value: formatDate(lot.fechaVencimiento) },
                              { label: "Proveedor", value: lot.proveedor ?? "—" },
                              { label: "Disponible", value: lot.cantidadDisponible.toLocaleString("es-BO") },
                              { label: "Recibido", value: lot.cantidadInicial.toLocaleString("es-BO") },
                              { label: "Estado del lote", value: lot.estado },
                            ],
                          })}
                        >
                          <MoreVertical size={18} />
                        </button>
                      </div>
                      <dl className="gd-card-grid">
                        <div><dt>Stock</dt><dd className="gd-strong">{lot.cantidadDisponible}</dd></div>
                        <div><dt>Vencimiento</dt><dd>{formatDate(lot.fechaVencimiento)}</dd></div>
                        <div><dt>Días</dt><dd>{days === null ? "—" : `${days} días`}</dd></div>
                        <div>
                          <dt>Alerta</dt>
                          <dd>
                            {!hasStock(lot) ? (
                              <span className="gd-badge">{lot.estado === "DESCARTADO" ? "DESCARTADO" : "AGOTADO"}</span>
                            ) : days !== null && days < 30 ? (
                              <span className={`gd-badge ${days < 0 ? "gd-badge-bad" : "gd-badge-warn"}`}>
                                {days < 0 ? "VENCIDO" : days < 7 ? "CRÍTICO" : "PRÓXIMO"}
                              </span>
                            ) : "—"}
                          </dd>
                        </div>
                        <div className="gd-span-2"><dt>Proveedor</dt><dd>{lot.proveedor || "N/A"}</dd></div>
                      </dl>
                      {days !== null && days < 0 && lot.cantidadDisponible > 0 && (
                        <button type="button" className="gd-card-action gd-danger" onClick={() => setDiscarding(lot)}>Descartar lote</button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {shown.length === 0 && <p className="px-5 py-10 text-center text-sm text-slate-500">No hay registros</p>}
          </section>
        </>
      )}
      {discarding && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/50 p-4 orbix-modal-overlay">
          <section role="dialog" aria-modal="true" aria-labelledby="discard-title" className="w-full max-w-sm rounded-xl bg-white p-5 shadow-2xl orbix-modal orbix-modal-scroll">
            <h2 id="discard-title" className="text-lg font-semibold text-slate-900">Descartar Lote</h2>
            <p className="mt-2 text-sm text-slate-600">¿Descartar lote {discarding.numeroLote}?</p>
            <div className="mt-4 flex gap-2 orbix-modal-actions">
              <button type="button" onClick={() => void discard()} disabled={saving} className="h-9 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white disabled:opacity-50">Descartar</button>
              <button type="button" onClick={() => setDiscarding(null)} className="h-9 rounded-lg bg-slate-500 px-4 text-sm font-semibold text-white">Cancelar</button>
            </div>
          </section>
        </div>
      )}
      {lotContextMenu.contextMenu}
      {editingProductId !== null && (
        <ProductEditDialogLauncher
          productId={editingProductId}
          onClose={() => {
            setEditingProductId(null);
            setLoading(true);
            setRefreshVersion((version) => version + 1);
          }}
        />
      )}
      {detailsTarget && (
        <ProductDetailsDialog
          name={detailsTarget.name}
          description="Información del producto y del lote seleccionado."
          fields={detailsTarget.fields}
          onClose={() => setDetailsTarget(null)}
        />
      )}
    </div>
  );
}
