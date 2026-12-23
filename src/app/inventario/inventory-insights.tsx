"use client";

import { PrintPreview, tableReportHtml } from "@/components/print-preview";
import { empresaActual, fetchEmpresaImpresion } from "@/lib/impresion/empresa-cliente";
import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ClipboardList, FileDown, Printer, Undo2, X } from "lucide-react";
import { BranchViewSelect } from "@/components/branch-view-select";
import { ModuleToolbar } from "@/components/module-toolbar";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { ExpiryReport, StockReport, type ReportOptions } from "./reportes/report-views";

type Branch = { id: number; nombre: string };
type KardexData = {
  branches: Branch[];
  products: Array<{ id: number; nombre: string; codigo: string | null; codigoBarras: string | null; marca: string; precioVenta: number }>;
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

type ReportKey = "general" | "es" | "caducidades" | "kardex";

const reports: [ReportKey, string][] = [
  ["general", "Inventario General"],
  ["es", "Ingresos y Salidas"],
  ["caducidades", "Caducidades"],
  ["kardex", "Kardex"],
];

// "Reportes de Inventario" de CHAVIX: menú "Inventario" que abre cada informe en una pestaña.
export function InventoryInsights() {
  const [options, setOptions] = useState<(ReportOptions & { branches: Branch[]; selectedBranchId: number | null }) | null>(null);
  const [branch, setBranch] = useState("");
  const [tabs, setTabs] = useState<ReportKey[]>([]);
  const [active, setActive] = useState<ReportKey | null>(null);
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    void fetch("/api/inventario/reportes?reporte=opciones", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar los informes.");
        if (!mounted) return;
        setOptions(result);
        setBranch(String(result.selectedBranchId ?? ""));
      })
      .catch((loadError: unknown) => {
        if (mounted) setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los informes.");
      });
    return () => {
      mounted = false;
    };
  }, []);

  function open(key: ReportKey) {
    setTabs((current) => (current.includes(key) ? current : [...current, key]));
    setActive(key);
    setMenu(false);
  }

  function close(key: ReportKey) {
    const rest = tabs.filter((item) => item !== key);
    setTabs(rest);
    if (active === key) setActive(rest.at(-1) ?? null);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-950">Reportes de Inventario</h1>
        {options && options.branches.length > 1 && <BranchViewSelect branches={options.branches} value={branch} onChange={setBranch} />}
      </div>
      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
      <div className="flex flex-wrap items-end gap-1 border-b border-slate-200">
        <div className="relative mr-2">
          <button type="button" aria-expanded={menu} onClick={() => setMenu((value) => !value)} className="inline-flex h-9 items-center gap-1 rounded-t-lg border border-b-0 border-slate-200 bg-white px-4 text-sm text-slate-700">
            Inventario <ChevronDown size={14} />
          </button>
          {menu && (
            <div className="absolute left-0 top-full z-20 min-w-56 rounded-b-lg rounded-r-lg border border-slate-200 bg-white shadow-lg">
              {reports.map(([key, label]) => (
                <button key={key} type="button" onClick={() => open(key)} className="block w-full border-b border-slate-100 px-4 py-2 text-left text-sm text-sky-700 hover:bg-slate-100">{label}</button>
              ))}
            </div>
          )}
        </div>
        {tabs.map((key) => (
          <span key={key} className={`inline-flex h-9 items-center gap-2 rounded-t-lg border border-b-0 border-slate-200 px-3 text-sm ${active === key ? "bg-emerald-700 text-white" : "bg-white text-slate-700"}`}>
            <button type="button" aria-current={active === key ? "page" : undefined} onClick={() => setActive(key)}>{reports.find(([item]) => item === key)?.[1]}</button>
            <button type="button" aria-label="Cerrar pestaña" onClick={() => close(key)}><X size={13} /></button>
          </span>
        ))}
      </div>
      {tabs.length === 0 && (
        <div className="rounded-xl bg-slate-100 px-4 py-20 text-center">
          <ClipboardList size={48} className="mx-auto text-slate-300" />
          <p className="mt-3 text-slate-500">Selecciona un reporte del menú <strong>&quot;Inventario&quot;</strong></p>
          <p className="mt-1 text-sm text-slate-400">General • Ingresos y Salidas • Por Sucursal • Caducidades • Kardex</p>
        </div>
      )}
      {options && tabs.map((key) => (
        <div key={key} hidden={active !== key}>
          {key === "kardex"
            ? <KardexView branchId={branch} onBack={() => close("kardex")} />
            : key === "caducidades"
              ? <ExpiryReport branch={branch} options={options} />
              : <StockReport kind={key} branch={branch} options={options} />}
        </div>
      ))}
    </div>
  );
}

