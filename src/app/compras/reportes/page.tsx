"use client";

import { Children, useEffect, useRef, useState, type ReactNode } from "react";
import { BarChart3, ChevronDown, ClipboardList, Download, FileText } from "lucide-react";

type ReportKind = "registro" | "informe" | "cuentas-por-pagar";
type Purchase = {
  id: number;
  nroFactura: string | null;
  estado: string;
  createdAt: string;
  totalPagar: number;
  totalPagado: number;
  totalSaldo: number;
  proveedor: string;
  sucursal: string;
};
type Payable = {
  id: number;
  purchase: string;
  supplier: string;
  sucursal: string;
  date: string;
  dueDate: string | null;
  debt: number;
  paid: number;
  balance: number;
  status: string;
};
type ReportData = {
  periodDays: number;
  branches: Array<{ id: number; nombre: string }>;
  summary: { count: number; total: number; paid: number; balance: number };
  purchases: Purchase[];
  payablesSummary: { count: number; debt: number; paid: number; balance: number };
  payables: Payable[];
};

const reports: Array<{ id: ReportKind; label: string }> = [
  { id: "registro", label: "Registro de compras" },
  { id: "informe", label: "Informe de compras" },
  { id: "cuentas-por-pagar", label: "Cuentas por pagar" },
];
const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const dateFormat = new Intl.DateTimeFormat("es-BO", {
  dateStyle: "medium",
  timeZone: "America/La_Paz",
});

function formatDate(value: string | null) {
  return value ? dateFormat.format(new Date(value)) : "—";
}

