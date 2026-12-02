"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { BarChart3, Box, ChevronDown, FileText, ShoppingBag, Truck, Users, X } from "lucide-react";

type Branch = { id: number; nombre: string };
type SalesDetail = {
  id: number;
  codigo: string | null;
  nombre: string;
  presentacion: string | null;
  marca: string;
  cantidad: number;
  precioUnitario: number;
  totalVenta: number;
  descuentoPorcentaje: number;
  descuentoMonto: number;
  total: number;
};
type ReportData = {
  branches: Branch[];
  sales: {
    count: number;
    total: number;
    invoices: Array<{
      id: number;
      numeroFactura: string | null;
      fecha: string;
      nombreCliente: string | null;
      nitCi: string | null;
      metodoPago: string;
      estado: string;
      montoTotal: number;
      responsable: string;
      detalles: SalesDetail[];
    }>;
  };
  purchases: { count: number; total: number; paid: number; balance: number; records: Array<{ id: number; nroFactura: string | null; createdAt: string; razonSocial: string | null; estado: string; totalPagar: number; totalPagado: number; totalSaldo: number }> };
  inventory: { products: number; units: number; costValue: number; lowStock: number; outOfStock: number; rows: Array<{ id: number; nombre: string; codigo: string | null; units: number; minimum: number; costValue: number; state: string }> };
  receivables: { count: number; debt: number; paid: number; balance: number; rows: Array<{ id: number; invoice: string; customer: string; date: string; debt: number; paid: number; balance: number; dueDate: string | null; status: string }> };
  payables: { count: number; debt: number; paid: number; balance: number; rows: Array<{ id: number; purchase: string; supplier: string; date: string; debt: number; paid: number; balance: number; dueDate: string | null; status: string }> };
};

const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const quantity = new Intl.NumberFormat("es-BO", { maximumFractionDigits: 2 });
const moduleOptions = [
  { id: "ventas", label: "Ventas", icon: BarChart3 },
  { id: "compras", label: "Compras", icon: ShoppingBag },
  { id: "inventario", label: "Inventario", icon: Box },
  { id: "cuentas-cobrar", label: "Cuentas por cobrar", icon: Users },
  { id: "cuentas-pagar", label: "Cuentas por pagar", icon: Truck },
] as const;

function getBoliviaDateValue(daysAgo = 0) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/La_Paz",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "0";
  const date = new Date(Date.UTC(Number(value("year")), Number(value("month")) - 1, Number(value("day"))));
  date.setUTCDate(date.getUTCDate() - daysAgo);
  return date.toISOString().slice(0, 10);
}

