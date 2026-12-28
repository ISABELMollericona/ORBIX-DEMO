"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, CircleCheck, Clock, Inbox, Link as LinkIcon, RefreshCw, Search, Table as TableIcon, X } from "lucide-react";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { toast } from "@/lib/notify";
import { BotonesExportar } from "@/components/exportar";

type HomologatedProduct = {
  id: number;
  codigo: string | null;
  nombre: string;
  nombreGenerico: string | null;
  effectiveCode: number | null;
};
type CatalogEntry = { codigoProducto: number; descripcion: string };
type HomologationData = {
  products: HomologatedProduct[];
  catalog: CatalogEntry[];
  summary: { total: number; homologated: number; pending: number };
};

export default function SiatHomologationPage() {
  const touchLayout = useTouchLayout();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"" | "con" | "sin">("");
  const [products, setProducts] = useState<HomologatedProduct[]>([]);
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [choice, setChoice] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void fetch("/api/siat/homologacion", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as HomologationData & { error?: string };
        if (!response.ok) throw new Error(result.error || "Error al cargar datos");
        if (!active) return;
        setProducts(result.products);
        setCatalog(result.catalog);
      })
      .catch(() => toast("Error al cargar datos", "error"))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const total = products.length;
  const con = products.filter((product) => product.effectiveCode !== null).length;
  const sin = total - con;
  const pct = total > 0 ? Math.round((con / total) * 100) : 0;

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return products.filter((product) => {
      const matchQ = !q
        || (product.nombreGenerico ?? "").toLowerCase().includes(q)
        || product.nombre.toLowerCase().includes(q)
        || (product.codigo ?? "").toLowerCase().includes(q)
        || String(product.effectiveCode ?? "").includes(q);
      const matchE = !filter || (filter === "con" && product.effectiveCode !== null) || (filter === "sin" && product.effectiveCode === null);
      return matchQ && matchE;
    });
  }, [products, search, filter]);

  function selectedValue(product: HomologatedProduct) {
    return choice[product.id] ?? (product.effectiveCode !== null ? String(product.effectiveCode) : "");
  }

  async function send(product: HomologatedProduct, action: "ASIGNAR" | "QUITAR", codigo?: number) {
    setBusy(product.id);
    try {
      const response = await fetch("/api/siat/homologacion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, productIds: [product.id], ...(codigo ? { codigoProductoSin: codigo } : {}) }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) {
        toast(result.error || (action === "ASIGNAR" ? "Error al asignar" : "Error al quitar"), "error");
        return;
      }
      setProducts((current) => current.map((item) => item.id === product.id ? { ...item, effectiveCode: codigo ?? null } : item));
      setChoice((current) => { const next = { ...current }; delete next[product.id]; return next; });
      toast(action === "ASIGNAR" ? `Código asignado: ${codigo}` : "Código removido", "success");
    } catch {
      toast("Error de conexión", "error");
    } finally {
      setBusy(null);
    }
  }

  function save(product: HomologatedProduct) {
    const value = selectedValue(product);
    if (!value) {
      toast("Selecciona un código SIAT antes de guardar", "info");
      return;
    }
    void send(product, "ASIGNAR", Number(value));
  }

  function renderSelect(product: HomologatedProduct) {
    const hasCode = product.effectiveCode !== null;
    return (
      <div className="flex items-center gap-1">
        <select value={selectedValue(product)} onChange={(event) => setChoice((current) => ({ ...current, [product.id]: event.target.value }))} className={`h-8 w-full ${touchLayout === "mobile" ? "min-w-0" : "min-w-[220px]"} max-w-[320px] rounded-lg border border-slate-200 bg-white px-2 text-xs`}>
          <option value="">— Sin asignar —</option>
          {catalog.map((entry) => <option key={entry.codigoProducto} value={entry.codigoProducto}>{entry.codigoProducto} — {entry.descripcion.substring(0, 55)}</option>)}
        </select>
        <button type="button" aria-label="Guardar" disabled={busy === product.id} onClick={() => save(product)} className="inline-flex h-8 items-center rounded-md bg-emerald-700 px-2.5 text-white disabled:opacity-50"><Check size={13} /></button>
        {hasCode && <button type="button" aria-label="Quitar código" title="Quitar código" disabled={busy === product.id} onClick={() => void send(product, "QUITAR")} className="inline-flex h-8 items-center rounded-md bg-rose-100 px-2.5 text-rose-800 hover:bg-rose-200 disabled:opacity-50"><X size={13} /></button>}
      </div>
    );
  }

  function badge(product: HomologatedProduct) {
    return product.effectiveCode !== null
      ? <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700"><CircleCheck size={11} className="mr-1 inline align-[-2px]" aria-hidden="true" />{product.effectiveCode}</span>
      : <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-800"><Clock size={11} className="mr-1 inline align-[-2px]" aria-hidden="true" />Sin asignar</span>;
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-gradient-to-br from-[#1a3a5c] to-emerald-700 px-5 py-3.5 text-white">
        <div>
        <h5 className="m-0 text-[15px] font-bold"><LinkIcon size={15} className="mr-2 inline align-[-2px]" aria-hidden="true" />Homologación de Productos — SIAT</h5>
        <small className="text-[11px] opacity-80">Vincula cada producto con su código del catálogo SIN para la facturación electrónica</small>
        </div>
        <button type="button" onClick={() => toast("Sincronizar el catálogo requiere integración SOAP con el SIN, que aún no está disponible en ORBIX.", "info")} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-[18px] py-2 text-[13px] font-bold text-white hover:bg-emerald-800"><RefreshCw size={13} aria-hidden="true" />Sincronizar Catálogo</button>
      </header>

      <section className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-center shadow-sm"><div className="text-2xl font-extrabold text-sky-800">{loading ? "…" : total}</div><div className="text-[10px] uppercase tracking-wide text-slate-500">Total Productos</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-center shadow-sm"><div className="text-2xl font-extrabold text-emerald-700">{loading ? "—" : con}</div><div className="text-[10px] uppercase tracking-wide text-slate-500">Con Código SIAT</div><div className="mt-1 h-1.5 overflow-hidden rounded bg-slate-200"><div className="h-full bg-emerald-700 transition-all" style={{ width: `${pct}%` }} /></div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-center shadow-sm"><div className="text-2xl font-extrabold text-amber-700">{loading ? "—" : sin}</div><div className="text-[10px] uppercase tracking-wide text-slate-500">Sin Código SIAT</div></div>
      </section>

      <section className="gg-filters flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <label className="relative block w-full max-w-[280px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nombre o código..." aria-label="Buscar" className="h-9 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm" />
        </label>
        <select value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)} aria-label="Estado" className="h-9 max-w-[180px] rounded-lg border border-slate-200 bg-white px-3 text-sm"><option value="">Todos los productos</option><option value="con">Con código SIAT</option><option value="sin">Sin código SIAT</option></select>
        <span className="ml-auto text-[11px] text-slate-500">{filtered.length} producto(s)</span>
        <BotonesExportar informe={() => ({
          title: "Homologación de productos SIAT",
          tables: [{ headers: ["Nombre Genérico", "Nombre Comercial", "Cód. Interno", "Código SIAT", "Descripción SIAT"], rows: filtered.map((product) => [product.nombreGenerico ?? "", product.nombre, product.codigo ?? "", product.effectiveCode ?? "Sin código", catalog.find((entry) => entry.codigoProducto === product.effectiveCode)?.descripcion ?? ""]) }],
          summary: [["Ver", filter === "con" ? "Con código SIAT" : filter === "sin" ? "Sin código SIAT" : "Todos los productos"], ...(search.trim() ? [["Búsqueda", search.trim()] as [string, string]] : []), ["Productos", String(filtered.length)]],
        })} />
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-slate-800"><TableIcon size={14} className="mr-1 inline align-[-2px]" aria-hidden="true" />Catálogo de Productos</h2>
        {loading ? <p className="py-8 text-center text-sm text-slate-500">Cargando productos...</p> : filtered.length === 0 ? <p className="py-8 text-center text-sm text-slate-400"><Inbox size={28} className="mx-auto mb-1.5 block" aria-hidden="true" />Sin resultados para el filtro aplicado</p> : touchLayout === "mobile" ? (
          <div className="gg-card-list">
            {filtered.map((product) => (
              <div key={product.id} className="gg-card">
                <span className="gg-card-body">
                  <span className="gg-card-head"><strong>{product.nombre}</strong>{badge(product)}</span>
                  <span className="gg-card-note">{product.nombreGenerico || "—"} · Cód.: {product.codigo ?? ""}</span>
                  <span className="gg-card-note">Código SIN <span className="text-rose-600">*</span></span>
                  {renderSelect(product)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="gg-table-wrap overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2 font-semibold">Nombre Genérico</th><th className="px-3 py-2 font-semibold">Nombre Comercial</th><th className="px-3 py-2 font-semibold">Cód. Interno</th><th className="px-3 py-2 font-semibold">Código SIAT Actual</th><th className="min-w-[340px] px-3 py-2 font-semibold">Asignar Código SIN *</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{filtered.map((product) => (
                <tr key={product.id} className="hover:bg-emerald-50/40">
                  <td className="max-w-[180px] truncate px-3 py-2" title={product.nombreGenerico ?? ""}>{product.nombreGenerico ?? "—"}</td>
                  <td className="max-w-[160px] truncate px-3 py-2" title={product.nombre}>{product.nombre}</td>
                  <td className="px-3 py-2"><code className="text-[10px]">{product.codigo ?? ""}</code></td>
                  <td className="px-3 py-2">{badge(product)}</td>
                  <td className="px-3 py-2">{renderSelect(product)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