export default function PurchaseReportsPage() {
  const [data, setData] = useState<ReportData | null>(null);
  const [activeReport, setActiveReport] = useState<ReportKind | null>(null);
  const [openReports, setOpenReports] = useState<ReportKind[]>([]);
  const [periodDays, setPeriodDays] = useState(90);
  const [branchId, setBranchId] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadReport() {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ days: String(periodDays) });
        if (branchId) params.set("branch", branchId);
        const response = await fetch(`/api/compras/reportes?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = await response.json() as ReportData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo cargar el informe.");
        setData(result);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(loadError instanceof Error ? loadError.message : "No se pudo cargar el informe.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadReport();
    return () => controller.abort();
  }, [periodDays, branchId]);

  useEffect(() => {
    if (!menuOpen) return;
    function closeMenu(event: MouseEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", closeMenu);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", closeMenu);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [menuOpen]);

  function openReport(report: ReportKind) {
    setActiveReport(report);
    setOpenReports((current) => current.includes(report) ? current : [...current, report]);
    setMenuOpen(false);
  }

  function exportCsv() {
    if (!data || !activeReport) return;
    let headers: string[];
    let rows: Array<Array<string | number>>;

    if (activeReport === "cuentas-por-pagar") {
      headers = ["Compra", "Proveedor", "Sucursal", "Fecha", "Vencimiento", "Deuda", "Pagado", "Saldo", "Estado"];
      rows = data.payables.map((item) => [
        item.purchase,
        item.supplier,
        item.sucursal,
        item.date.slice(0, 10),
        item.dueDate?.slice(0, 10) ?? "",
        item.debt,
        item.paid,
        item.balance,
        item.status,
      ]);
    } else {
      headers = ["Compra", "Proveedor", "Sucursal", "Fecha", "Estado", "Total", "Pagado", "Saldo"];
      rows = data.purchases.map((item) => [
        item.nroFactura ?? `#${item.id}`,
        item.proveedor,
        item.sucursal,
        item.createdAt.slice(0, 10),
        item.estado,
        item.totalPagar,
        item.totalPagado,
        item.totalSaldo,
      ]);
    }

    const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const csv = "\uFEFF" + [headers, ...rows].map((row) => row.map(escape).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = activeReport === "cuentas-por-pagar"
      ? "cuentas-por-pagar.csv"
      : `compras-${periodDays}d.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const activeLabel = reports.find((report) => report.id === activeReport)?.label;

  return (
    <div className="flex min-h-[calc(100vh-180px)] flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 bg-[var(--orbix-brand)] px-4 py-2.5 text-white">
        <div className="flex items-center gap-2">
          <FileText size={17} />
          <h1 className="text-sm font-bold uppercase tracking-wide">Reporte de compras</h1>
        </div>
        <label className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide">
          Ver datos de
          <select
            value={branchId}
            onChange={(event) => setBranchId(event.target.value)}
            className="h-8 min-w-48 rounded border border-white/50 bg-white px-2 text-xs font-medium normal-case tracking-normal text-slate-700 outline-none focus:ring-2 focus:ring-white/70"
          >
            <option value="">Todas las sucursales</option>
            {data?.branches.map((branch) => (
              <option key={branch.id} value={branch.id}>{branch.nombre}</option>
            ))}
          </select>
        </label>
      </header>

      <nav className="flex min-h-11 items-end border-b border-slate-300 bg-slate-100 px-2 pt-1">
        <div ref={menuRef} className="relative">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
            className="flex h-9 items-center gap-2 rounded-t-md border border-b-0 border-slate-300 bg-white px-3 text-sm font-medium text-slate-700"
          >
            Compras <ChevronDown size={14} />
          </button>
          {menuOpen && (
            <div role="menu" className="absolute left-0 top-full z-20 min-w-56 rounded-b-md border border-slate-300 bg-white py-1 shadow-lg">
              {reports.map((report) => (
                <button
                  key={report.id}
                  type="button"
                  role="menuitem"
                  onClick={() => openReport(report.id)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                >
                  <ClipboardList size={15} /> {report.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="ml-1 flex max-w-full overflow-x-auto">
          {openReports.map((reportId) => {
            const report = reports.find((item) => item.id === reportId);
            return (
              <button
                key={reportId}
                type="button"
                aria-current={activeReport === reportId ? "page" : undefined}
                onClick={() => setActiveReport(reportId)}
                className={`h-9 whitespace-nowrap border border-b-0 px-3 text-xs font-medium ${
                  activeReport === reportId
                    ? "border-slate-300 bg-white text-slate-900"
                    : "border-transparent bg-slate-100 text-slate-500 hover:text-slate-800"
                }`}
              >
                {report?.label}
              </button>
            );
          })}
        </div>
      </nav>

      {activeReport && (
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 bg-white px-3 py-2.5">
          {activeReport !== "cuentas-por-pagar" ? (
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Período
              <select
                value={periodDays}
                onChange={(event) => setPeriodDays(Number(event.target.value))}
                className="h-8 rounded border border-slate-300 bg-white px-2 text-sm"
              >
                <option value={30}>Últimos 30 días</option>
                <option value={90}>Últimos 90 días</option>
                <option value={180}>Últimos 180 días</option>
              </select>
            </label>
          ) : (
            <p className="pb-2 text-xs text-slate-500">Saldos pendientes de todas las fechas</p>
          )}
          <button
            type="button"
            onClick={exportCsv}
            disabled={!data || loading}
            className="ml-auto inline-flex h-8 items-center gap-1.5 rounded border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download size={14} /> Exportar CSV
          </button>
        </div>
      )}

      <main className="min-h-0 flex-1 overflow-auto bg-slate-50 p-3">
        {error && <p role="alert" className="mb-3 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
        {loading ? (
          <p className="rounded border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Cargando datos de compras…</p>
        ) : !activeReport ? (
          <div className="flex min-h-[360px] flex-col items-center justify-center px-4 text-center text-slate-400">
            <ClipboardList size={34} strokeWidth={1.5} />
            <p className="mt-4 text-xs font-medium uppercase tracking-wide">Selecciona un reporte del menú “Compras”</p>
            <p className="mt-2 text-[10px] uppercase tracking-wide">Registro de compras · Informe de compras · Cuentas por pagar</p>
          </div>
        ) : data ? (
          <section className="space-y-3">
            <div className="flex items-center gap-2 border-b border-[var(--orbix-brand-dark)] bg-[var(--orbix-brand)] px-3 py-2 text-white">
              <BarChart3 size={15} />
              <h2 className="text-xs font-bold uppercase tracking-wide">{activeLabel}</h2>
              {activeReport !== "cuentas-por-pagar" && (
                <span className="ml-auto text-[11px] font-medium normal-case">
                  Últimos {periodDays} días · Hasta 100 registros
                </span>
              )}
              {activeReport === "cuentas-por-pagar" && (
                <span className="ml-auto text-[11px] font-medium normal-case">Hasta 300 registros</span>
              )}
            </div>

            {activeReport === "informe" && (
              <Metrics
                items={[
                  { label: "Compras registradas", value: data.summary.count.toLocaleString("es-BO") },
                  { label: "Total comprado", value: money.format(data.summary.total) },
                  { label: "Total pagado", value: money.format(data.summary.paid) },
                  { label: "Saldo pendiente", value: money.format(data.summary.balance), danger: data.summary.balance > 0 },
                ]}
              />
            )}

            {activeReport === "cuentas-por-pagar" && (
              <Metrics
                items={[
                  { label: "Cuentas pendientes", value: data.payablesSummary.count.toLocaleString("es-BO") },
                  { label: "Deuda total", value: money.format(data.payablesSummary.debt) },
                  { label: "Total pagado", value: money.format(data.payablesSummary.paid) },
                  { label: "Saldo pendiente", value: money.format(data.payablesSummary.balance), danger: data.payablesSummary.balance > 0 },
                ]}
              />
            )}

            {activeReport === "cuentas-por-pagar" ? (
              <PayablesTable items={data.payables} />
            ) : (
              <PurchasesTable items={data.purchases} />
            )}
          </section>
        ) : null}
      </main>
    </div>
  );
}

function Metrics({ items }: { items: Array<{ label: string; value: string; danger?: boolean }> }) {
  return (
    <section className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((item) => (
        <article key={item.label} className="rounded border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">{item.label}</p>
          <p className={`mt-1 text-lg font-bold tabular-nums ${item.danger ? "text-rose-700" : "text-slate-950"}`}>{item.value}</p>
        </article>
      ))}
    </section>
  );
}

function PurchasesTable({ items }: { items: Purchase[] }) {
  return (
    <ReportTable
      headers={["Compra", "Proveedor", "Sucursal", "Fecha", "Estado", "Total", "Pagado", "Saldo"]}
      empty="No hay compras en el período seleccionado."
    >
      {items.map((purchase) => (
        <tr key={purchase.id} className="hover:bg-slate-50">
          <td className="px-3 py-2.5 font-medium text-slate-800">{purchase.nroFactura ?? `#${purchase.id}`}</td>
          <td className="px-3 py-2.5">{purchase.proveedor}</td>
          <td className="px-3 py-2.5">{purchase.sucursal}</td>
          <td className="whitespace-nowrap px-3 py-2.5">{formatDate(purchase.createdAt)}</td>
          <td className="px-3 py-2.5">{purchase.estado}</td>
          <td className="px-3 py-2.5 text-right tabular-nums">{money.format(purchase.totalPagar)}</td>
          <td className="px-3 py-2.5 text-right tabular-nums">{money.format(purchase.totalPagado)}</td>
          <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{money.format(purchase.totalSaldo)}</td>
        </tr>
      ))}
    </ReportTable>
  );
}