export default function ReportsCenterPage() {
  const [data, setData] = useState<ReportData | null>(null);
  const [active, setActive] = useState("ventas");
  const [openTabs, setOpenTabs] = useState(["ventas"]);
  const [activeSalesReport, setActiveSalesReport] = useState<"general" | "detallado" | null>("detallado");
  const [openSalesReports, setOpenSalesReports] = useState<Array<"general" | "detallado">>(["general", "detallado"]);
  const [branch, setBranch] = useState("");
  const [from, setFrom] = useState(() => getBoliviaDateValue(90));
  const [to, setTo] = useState(() => getBoliviaDateValue());
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (branch) params.set("branch", branch);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (search) params.set("search", search);
    try {
      const response = await fetch(`/api/reportes?${params.toString()}`, { cache: "no-store" });
      const result = await response.json() as ReportData & { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo cargar el informe.");
      setData(result);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudo cargar el informe.");
    } finally {
      setLoading(false);
    }
  }, [branch, from, to, search]);

  useEffect(() => {
    const timeout = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timeout);
  }, [load]);

  function openTab(id: string) {
    setActive(id);
    setOpenTabs((current) => current.includes(id) ? current : [...current, id]);
    if (id === "ventas") {
      setOpenSalesReports((current) => current.length ? current : ["general", "detallado"]);
      setActiveSalesReport((current) => current ?? "detallado");
    }
    setMenuOpen(false);
  }

  function closeSalesReport(id: "general" | "detallado") {
    const remaining = openSalesReports.filter((report) => report !== id);
    setOpenSalesReports(remaining);
    if (activeSalesReport === id) setActiveSalesReport(remaining[0] ?? null);
  }

  function exportCsv() {
    if (!data) return;
    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];
    if (active === "ventas") {
      if (activeSalesReport === "detallado") {
        headers = ["ID", "Fecha factura", "NIT", "Código", "Nombre comercial", "Presentación", "Marca", "Cantidad", "Precio venta", "Total venta", "Descuento %", "Descuento monto", "Total", "Responsable ventas"];
        rows = data.sales.invoices.flatMap((invoice) => invoice.detalles.map((detail) => [
          invoice.id,
          invoice.fecha.slice(0, 10),
          invoice.nitCi ?? "",
          detail.codigo ?? "",
          detail.nombre,
          detail.presentacion ?? "",
          detail.marca,
          detail.cantidad,
          detail.precioUnitario,
          detail.totalVenta,
          detail.descuentoPorcentaje,
          detail.descuentoMonto,
          detail.total,
          invoice.responsable,
        ]));
      } else {
        headers = ["Factura", "Fecha", "Cliente", "NIT", "Método", "Estado", "Total", "Responsable"];
        rows = data.sales.invoices.map((row) => [
          row.numeroFactura ?? String(row.id),
          row.fecha.slice(0, 10),
          row.nombreCliente ?? "Cliente general",
          row.nitCi ?? "",
          row.metodoPago,
          row.estado,
          row.montoTotal,
          row.responsable,
        ]);
      }
    } else if (active === "compras") {
      headers = ["Compra", "Fecha", "Proveedor", "Estado", "Total", "Pagado", "Saldo"];
      rows = data.purchases.records.map((row) => [row.nroFactura ?? String(row.id), row.createdAt.slice(0, 10), row.razonSocial ?? "Proveedor no disponible", row.estado, row.totalPagar, row.totalPagado, row.totalSaldo]);
    } else if (active === "inventario") {
      headers = ["Producto", "Código", "Existencia", "Mínimo", "Valor costo", "Estado"];
      rows = data.inventory.rows.map((row) => [row.nombre, row.codigo ?? "", row.units, row.minimum, row.costValue, row.state]);
    } else if (active === "cuentas-cobrar") {
      headers = ["Factura", "Cliente", "Fecha", "Deuda", "Pagado", "Saldo", "Estado"];
      rows = data.receivables.rows.map((row) => [row.invoice, row.customer, row.date.slice(0, 10), row.debt, row.paid, row.balance, row.status]);
    } else {
      headers = ["Compra", "Proveedor", "Fecha", "Deuda", "Pagado", "Saldo", "Estado"];
      rows = data.payables.rows.map((row) => [row.purchase, row.supplier, row.date.slice(0, 10), row.debt, row.paid, row.balance, row.status]);
    }
    const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const csv = "\uFEFF" + [headers, ...rows].map((row) => row.map(escape).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = active === "ventas"
      ? `orbix-ventas-${activeSalesReport ?? "informe"}.csv`
      : `orbix-${active}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="flex min-h-[calc(100vh-180px)] flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
      <header className="flex items-center gap-2 bg-[var(--orbix-brand)] px-4 py-2.5 text-white">
        <FileText size={18} />
        <h1 className="text-sm font-semibold uppercase">{active === "ventas" ? "Reporte de ventas" : "Informes y reportes"}</h1>
      </header>
      <div className="flex items-end border-b border-slate-300 bg-slate-100 px-2 pt-1">
        <div className="relative">
          <button type="button" onClick={() => setMenuOpen((value) => !value)} className="flex h-9 items-center gap-2 rounded-t-md border border-b-0 border-slate-300 bg-white px-3 text-sm font-medium text-slate-700">
            {moduleOptions.find((option) => option.id === active)?.label ?? "Reportes"} <ChevronDown size={14} />
          </button>
          {menuOpen && (
            <div className="absolute left-0 top-full z-20 min-w-56 rounded-b-md border border-slate-300 bg-white py-1 shadow-lg">
              {moduleOptions.map(({ id, label, icon: Icon }) => (
                <button key={id} type="button" onClick={() => openTab(id)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">
                  <Icon size={15} /> {label}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="ml-1 flex max-w-full overflow-x-auto">
          {active === "ventas"
            ? openSalesReports.map((report) => (
                <div key={report} className={`flex h-9 shrink-0 items-center border border-b-0 ${activeSalesReport === report ? "border-slate-300 bg-white" : "border-transparent bg-slate-100"}`}>
                  <button
                    type="button"
                    aria-current={activeSalesReport === report ? "page" : undefined}
                    onClick={() => setActiveSalesReport(report)}
                    className={`h-full whitespace-nowrap px-3 text-[11px] font-semibold uppercase ${activeSalesReport === report ? "text-slate-900" : "text-slate-500 hover:text-slate-800"}`}
                  >
                    Informe {report}
                  </button>
                  <button
                    type="button"
                    aria-label={`Cerrar informe ${report}`}
                    onClick={() => closeSalesReport(report)}
                    className="mr-1 rounded p-0.5 text-rose-600 hover:bg-rose-50"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))
            : openTabs.map((tab) => {
                const option = moduleOptions.find((item) => item.id === tab);
                return (
                  <button key={tab} type="button" onClick={() => setActive(tab)} className={`h-9 whitespace-nowrap border border-b-0 px-3 text-xs font-medium ${active === tab ? "border-slate-300 bg-white text-slate-900" : "border-transparent bg-slate-100 text-slate-500"}`}>
                    {option?.label}
                  </button>
                );
              })}
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 bg-white px-3 py-2.5">
        <Filter label="Sucursal">
          <select value={branch} onChange={(event) => setBranch(event.target.value)} className="h-8 min-w-44 rounded border border-slate-300 px-2 text-sm">
            <option value="">Todas las sucursales</option>
            {data?.branches.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}
          </select>
        </Filter>
        <Filter label="Fecha inicial"><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="h-8 rounded border border-slate-300 px-2 text-sm" /></Filter>
        <Filter label="Fecha final"><input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="h-8 rounded border border-slate-300 px-2 text-sm" /></Filter>
        <Filter label="Buscar">
          <div className="flex gap-1">
            <input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void load(); }} placeholder={active === "ventas" ? "Factura/Cliente..." : "Producto, factura, cliente..."} className="h-8 w-52 rounded border border-slate-300 px-2 text-sm" />
            <button type="button" onClick={() => void load()} className="h-8 rounded bg-slate-700 px-3 text-xs font-semibold text-white">Buscar</button>
          </div>
        </Filter>
        <button type="button" onClick={exportCsv} disabled={!data || (active === "ventas" && !activeSalesReport)} className="ml-auto h-8 rounded border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Exportar CSV</button>
      </div>

      <main className="min-h-0 flex-1 overflow-auto bg-slate-50 p-3">
        {error && <p role="alert" className="mb-3 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
        {loading ? (
          <p className="rounded border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Calculando informe…</p>
        ) : data && (
          <>
            {active === "ventas" && activeSalesReport && <SalesReport data={data.sales} view={activeSalesReport} />}
            {active === "ventas" && !activeSalesReport && (
              <p className="rounded border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Selecciona “Ventas” en el menú para volver a abrir sus informes.
              </p>
            )}
            {active === "compras" && <PurchasesReport data={data.purchases} />}
            {active === "inventario" && <InventoryReport data={data.inventory} />}
            {active === "cuentas-cobrar" && <ReceivablesReport data={data.receivables} />}
            {active === "cuentas-pagar" && <PayablesReport data={data.payables} />}
          </>
        )}
      </main>
    </div>
  );
}

function Filter({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">{label}{children}</label>;
}

function Metrics({ items }: { items: Array<{ label: string; value: string; danger?: boolean }> }) {
  return (
    <section className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((item) => (
        <article key={item.label} className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
          <p className="text-xs text-slate-500">{item.label}</p>
          <p className={`mt-1 text-xl font-bold ${item.danger ? "text-rose-700" : "text-slate-950"}`}>{item.value}</p>
        </article>
      ))}
    </section>
  );
}

function Table({ headers, rows, empty, dense = false }: { headers: string[]; rows: ReactNode[]; empty: string; dense?: boolean }) {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="overflow-x-auto">
        <table className={`w-full text-left ${dense ? "min-w-[1550px] text-[10px]" : "min-w-[760px] text-sm"}`}>
          <thead className={dense ? "bg-[var(--orbix-brand)] text-[9px] uppercase tracking-wide text-white" : "bg-slate-100 text-xs uppercase text-slate-600"}>
            <tr>{headers.map((header) => <th key={header} className={`${dense ? "px-1.5 py-2" : "px-3 py-2.5"} font-semibold`}>{header}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">{rows}</tbody>
        </table>
      </div>
      {rows.length === 0 && <p className="py-10 text-center text-sm text-slate-500">{empty}</p>}
    </div>
  );
}

function SalesReport({ data, view }: { data: ReportData["sales"]; view: "general" | "detallado" }) {
  if (view === "detallado") {
    return (
      <Table
        dense
        headers={["ID", "Fecha factura", "NIT", "Código", "Nombre comercial", "Presentación", "Marca", "Cantidad", "P. venta", "Total venta", "Desc. %", "Desc. monto", "Total", "Responsable ventas"]}
        empty="No hay detalle de ventas en el período seleccionado."
        rows={data.invoices.flatMap((invoice) => invoice.detalles.map((detail) => (
          <tr key={`${invoice.id}-${detail.id}`} className="hover:bg-slate-50">
            <td className="whitespace-nowrap px-1.5 py-2">{invoice.id}</td>
            <td className="whitespace-nowrap px-1.5 py-2">{invoice.fecha.slice(0, 10)}</td>
            <td className="whitespace-nowrap px-1.5 py-2">{invoice.nitCi ?? "—"}</td>
            <td className="whitespace-nowrap px-1.5 py-2">{detail.codigo ?? "—"}</td>
            <td className="max-w-56 truncate px-1.5 py-2 font-medium text-slate-800" title={detail.nombre}>{detail.nombre}</td>
            <td className="max-w-36 truncate px-1.5 py-2" title={detail.presentacion ?? ""}>{detail.presentacion ?? "—"}</td>
            <td className="max-w-28 truncate px-1.5 py-2" title={detail.marca}>{detail.marca || "—"}</td>
            <td className="whitespace-nowrap px-1.5 py-2 text-right tabular-nums">{quantity.format(detail.cantidad)}</td>
            <td className="whitespace-nowrap px-1.5 py-2 text-right tabular-nums">{money.format(detail.precioUnitario)}</td>
            <td className="whitespace-nowrap px-1.5 py-2 text-right tabular-nums">{money.format(detail.totalVenta)}</td>
            <td className="whitespace-nowrap px-1.5 py-2 text-right tabular-nums">{detail.descuentoPorcentaje.toFixed(2)}</td>
            <td className="whitespace-nowrap px-1.5 py-2 text-right tabular-nums">{money.format(detail.descuentoMonto)}</td>
            <td className="whitespace-nowrap px-1.5 py-2 text-right font-semibold tabular-nums">{money.format(detail.total)}</td>
            <td className="whitespace-nowrap px-1.5 py-2">{invoice.responsable}</td>
          </tr>
        )))}
      />
    );
  }

  return (
    <>
      <Metrics items={[
        { label: "Ventas registradas", value: quantity.format(data.count) },
        { label: "Total vendido", value: money.format(data.total) },
      ]} />
      <Table
        headers={["Factura", "Fecha", "NIT", "Cliente", "Método", "Total", "Estado", "Responsable"]}
        empty="No hay ventas en el período."
        rows={data.invoices.map((row) => (
          <tr key={row.id}>
            <td className="px-3 py-3 font-medium">#{row.numeroFactura ?? row.id}</td>
            <td className="px-3 py-3">{row.fecha.slice(0, 10)}</td>
            <td className="px-3 py-3">{row.nitCi ?? "—"}</td>
            <td className="px-3 py-3">{row.nombreCliente ?? "Cliente general"}</td>
            <td className="px-3 py-3">{row.metodoPago}</td>
            <td className="px-3 py-3 text-right font-semibold">{money.format(row.montoTotal)}</td>
            <td className="px-3 py-3">{row.estado}</td>
            <td className="px-3 py-3">{row.responsable}</td>
          </tr>
        ))}
      />
    </>
  );
}

function PurchasesReport({ data }: { data: ReportData["purchases"] }) {
  return (
    <>
      <Metrics items={[{ label: "Compras", value: quantity.format(data.count) }, { label: "Total comprado", value: money.format(data.total) }, { label: "Pagado", value: money.format(data.paid) }, { label: "Saldo", value: money.format(data.balance), danger: data.balance > 0 }]} />
      <Table headers={["Compra", "Fecha", "Proveedor", "Estado", "Total", "Pagado", "Saldo"]} empty="No hay compras en el período." rows={data.records.map((row) => (
        <tr key={row.id}>
          <td className="px-3 py-3 font-medium">#{row.nroFactura ?? row.id}</td>
          <td className="px-3 py-3">{row.createdAt.slice(0, 10)}</td>
          <td className="px-3 py-3">{row.razonSocial ?? "Proveedor no disponible"}</td>
          <td className="px-3 py-3">{row.estado}</td>
          <td className="px-3 py-3 text-right">{money.format(row.totalPagar)}</td>
          <td className="px-3 py-3 text-right">{money.format(row.totalPagado)}</td>
          <td className="px-3 py-3 text-right font-semibold">{money.format(row.totalSaldo)}</td>
        </tr>
      ))} />
    </>
  );
}

function InventoryReport({ data }: { data: ReportData["inventory"] }) {
  return (
    <>
      <Metrics items={[{ label: "Productos", value: quantity.format(data.products) }, { label: "Unidades", value: quantity.format(data.units) }, { label: "Valor a costo", value: money.format(data.costValue) }, { label: "Sin stock", value: quantity.format(data.outOfStock), danger: data.outOfStock > 0 }]} />
      <Table headers={["Producto", "Código", "Existencia", "Mínimo", "Valor costo", "Estado"]} empty="No hay productos con control de inventario." rows={data.rows.map((row) => (
        <tr key={row.id}>
          <td className="px-3 py-3 font-medium">{row.nombre}</td>
          <td className="px-3 py-3">{row.codigo ?? "Sin código"}</td>
          <td className="px-3 py-3 text-right">{quantity.format(row.units)}</td>
          <td className="px-3 py-3 text-right">{quantity.format(row.minimum)}</td>
          <td className="px-3 py-3 text-right">{money.format(row.costValue)}</td>
          <td className="px-3 py-3">{row.state === "SIN_STOCK" ? "Sin stock" : row.state === "BAJO" ? "Stock bajo" : "Normal"}</td>
        </tr>
      ))} />
    </>
  );
}

function ReceivablesReport({ data }: { data: ReportData["receivables"] }) {
  return (
    <>
      <Metrics items={[{ label: "Cuentas", value: quantity.format(data.count) }, { label: "Deuda", value: money.format(data.debt) }, { label: "Pagado", value: money.format(data.paid) }, { label: "Saldo pendiente", value: money.format(data.balance), danger: data.balance > 0 }]} />
      <Table headers={["Factura", "Cliente", "Fecha", "Deuda", "Pagado", "Saldo", "Estado"]} empty="No hay cuentas por cobrar pendientes." rows={data.rows.map((row) => (
        <tr key={row.id}>
          <td className="px-3 py-3 font-medium">{row.invoice}</td>
          <td className="px-3 py-3">{row.customer}</td>
          <td className="px-3 py-3">{row.date.slice(0, 10)}</td>
          <td className="px-3 py-3 text-right">{money.format(row.debt)}</td>
          <td className="px-3 py-3 text-right">{money.format(row.paid)}</td>
          <td className="px-3 py-3 text-right font-semibold">{money.format(row.balance)}</td>
          <td className="px-3 py-3">{row.status}</td>
        </tr>
      ))} />
    </>
  );
}

function PayablesReport({ data }: { data: ReportData["payables"] }) {
  return (
    <>
      <Metrics items={[{ label: "Cuentas", value: quantity.format(data.count) }, { label: "Deuda", value: money.format(data.debt) }, { label: "Pagado", value: money.format(data.paid) }, { label: "Saldo pendiente", value: money.format(data.balance), danger: data.balance > 0 }]} />
      <Table headers={["Compra", "Proveedor", "Fecha", "Deuda", "Pagado", "Saldo", "Estado"]} empty="No hay cuentas por pagar pendientes." rows={data.rows.map((row) => (
        <tr key={row.id}>
          <td className="px-3 py-3 font-medium">{row.purchase}</td>
          <td className="px-3 py-3">{row.supplier}</td>
          <td className="px-3 py-3">{row.date.slice(0, 10)}</td>
          <td className="px-3 py-3 text-right">{money.format(row.debt)}</td>
          <td className="px-3 py-3 text-right">{money.format(row.paid)}</td>
          <td className="px-3 py-3 text-right font-semibold">{money.format(row.balance)}</td>
          <td className="px-3 py-3">{row.status}</td>
        </tr>
      ))} />
    </>
  );
}
