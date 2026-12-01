"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, BarChart3, Boxes, CircleDollarSign } from "lucide-react";

type Branch = { id: number; nombre: string };
type Product = {
  id: number;
  codigo: string | null;
  codigoBarras: string | null;
  nombre: string;
  disponible: number;
  minimo: number;
  cantidadPedido: number;
  valorInventario: number;
  severity: "SIN_STOCK" | "BAJO" | "NORMAL";
};
type Movement = { tipo: string; count: number; quantity: number };
type Analysis = {
  branches: Branch[];
  selectedBranchId: number | null;
  summary: {
    products: number;
    lowStock: number;
    outOfStock: number;
    units: number;
    costValue: number;
  };
  alerts: Product[];
  products: Product[];
  movements: Movement[];
};

const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const quantity = new Intl.NumberFormat("es-BO", { maximumFractionDigits: 2 });

export function InventoryInsights({ view }: { view: "alerts" | "reports" }) {
  const [data, setData] = useState<Analysis | null>(null);
  const [branchId, setBranchId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const url = branchId
      ? `/api/inventario/analisis?branchId=${encodeURIComponent(branchId)}`
      : "/api/inventario/analisis";
    void fetch(url, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as Analysis & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo consultar el análisis de inventario.");
        if (active) {
          setData(result);
          if (!branchId && result.selectedBranchId) setBranchId(String(result.selectedBranchId));
          setError("");
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo consultar el análisis.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [branchId]);

  const title = view === "alerts" ? "Alertas de stock" : "Informes de inventario";

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Inventario</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{title}</h1>
          <p className="mt-2 text-sm text-slate-500">
            Datos calculados desde existencias y movimientos de la sucursal seleccionada.
          </p>
        </div>
        {data && data.branches.length > 0 && (
          <label className="min-w-56">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Sucursal</span>
            <select
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800"
            >
              {data.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
            </select>
          </label>
        )}
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {loading && !data ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Consultando inventario…</div>
      ) : !data?.selectedBranchId ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No tienes una sucursal activa asignada para consultar inventario.
        </div>
      ) : view === "alerts" ? (
        <AlertsView data={data} />
      ) : (
        <ReportsView data={data} />
      )}
    </div>
  );
}

function AlertsView({ data }: { data: Analysis }) {
  return (
    <>
      <section className="grid gap-4 sm:grid-cols-3">
        <Metric label="Productos bajo mínimo" value={quantity.format(data.summary.lowStock)} icon={AlertTriangle} />
        <Metric label="Sin existencia" value={quantity.format(data.summary.outOfStock)} icon={Boxes} />
        <Metric label="Productos controlados" value={quantity.format(data.summary.products)} icon={BarChart3} />
      </section>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="font-semibold text-slate-900">Reponer o revisar</h2>
            <p className="mt-1 text-xs text-slate-500">Umbral definido por el mínimo de inventario de cada producto.</p>
          </div>
          <span className="text-xs text-slate-500">{data.alerts.length} alertas</span>
        </div>
        {data.alerts.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">No hay productos bajo su mínimo en esta sucursal.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Producto</th>
                  <th className="px-5 py-3 text-right font-medium">Disponible</th>
                  <th className="px-5 py-3 text-right font-medium">Mínimo</th>
                  <th className="px-5 py-3 text-right font-medium">Sugerido a pedir</th>
                  <th className="px-5 py-3 text-center font-medium">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.alerts.map((product) => (
                  <tr key={product.id}>
                    <td className="px-5 py-3.5">
                      <span className="block font-medium text-slate-800">{product.nombre}</span>
                      <span className="mt-0.5 block text-xs text-slate-500">{product.codigoBarras || product.codigo || "Sin código"}</span>
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{quantity.format(product.disponible)}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{quantity.format(product.minimo)}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{quantity.format(Math.max(product.cantidadPedido - product.disponible, 0))}</td>
                    <td className="px-5 py-3.5 text-center">
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${product.severity === "SIN_STOCK" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`}>
                        {product.severity === "SIN_STOCK" ? "Sin stock" : "Stock bajo"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function ReportsView({ data }: { data: Analysis }) {
  return (
    <>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Productos con control" value={quantity.format(data.summary.products)} icon={Boxes} />
        <Metric label="Unidades disponibles" value={quantity.format(data.summary.units)} icon={BarChart3} />
        <Metric label="Valor a costo" value={money.format(data.summary.costValue)} icon={CircleDollarSign} />
        <Metric label="Productos bajo mínimo" value={quantity.format(data.summary.lowStock)} icon={AlertTriangle} />
      </section>
      <div className="grid gap-5 xl:grid-cols-2">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="font-semibold text-slate-900">Mayor valor en existencias</h2>
            <p className="mt-1 text-xs text-slate-500">Valorizado con el precio de compra registrado.</p>
          </div>
          <div className="divide-y divide-slate-100">
            {data.products.slice(0, 10).map((product) => (
              <div key={product.id} className="flex items-center gap-3 px-5 py-3">
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{product.nombre}</span>
                <span className="text-xs tabular-nums text-slate-500">{quantity.format(product.disponible)} un.</span>
                <span className="text-sm font-semibold tabular-nums text-slate-900">{money.format(product.valorInventario)}</span>
              </div>
            ))}
            {data.products.length === 0 && <p className="px-5 py-8 text-center text-sm text-slate-500">No hay productos con control de inventario.</p>}
          </div>
        </section>
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="font-semibold text-slate-900">Actividad últimos 30 días</h2>
            <p className="mt-1 text-xs text-slate-500">Conteo y cantidad de movimientos registrados por tipo.</p>
          </div>
          <div className="divide-y divide-slate-100">
            {data.movements.map((movement) => (
              <div key={movement.tipo} className="flex items-center gap-3 px-5 py-3.5">
                <span className="min-w-0 flex-1 text-sm font-medium text-slate-800">{movement.tipo}</span>
                <span className="text-xs text-slate-500">{movement.count} movimientos</span>
                <span className="text-sm font-semibold tabular-nums text-slate-900">{quantity.format(movement.quantity)}</span>
              </div>
            ))}
            {data.movements.length === 0 && <p className="px-5 py-8 text-center text-sm text-slate-500">No hay movimientos en el período.</p>}
          </div>
        </section>
      </div>
    </>
  );
}

function Metric({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: typeof Boxes;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-slate-500">{label}</span>
        <span className="grid size-9 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><Icon size={17} /></span>
      </div>
      <p className="mt-4 text-2xl font-bold tracking-tight text-slate-950">{value}</p>
    </article>
  );
}
