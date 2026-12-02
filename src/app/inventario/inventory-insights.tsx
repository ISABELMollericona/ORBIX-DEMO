"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BarChart3, Boxes, CircleDollarSign, FileDown, Printer } from "lucide-react";
import { ModuleToolbar } from "@/components/module-toolbar";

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
type KardexData = {
  branches: Branch[];
  products: Array<{ id: number; nombre: string; codigo: string | null; codigoBarras: string | null }>;
  selectedBranchId: number;
  total: number;
  truncated: boolean;
  entries: number;
  entryCount: number;
  exits: number;
  exitCount: number;
  purchaseCount: number;
  purchaseQuantity: number;
  purchaseCost: number;
  saleCount: number;
  saleQuantity: number;
  netChange: number;
  rows: Array<{
    id: string;
    date: string;
    type: string;
    source: "COMPRA" | "VENTA" | "MOVIMIENTO";
    description: string;
    reference: string;
    productId: number;
    product: string;
    code: string;
    entry: number;
    exit: number;
    balance: number | null;
    purchasePrice: number;
    salePrice: number;
    expiry: string | null;
    lot: string;
    user: string;
  }>;
};

const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const quantity = new Intl.NumberFormat("es-BO", { maximumFractionDigits: 2 });

export function InventoryInsights({ view }: { view: "alerts" | "reports" }) {
  const [data, setData] = useState<Analysis | null>(null);
  const [branchId, setBranchId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reportTab, setReportTab] = useState<"general" | "kardex">("general");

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
      {view === "reports" && (
        <div className="flex border-b border-slate-200">
          {([
            ["general", "Inventario general"],
            ["kardex", "Kardex"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setReportTab(id)}
              aria-current={reportTab === id ? "page" : undefined}
              className={`border-b-2 px-4 py-2 text-sm font-medium ${
                reportTab === id
                  ? "border-emerald-700 text-emerald-800"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {view === "reports" && reportTab === "kardex" ? (
        <KardexView branchId={branchId} />
      ) : loading && !data ? (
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

function KardexView({ branchId }: { branchId: string }) {
  const [data, setData] = useState<KardexData | null>(null);
  const [from, setFrom] = useState(() => `${new Date().getFullYear()}-01-01`);
  const [to, setTo] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date()));
  const [period, setPeriod] = useState("anio");
  const [productId, setProductId] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [field, setField] = useState("todo");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [panelVisible, setPanelVisible] = useState(true);
  const [filtersCollapsed, setFiltersCollapsed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ branch: branchId, from, to, field });
    if (productId) params.set("product", productId);
    if (search.trim()) params.set("search", search.trim());
    try {
      const response = await fetch(`/api/inventario/kardex?${params.toString()}`, { cache: "no-store" });
      const result = await response.json() as KardexData & { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo consultar el Kardex.");
      setData(result);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudo consultar el Kardex.");
    } finally {
      setLoading(false);
    }
  }, [branchId, field, from, productId, search, to]);

  useEffect(() => {
    const timeout = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timeout);
  }, [load]);

  function exportCsv() {
    if (!data?.rows.length) return;
    const headers = ["Fecha", "Descripción", "Producto", "Código", "Ingreso", "Salida", "Neto acumulado", "P. compra", "P. venta", "Lote", "Vencimiento", "Documento", "Usuario"];
    const rows = data.rows.map((row) => [
      row.date,
      row.description,
      row.product,
      row.code,
      row.entry,
      row.exit,
      row.balance ?? "",
      row.purchasePrice,
      row.salePrice,
      row.lot,
      row.expiry ?? "",
      row.reference,
      row.user,
    ]);
    const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const content = "\uFEFF" + [headers, ...rows].map((row) => row.map(escape).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `kardex-${from}-${to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
  const number = new Intl.NumberFormat("es-BO", { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat("es-BO", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/La_Paz",
  });
  const visibleProducts = (data?.products ?? []).filter((product) => {
    const term = productSearch.trim().toLocaleLowerCase();
    return !term || `${product.nombre} ${product.codigoBarras ?? ""} ${product.codigo ?? ""}`.toLocaleLowerCase().includes(term);
  });
  const selectedProduct = data?.products.find((product) => String(product.id) === productId);

  function applyPeriod(value: string) {
    setPeriod(value);
    if (value === "personalizado") return;
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());
    setTo(today);
    const [year, month, day] = today.split("-").map(Number);
    const end = new Date(Date.UTC(year, month - 1, day));
    const format = (value: Date) =>
      `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}-${String(value.getUTCDate()).padStart(2, "0")}`;
    if (value === "hoy") {
      setFrom(today);
    } else if (value === "semana") {
      end.setUTCDate(end.getUTCDate() - (end.getUTCDay() + 6) % 7);
      setFrom(format(end));
    } else if (value === "mes") {
      setFrom(`${today.slice(0, 7)}-01`);
    } else {
      setFrom(`${today.slice(0, 4)}-01-01`);
    }
  }

  return (
    <section className="flex min-h-[620px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:h-[calc(100vh-250px)] lg:min-h-[560px] lg:flex-row">
      <div className="flex w-full min-w-0 flex-1 flex-col lg:w-auto">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-900">Kardex de inventario</h2>
              <p className="mt-1 text-xs text-slate-500">Movimientos de compras, ventas y ajustes por producto.</p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span className="text-xs text-slate-500">{selectedProduct ? selectedProduct.nombre : "Todos los productos"}</span>
              <ModuleToolbar
                links={[
                  { label: "Existencias", href: "/inventario" },
                  { label: "Ingresos", href: "/inventario/ingresos" },
                  { label: "Salidas", href: "/inventario/salidas" },
                  { label: "Compras", href: "/compras" },
                  { label: "Pedidos", href: "/compras/pedidos" },
                  { label: "Proveedores", href: "/proveedores" },
                  { label: "Productos", href: "/productos" },
                ]}
                panelVisible={panelVisible}
                onTogglePanel={() => setPanelVisible((visible) => !visible)}
                collapsed={filtersCollapsed}
                onToggleCollapse={() => setFiltersCollapsed((collapsed) => !collapsed)}
                collapseLabel="filtros del Kardex"
              />
            </div>
          </div>
          <form
            className={`${filtersCollapsed ? "hidden" : "flex"} flex-wrap items-end gap-2`}
            onSubmit={(event) => { event.preventDefault(); void load(); }}
          >
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 lg:hidden">
              Producto
              <select value={productId} onChange={(event) => setProductId(event.target.value)} className="h-9 max-w-48 rounded-lg border border-slate-200 bg-white px-2 text-sm">
                <option value="">Todos</option>
                {data?.products.map((product) => (
                  <option key={product.id} value={product.id}>{product.nombre}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Período
              <select value={period} onChange={(event) => applyPeriod(event.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm">
                <option value="anio">Este año</option>
                <option value="mes">Este mes</option>
                <option value="semana">Esta semana</option>
                <option value="hoy">Hoy</option>
                <option value="personalizado">Personalizado</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Desde
              <input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPeriod("personalizado"); }} className="h-9 rounded-lg border border-slate-200 px-2 text-sm" />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Hasta
              <input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPeriod("personalizado"); }} className="h-9 rounded-lg border border-slate-200 px-2 text-sm" />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Buscar por
              <select value={field} onChange={(event) => setField(event.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm">
                <option value="todo">Todo</option>
                <option value="producto">Producto</option>
                <option value="codigo">Código</option>
                <option value="documento">Documento</option>
                <option value="lote">Lote</option>
                <option value="usuario">Usuario</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Búsqueda
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar..." className="h-9 w-36 rounded-lg border border-slate-200 px-2 text-sm" />
            </label>
            <button type="submit" className="h-9 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">Consultar</button>
            <button type="button" onClick={exportCsv} disabled={!data?.rows.length} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700 disabled:opacity-50">
              <FileDown size={15} /> Exportar
            </button>
            <button type="button" onClick={() => window.print()} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700">
              <Printer size={15} /> Imprimir
            </button>
          </form>
        </div>

        {error && <p role="alert" className="m-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
        {data && (
          <div className="grid grid-cols-2 gap-2 border-b border-slate-200 p-3 sm:grid-cols-3 xl:grid-cols-5">
            {[
              { label: "Compras", value: `${number.format(data.purchaseCount)} docs · ${number.format(data.purchaseQuantity)} u.`, detail: money.format(data.purchaseCost), color: "text-sky-700" },
              { label: "Entradas", value: `${number.format(data.entryCount)} mov. · ${number.format(data.entries)} u.`, detail: "Ingresos al inventario", color: "text-emerald-700" },
              { label: "Ventas", value: `${number.format(data.saleCount)} docs · ${number.format(data.saleQuantity)} u.`, detail: "Unidades vendidas", color: "text-amber-700" },
              { label: "Salidas", value: `${number.format(data.exitCount)} mov. · ${number.format(data.exits)} u.`, detail: "Salidas del inventario", color: "text-rose-700" },
              { label: "Variación neta", value: `${number.format(data.netChange)} u.`, detail: "Entradas menos salidas del período", color: "text-slate-900" },
            ].map((metric) => (
              <article key={metric.label} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{metric.label}</p>
                <p className={`mt-1 text-sm font-bold ${metric.color}`}>{metric.value}</p>
                <p className="mt-0.5 text-[10px] text-slate-500">{metric.detail}</p>
              </article>
            ))}
          </div>
        )}
        {loading ? (
          <p className="p-8 text-center text-sm text-slate-500">Consultando Kardex…</p>
        ) : data?.rows.length ? (
          <div className="min-w-0 flex-1 overflow-auto">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 uppercase tracking-wide text-slate-500">
                <tr>
                  {["Fecha", "Detalle", "Producto", "Entrada", "Salida", "Neto acum.", "P. unitario", "Lote / vencimiento", "Documento"].map((heading) => (
                    <th key={heading} className="whitespace-nowrap px-3 py-2.5 font-semibold">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-3 py-2 text-slate-500">{date.format(new Date(row.date))}</td>
                    <td className="px-3 py-2 font-medium">{row.description}</td>
                    <td className="px-3 py-2 font-medium text-slate-800">
                      {row.product}<span className="mt-0.5 block text-[10px] text-slate-500">{row.code}</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{row.entry ? number.format(row.entry) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-rose-700">{row.exit ? number.format(row.exit) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">{row.balance === null ? "—" : number.format(row.balance)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{row.purchasePrice ? money.format(row.purchasePrice) : "—"}</td>
                    <td className="px-3 py-2">{row.lot || "—"}{row.expiry && <span className="block text-[10px] text-slate-500">{new Date(row.expiry).toLocaleDateString("es-BO")}</span>}</td>
                    <td className="px-3 py-2">{row.reference || "—"}{row.user && <span className="block text-[10px] text-slate-500">{row.user}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : !error ? (
          <p className="flex-1 p-10 text-center text-sm text-slate-500">No hay movimientos para los filtros seleccionados.</p>
        ) : null}
        {data && (
          <footer className="flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-[11px] text-slate-600">
            <span>Movimientos: <strong className="text-slate-900">{number.format(data.total)}</strong>{data.truncated ? " (últimos 1.000)" : ""}</span>
            <span>Compras: <strong>{number.format(data.purchaseCount)}</strong></span>
            <span>Ventas: <strong>{number.format(data.saleCount)}</strong></span>
            <span>Entradas: <strong className="text-emerald-700">{number.format(data.entries)} u.</strong></span>
            <span>Salidas: <strong className="text-rose-700">{number.format(data.exits)} u.</strong></span>
          </footer>
        )}
      </div>
      <aside className={`${panelVisible ? "flex" : "hidden"} w-full shrink-0 flex-col border-t border-slate-200 bg-slate-50/70 lg:w-64 lg:border-l lg:border-t-0`}>
        <div className="border-b border-slate-200 p-3">
          <h3 className="text-sm font-semibold text-slate-800">Productos</h3>
          <input
            value={productSearch}
            onChange={(event) => setProductSearch(event.target.value)}
            placeholder="Buscar producto..."
            aria-label="Buscar producto"
            className="mt-2 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
          />
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[250px] text-left text-xs">
            <thead className="sticky top-0 bg-emerald-700 text-white">
              <tr><th className="px-3 py-2.5">Producto</th><th className="px-3 py-2.5">Código</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              <tr
                className={!productId ? "bg-emerald-50 font-semibold text-emerald-900" : "odd:bg-white even:bg-slate-50/70"}
              >
                <td className="px-3 py-2"><button type="button" onClick={() => setProductId("")} className="w-full text-left">Todos los productos</button></td>
                <td className="px-3 py-2">—</td>
              </tr>
              {visibleProducts.map((product) => (
                <tr
                  key={product.id}
                  className={productId === String(product.id) ? "bg-emerald-50 font-semibold text-emerald-900" : "odd:bg-white even:bg-slate-50/70"}
                >
                  <td className="px-3 py-2"><button type="button" onClick={() => setProductId(String(product.id))} className="w-full text-left">{product.nombre}</button></td>
                  <td className="px-3 py-2 text-slate-500">{product.codigoBarras || product.codigo || "—"}</td>
                </tr>
              ))}
              {!visibleProducts.length && <tr><td colSpan={2} className="px-3 py-8 text-center text-slate-500">No se encontraron productos.</td></tr>}
            </tbody>
          </table>
        </div>
      </aside>
    </section>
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
