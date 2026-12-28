"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import { useShowMore } from "@/components/show-more";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { BotonesExportar } from "@/components/exportar";

type Branch = { id: number; nombre: string };
type Product = {
  id: number;
  codigo: string | null;
  codigoBarras: string | null;
  nombre: string;
  minimo: number;
  cantMinPedido: number | null;
  precioCompra: number;
  disponible: number;
};
type InventoryData = {
  error?: string;
  branches?: Branch[];
  selectedBranchId?: number | null;
  products?: Product[];
};

export default function ReorderSuggestionsPage() {
  const touchLayout = useTouchLayout();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    const query = branchId ? `?branchId=${encodeURIComponent(branchId)}` : "";
    void fetch(`/api/inventario${query}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as InventoryData;
        if (!response.ok) throw new Error(result.error || "No se pudieron calcular las sugerencias.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setBranches(result.branches ?? []);
        setProducts(result.products ?? []);
        if (!branchId && result.selectedBranchId) setBranchId(String(result.selectedBranchId));
        setError("");
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudieron calcular las sugerencias.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [branchId]);

  const suggested = products
    .filter((product) => product.disponible < product.minimo)
    .map((product) => {
      // Lo que falta para llegar al mínimo, sin bajar del pedido mínimo del producto.
      const sugerido = Math.max(product.minimo - product.disponible, product.cantMinPedido ?? 0);
      return { ...product, sugerido, costoEstimado: sugerido * product.precioCompra };
    });
  const query = search.trim().toLowerCase();
  const matches = suggested.filter((product) => !query || `${product.nombre} ${product.codigo ?? ""} ${product.codigoBarras ?? ""}`.toLowerCase().includes(query));
  const suggestionList = useShowMore(matches, { resetKey: `${branchId}|${query}` });
  const estimatedTotal = suggested.reduce((total, product) => total + product.costoEstimado, 0);

  return (
    <div className="gc-sug space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Abastecimiento</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Sugerencias de reorden</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">Identifica productos bajo su mínimo y calcula la cantidad necesaria para volver a ese nivel. Es una sugerencia, no crea pedidos automáticamente.</p>
        </div>
        {branches.length > 0 && (
          <label className="min-w-56">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Sucursal</span>
            <select value={branchId} onChange={(event) => setBranchId(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800">
              {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
              {branchId === "todas" && <option value="todas">Todas (consolidado)</option>}
            </select>
          </label>
        )}
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

      <section className="grid gap-4 sm:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Costo estimado para reponer</p>
          <p className="mt-3 text-2xl font-bold text-slate-950">
            {new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" }).format(estimatedTotal)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Estimación según precio de compra registrado; no genera pedidos automáticamente.</p>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Productos que requieren reposición</p>
          <p className="mt-3 text-2xl font-bold text-slate-950">{suggested.length}</p>
          <p className="mt-1 text-xs text-slate-500">La cantidad sugerida respeta el mínimo de pedido cuando está configurado.</p>
        </article>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-5 py-3">
          <RefreshCw size={17} className="text-emerald-700" />
          <p className="text-sm font-medium text-slate-700">{matches.length} productos sugeridos</p>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar producto o código…" aria-label="Buscar producto" className="ml-auto h-10 w-full max-w-xs rounded-xl border border-slate-300 bg-white px-3 text-sm" />
          <BotonesExportar disabled={loading} informe={() => ({
            title: "Sugerencias de reorden",
            tables: [{
              headers: ["Código", "Producto", "Disponible", "Mínimo", "Reponer", "Precio compra", "Costo estimado"],
              rows: matches.map((product) => [product.codigoBarras || product.codigo || "", product.nombre, product.disponible, product.minimo, product.sugerido, product.precioCompra.toFixed(2), product.costoEstimado.toFixed(2)]),
            }],
            summary: [["Sucursal", branches.find((item) => String(item.id) === branchId)?.nombre ?? "Todas"], ["Productos", String(matches.length)], ["Costo estimado", `Bs ${matches.reduce((total, product) => total + product.costoEstimado, 0).toFixed(2)}`], ...(search.trim() ? [["Búsqueda", search.trim()] as [string, string]] : [])],
          })} />
        </div>
        {loading ? <p className="px-5 py-10 text-center text-sm text-slate-500">Consultando existencias…</p> : branches.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">No tienes sucursales asignadas.</p>
        ) : suggested.length ? (
          <div className="gc-sug-table max-h-[60vh] overflow-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-100 text-xs uppercase tracking-wide text-slate-600">
                <tr><th className="px-5 py-3 font-medium">Producto</th><th className="px-5 py-3 text-right font-medium">Disponible</th><th className="px-5 py-3 text-right font-medium">Mínimo</th><th className="px-5 py-3 text-right font-medium">Reponer al mínimo</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-300 [&>tr:nth-child(even)]:bg-slate-50">
                {suggestionList.visible.map((product) => (
                  <tr key={product.id}>
                    <td className="px-5 py-3.5"><span className="block font-medium text-slate-800">{product.nombre}</span><span className="text-xs text-slate-500">{product.codigoBarras || product.codigo || "Sin código"}</span></td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-slate-700">{product.disponible.toLocaleString("es-BO")}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-slate-700">{product.minimo.toLocaleString("es-BO")}</td>
                    <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-emerald-800">{product.sugerido.toLocaleString("es-BO")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {touchLayout === "mobile" && (
              <div className="gc-cards">
                {suggestionList.visible.map((product) => (
                  <article key={product.id} className="gc-card">
                    <header className="gc-card-head">
                      <div>
                        <strong>{product.nombre}</strong>
                        <span>{product.codigoBarras || product.codigo || "Sin código"}</span>
                      </div>
                    </header>
                    <div className="gc-sug-nums">
                      <div><span>Disponible</span><strong>{product.disponible.toLocaleString("es-BO")}</strong></div>
                      <div><span>Mínimo</span><strong>{product.minimo.toLocaleString("es-BO")}</strong></div>
                      <div className="gc-sug-key"><span>Reponer</span><strong>{product.sugerido.toLocaleString("es-BO")}</strong></div>
                    </div>
                  </article>
                ))}
              </div>
            )}
            {suggestionList.moreButton}
          </div>
        ) : <p className="px-5 py-10 text-center text-sm text-slate-500">No hay productos por debajo de su mínimo en esta sucursal.</p>}
      </section>

      <Link href="/compras/pedidos" className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">
        Crear pedido a proveedor <ArrowRight size={15} />
      </Link>
    </div>
  );
}
