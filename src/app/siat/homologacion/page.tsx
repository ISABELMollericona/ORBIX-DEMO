"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link2, Search, Unlink } from "lucide-react";

type HomologatedProduct = {
  id: number;
  codigo: string | null;
  codigoBarras: string | null;
  nombre: string;
  nombreGenerico: string | null;
  presentacion: string | null;
  codigoProductoSin: number | null;
  codigoActividadSin: string | null;
  effectiveCode: number | null;
  effectiveActivity: string | null;
};
type HomologationData = {
  products: HomologatedProduct[];
  summary: { total: number; homologated: number; pending: number };
};

export default function SiatHomologationPage() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"TODOS" | "HOMOLOGADOS" | "SIN_HOMOLOGAR">("TODOS");
  const [data, setData] = useState<HomologationData | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [code, setCode] = useState("");
  const [activityCode, setActivityCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const query = useMemo(() => {
    const params = new URLSearchParams({ estado: filter });
    if (search.trim()) params.set("buscar", search.trim());
    return params.toString();
  }, [search, filter]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/siat/homologacion?${query}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as HomologationData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar los productos.");
        if (active) setData(result);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los productos.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query]);

  function toggleProduct(id: number) {
    setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }

  function toggleAll() {
    if (!data) return;
    const visibleIds = data.products.map((product) => product.id);
    setSelected((current) => current.length === visibleIds.length ? [] : visibleIds);
  }

  async function applyAction(action: "ASIGNAR" | "QUITAR") {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      if (selected.length === 0) throw new Error("Selecciona al menos un producto.");
      if (action === "ASIGNAR" && (!/^\d{1,10}$/.test(code) || Number(code) < 1)) {
        throw new Error("Ingresa un código SIN entero válido.");
      }
      if (action === "ASIGNAR" && activityCode.trim().length < 1) {
        throw new Error("Ingresa el código de actividad SIN.");
      }
      const response = await fetch("/api/siat/homologacion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          productIds: selected,
          ...(action === "ASIGNAR"
            ? { codigoProductoSin: Number(code), codigoActividad: activityCode.trim() }
            : {}),
        }),
      });
      const result = await response.json() as { error?: string; result?: { updated: number } };
      if (!response.ok) throw new Error(result.error || "No se pudo actualizar la homologación.");
      setSuccess(action === "ASIGNAR"
        ? `Código SIN asignado a ${result.result?.updated ?? selected.length} producto(s).`
        : `Homologación retirada de ${result.result?.updated ?? selected.length} producto(s).`);
      setSelected([]);
      const reload = await fetch(`/api/siat/homologacion?${query}`, { cache: "no-store" });
      const reloaded = await reload.json() as HomologationData & { error?: string };
      if (reload.ok) setData(reloaded);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "No se pudo actualizar la homologación.");
    } finally {
      setSaving(false);
    }
  }

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
  }

  return (
    <div className="space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Impuestos</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Homologación de Productos</h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-500">Asigna códigos oficiales de producto y actividad a los artículos del catálogo. La asignación se aplica a todos los productos seleccionados.</p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}

      <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-6">
        <form onSubmit={applySearch} className="sm:col-span-2 xl:col-span-3">
          <label className="relative block text-xs font-medium text-slate-600">Buscar
            <Search size={15} className="absolute left-3 top-9 text-slate-400" />
            <input value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre, código o código de barras" className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 pl-9 pr-3 text-sm" />
          </label>
        </form>
        <label className="text-xs font-medium text-slate-600 xl:col-span-1">Estado
          <select value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="TODOS">Todos</option><option value="HOMOLOGADOS">Homologados</option><option value="SIN_HOMOLOGAR">Sin homologar</option></select>
        </label>
        <label className="text-xs font-medium text-slate-600">Código SIN<input value={code} maxLength={10} inputMode="numeric" onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} placeholder="Ej. 1001533" className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
        <label className="text-xs font-medium text-slate-600">Código actividad<input value={activityCode} maxLength={60} onChange={(event) => setActivityCode(event.target.value)} placeholder="Código oficial" className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>
        <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-6">
          <button type="button" disabled={saving || selected.length === 0} onClick={() => void applyAction("ASIGNAR")} className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50"><Link2 size={15} /> Asignar a seleccionados</button>
          <button type="button" disabled={saving || selected.length === 0} onClick={() => void applyAction("QUITAR")} className="inline-flex h-10 items-center gap-2 rounded-xl border border-rose-200 px-4 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"><Unlink size={15} /> Retirar homologación</button>
          <span className="ml-auto self-center text-xs text-slate-500">{selected.length} seleccionados · {data?.summary.homologated ?? 0} homologados · {data?.summary.pending ?? 0} pendientes</span>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-slate-800">Catálogo de productos</h2><span className="ml-auto text-xs text-slate-500">{data?.products.length ?? 0} productos mostrados</span></div>
        {loading ? <p className="px-5 py-12 text-center text-sm text-slate-500">Cargando productos…</p> : (data?.products.length ?? 0) === 0 ? <p className="px-5 py-12 text-center text-sm text-slate-500">No hay productos para los filtros seleccionados.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3 font-medium"><input type="checkbox" checked={selected.length === data!.products.length && data!.products.length > 0} onChange={toggleAll} className="size-4 accent-emerald-700" /></th><th className="px-4 py-3 font-medium">Producto</th><th className="px-4 py-3 font-medium">Código interno</th><th className="px-4 py-3 font-medium">Código SIN</th><th className="px-4 py-3 font-medium">Actividad SIN</th><th className="px-4 py-3 font-medium">Estado</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{data!.products.map((product) => (
                <tr key={product.id}>
                  <td className="px-4 py-3.5"><input type="checkbox" checked={selected.includes(product.id)} onChange={() => toggleProduct(product.id)} className="size-4 accent-emerald-700" /></td>
                  <td className="px-4 py-3.5"><span className="block font-medium text-slate-800">{product.nombre}</span><span className="text-xs text-slate-500">{product.nombreGenerico || "Sin nombre genérico"}{product.presentacion ? ` · ${product.presentacion}` : ""}</span></td>
                  <td className="px-4 py-3.5 text-slate-600">{product.codigo ?? "Sin código"}{product.codigoBarras ? <span className="block text-xs text-slate-400">{product.codigoBarras}</span> : null}</td>
                  <td className="px-4 py-3.5 font-mono text-slate-700">{product.effectiveCode ?? "—"}</td>
                  <td className="px-4 py-3.5 text-slate-700">{product.effectiveActivity ?? "—"}</td>
                  <td className="px-4 py-3.5"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${product.effectiveCode ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{product.effectiveCode ? "Homologado" : "Pendiente"}</span></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