function PayablesTable({ items }: { items: Payable[] }) {
  return (
    <ReportTable
      headers={["Compra", "Proveedor", "Sucursal", "Fecha", "Vencimiento", "Deuda", "Pagado", "Saldo", "Estado"]}
      empty="No hay cuentas por pagar pendientes."
    >
      {items.map((item) => (
        <tr key={item.id} className="hover:bg-slate-50">
          <td className="px-3 py-2.5 font-medium text-slate-800">{item.purchase}</td>
          <td className="px-3 py-2.5">{item.supplier}</td>
          <td className="px-3 py-2.5">{item.sucursal}</td>
          <td className="whitespace-nowrap px-3 py-2.5">{formatDate(item.date)}</td>
          <td className="whitespace-nowrap px-3 py-2.5">{formatDate(item.dueDate)}</td>
          <td className="px-3 py-2.5 text-right tabular-nums">{money.format(item.debt)}</td>
          <td className="px-3 py-2.5 text-right tabular-nums">{money.format(item.paid)}</td>
          <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{money.format(item.balance)}</td>
          <td className="px-3 py-2.5">{item.status}</td>
        </tr>
      ))}
    </ReportTable>
  );
}

function ReportTable({ headers, empty, children }: { headers: string[]; empty: string; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded border border-slate-300 bg-white">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] text-left text-xs text-slate-600">
          <thead className="bg-[var(--orbix-brand)] text-[10px] uppercase tracking-wide text-white">
            <tr>{headers.map((header) => <th key={header} className="px-3 py-2.5 font-semibold">{header}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">{children}</tbody>
        </table>
      </div>
      {Children.count(children) === 0 && <p className="py-10 text-center text-sm text-slate-500">{empty}</p>}
    </div>
  );
}