function KardexView({ branchId, onBack }: { branchId: string; onBack: () => void }) {
  const layout = useTouchLayout();
  const touch = layout !== "desktop";
  const mobile = layout === "mobile";
  const [sheet, setSheet] = useState(false);
  const [data, setData] = useState<KardexData | null>(null);
  const [printHtml, setPrintHtml] = useState<string | null>(null);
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

  function printReport() {
    if (!data?.rows.length) return;
    const n = (value: number) => value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    void fetchEmpresaImpresion().then((emp) => setPrintHtml(tableReportHtml({
      emp: emp ?? empresaActual(), company: emp?.razonSocial ?? "ORBIX", title: "Kárdex de inventario", subtitle: `Del ${from} al ${to}`,
      headers: ["Fecha", "Descripción", "Producto", "Código", "Ingreso", "Salida", "Neto", "P. compra", "P. venta", "Lote", "Vence", "Documento", "Usuario"],
      rows: data.rows.map((row) => [row.date, row.description, row.product, row.code, n(row.entry), n(row.exit), row.balance === null ? "" : n(row.balance), n(row.purchasePrice), n(row.salePrice), row.lot, row.expiry ?? "", row.reference, row.user]),
      summary: [["Entradas", `${n(data.entries)} u.`], ["Salidas", `${n(data.exits)} u.`], ["Variación neta", `${n(data.netChange)} u.`], ["Compras", `${data.purchaseCount} docs`]],
    })));
  }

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
    <section className={`flex min-h-[620px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:h-[calc(100vh-250px)] lg:min-h-[560px] lg:flex-row ${touch ? "ge-kx" : ""}`}>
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
            {mobile && (
              <button type="button" className="ge-kx-pick" onClick={() => setSheet(true)}>
                <span>Producto</span>
                <strong>{selectedProduct ? selectedProduct.nombre : "Todos los productos"}</strong>
              </button>
            )}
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
            {!mobile && (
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
            )}
            <label className={`flex flex-col gap-1 text-xs font-medium text-slate-600 ${mobile ? "w-full" : ""}`}>
              Búsqueda
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar..." className={`h-9 ${mobile ? "w-full" : "w-36"} rounded-lg border border-slate-200 px-2 text-sm`} />
            </label>
            <button type="submit" className="h-9 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">Consultar</button>
            <button type="button" onClick={exportCsv} disabled={!data?.rows.length} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700 disabled:opacity-50">
              <FileDown size={15} /> Exportar
            </button>
            <button type="button" onClick={printReport} disabled={!data?.rows.length} className="inline-flex h-9 disabled:opacity-50 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700">
              <Printer size={15} /> Imprimir
            </button>
            <button type="button" onClick={onBack} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700">
              <Undo2 size={15} /> Regresar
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
          <div className={`min-w-0 flex-1 overflow-auto ${touch ? "ge-kx-table" : ""}`}>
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
        {mobile && !loading && data?.rows.length ? (
          <div className="ge-cards">
            {data.rows.map((row) => (
              <article key={row.id} className="ge-card">
                <header>
                  <strong>{row.product}<small>{row.code} · {row.description}</small></strong>
                  <span className="ge-badge" data-kind={row.entry ? "in" : "out"}>{row.entry ? `+${number.format(row.entry)}` : `-${number.format(row.exit)}`}</span>
                </header>
                <div className="ge-card-grid">
                  <div><span>Fecha</span><b>{date.format(new Date(row.date))}</b></div>
                  <div><span>Neto acum.</span><b>{row.balance === null ? "—" : number.format(row.balance)}</b></div>
                  <div><span>P. unitario</span><b>{row.purchasePrice ? money.format(row.purchasePrice) : "—"}</b></div>
                  <div><span>Lote / vence</span><b>{row.lot || "—"}{row.expiry ? ` · ${new Date(row.expiry).toLocaleDateString("es-BO")}` : ""}</b></div>
                  <div className="ge-wide"><span>Documento</span><b>{row.reference || "—"}{row.user ? ` · ${row.user}` : ""}</b></div>
                </div>
              </article>
            ))}
          </div>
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
              <tr><th className="px-3 py-2.5">Nombre Comercial</th><th className="px-3 py-2.5">Marca</th><th className="px-3 py-2.5 text-right">P.Venta</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              <tr
                className={!productId ? "bg-emerald-50 font-semibold text-emerald-900" : "odd:bg-white even:bg-slate-50/70"}
              >
                <td className="px-3 py-2"><button type="button" onClick={() => setProductId("")} className="w-full text-left">Todos los productos</button></td>
                <td className="px-3 py-2">—</td>
                <td className="px-3 py-2" />
              </tr>
              {visibleProducts.map((product) => (
                <tr
                  key={product.id}
                  className={productId === String(product.id) ? "bg-emerald-50 font-semibold text-emerald-900" : "odd:bg-white even:bg-slate-50/70"}
                >
                  <td className="px-3 py-2"><button type="button" onClick={() => setProductId(String(product.id))} className="w-full text-left">{product.nombre}</button></td>
                  <td className="px-3 py-2 text-slate-500">{product.marca || "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{product.precioVenta.toFixed(2)}</td>
                </tr>
              ))}
              {!visibleProducts.length && <tr><td colSpan={3} className="px-3 py-8 text-center text-slate-500">No se encontraron productos.</td></tr>}
            </tbody>
          </table>
        </div>
      </aside>
      {mobile && sheet && (
        <div className="ge-sheet-overlay" onClick={() => setSheet(false)}>
          <div className="ge-sheet" role="dialog" aria-label="Seleccionar producto" onClick={(event) => event.stopPropagation()}>
            <header>
              <h3>Producto</h3>
              <button type="button" aria-label="Cerrar" onClick={() => setSheet(false)}><X size={20} /></button>
            </header>
            <input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Buscar producto..." aria-label="Buscar producto" />
            <ul>
              <li><button type="button" data-active={!productId ? "true" : undefined} onClick={() => { setProductId(""); setSheet(false); }}>Todos los productos</button></li>
              {visibleProducts.map((product) => (
                <li key={product.id}>
                  <button type="button" data-active={productId === String(product.id) ? "true" : undefined} onClick={() => { setProductId(String(product.id)); setSheet(false); }}>
                    <span>{product.nombre}</span>
                    <small>{product.marca || "—"} · {product.precioVenta.toFixed(2)}</small>
                  </button>
                </li>
              ))}
              {!visibleProducts.length && <li className="ge-empty">No se encontraron productos.</li>}
            </ul>
          </div>
        </div>
      )}
      {printHtml && <PrintPreview title="Kárdex de inventario" html={printHtml} onClose={() => setPrintHtml(null)} />}
    </section>
  );
}
