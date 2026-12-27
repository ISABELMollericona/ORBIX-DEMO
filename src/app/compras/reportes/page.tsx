"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, ClipboardList, Download, FileText, Pencil, Plus, Printer, Search, Store, X } from "lucide-react";
import Link from "next/link";
import { PrintPreview, tableReportHtml } from "@/components/print-preview";
import { exportXlsx } from "@/lib/export-xlsx";
import { useTouchLayout } from "@/lib/use-touch-layout";

type ReportKind = "registro" | "informe" | "cuentas";

type Purchase = {
  id: number;
  nit: string;
  name: string;
  authorization: string;
  invoice: string;
  customs: string;
  date: string;
  status: string;
  total: number;
  ice: number;
  iehd: number;
  ipj: number;
  rates: number;
  notSubject: number;
  exempt: number;
  zeroRate: number;
  subTotal: number;
  discount: number;
  giftCard: number;
  payable: number;
  paid: number;
  balance: number;
  paymentMethod: string;
  dueDate: string;
  days: number;
  overdueDays: number;
  overdueNote: string;
  user: string;
};

type ReportResponse = {
  error?: string;
  company: string;
  branches: Array<{ id: number; nombre: string }>;
  selectedBranch: number | null;
  purchases: Purchase[];
};

type Filters = { period: string; from: string; to: string; shipping: string; column: string; term: string };

const reports: Array<{ id: ReportKind; label: string; tab: string }> = [
  { id: "registro", label: "Registro de compras", tab: "Registro de com..." },
  { id: "informe", label: "Informe de compras", tab: "Informe de com..." },
  { id: "cuentas", label: "Cuentas por pagar", tab: "Cuentas por pa..." },
];

const num = (value: number) => value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const trunc = (value: string, size: number) => (value.length > size ? `${value.slice(0, size)}...` : value);
const showDate = (value: string) => (value ? value.split("-").reverse().join("/") : "");
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());
// Fechas (inicial y final) que corresponden a «Hoy», «Esta semana» (desde el lunes) y «Este mes».
function periodRange(period: string) {
  const end = today();
  const [year, month, day] = end.split("-").map(Number);
  const pad = (value: number) => String(value).padStart(2, "0");
  if (period === "mes") return { from: `${year}-${pad(month)}-01`, to: end };
  if (period === "semana") {
    const monday = new Date(Date.UTC(year, month - 1, day));
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    return { from: monday.toISOString().slice(0, 10), to: end };
  }
  return { from: end, to: end };
}
const sum = (items: Purchase[], key: "total" | "subTotal" | "giftCard" | "discount" | "payable" | "paid" | "balance" | "ice" | "iehd" | "ipj" | "rates" | "notSubject" | "exempt" | "zeroRate") =>
  items.reduce((value, item) => value + item[key], 0);

export default function PurchaseReportsPage() {
  const [activeReport, setActiveReport] = useState<ReportKind | null>(null);
  const [openReports, setOpenReports] = useState<ReportKind[]>([]);
  const [filters, setFilters] = useState<Record<ReportKind, Filters> | null>(null);
  const [results, setResults] = useState<Partial<Record<ReportKind, Purchase[]>>>({});
  const [branches, setBranches] = useState<ReportResponse["branches"]>([]);
  const [branch, setBranch] = useState("");
  const [company, setCompany] = useState("ORBIX");
  const [menuOpen, setMenuOpen] = useState(false);
  const [preview, setPreview] = useState<{ title: string; html: string } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const touchLayout = useTouchLayout();

  useEffect(() => {
    let active = true;
    void fetch("/api/compras/reportes", { cache: "no-store" })
      .then(async (response) => (await response.json()) as ReportResponse)
      .then((result) => {
        if (!active || result.error) return;
        setBranches(result.branches);
        setCompany(result.company);
        setBranch(String(result.selectedBranch ?? "todas"));
      });
    return () => { active = false; };
  }, []);

  const load = useCallback(async (kind: ReportKind, filter: Filters, branchValue: string) => {
    const params = new URLSearchParams({ report: kind, from: filter.from, to: filter.to, shipping: filter.shipping, branch: branchValue });
    const response = await fetch(`/api/compras/reportes?${params}`, { cache: "no-store" });
    const result = (await response.json()) as ReportResponse;
    if (!response.ok) {
      window.alert(result.error || "No se pudo cargar el informe.");
      return;
    }
    setResults((current) => ({ ...current, [kind]: result.purchases }));
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    function closeMenu(event: MouseEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setMenuOpen(false);
    }
    document.addEventListener("mousedown", closeMenu);
    return () => document.removeEventListener("mousedown", closeMenu);
  }, [menuOpen]);

  function initialFilters(): Record<ReportKind, Filters> {
    const date = today();
    const base = { period: "personalizado", from: date, to: date, shipping: "Todos", column: "nit", term: "" };
    return { registro: { ...base }, informe: { ...base }, cuentas: { ...base } };
  }

  function openReport(kind: ReportKind) {
    const next = filters ?? initialFilters();
    setFilters(next);
    setOpenReports((current) => (current.includes(kind) ? current : [...current, kind]));
    setActiveReport(kind);
    setMenuOpen(false);
    void load(kind, next[kind], branch);
  }

  function openAll() {
    const next = filters ?? initialFilters();
    setFilters(next);
    setOpenReports(reports.map((report) => report.id));
    setActiveReport("cuentas");
    for (const report of reports) void load(report.id, next[report.id], branch);
  }

  function closeReport(kind: ReportKind) {
    const remaining = openReports.filter((id) => id !== kind);
    setOpenReports(remaining);
    if (activeReport === kind) setActiveReport(remaining.at(-1) ?? null);
  }

  function changeFilter(patch: Partial<Filters>, search: boolean) {
    if (!activeReport || !filters) return;
    // Elegir «Hoy / Esta semana / Este mes» pone sus fechas; cambiar una fecha a mano vuelve a «Personalizado».
    const dated: Partial<Filters> =
      patch.period && patch.period !== "personalizado"
        ? { ...patch, ...periodRange(patch.period) }
        : patch.from !== undefined || patch.to !== undefined
          ? { ...patch, period: "personalizado" }
          : patch;
    const next = { ...filters, [activeReport]: { ...filters[activeReport], ...dated } };
    setFilters(next);
    if (search) void load(activeReport, next[activeReport], branch);
  }

  function changeBranch(value: string) {
    setBranch(value);
    if (!filters) return;
    for (const kind of openReports) void load(kind, filters[kind], value);
  }

  const filter = activeReport && filters ? filters[activeReport] : null;
  const loaded = (activeReport && results[activeReport]) || [];
  const term = filter?.term.trim().toLocaleLowerCase() ?? "";
  const rows = !term ? loaded : loaded.filter((item) => {
    // En el celular no hay selector de columna: se busca en todas.
    if (touchLayout === "mobile") {
      return [item.nit, item.name, item.invoice, item.status].some((text) => text.toLocaleLowerCase().includes(term));
    }
    const value = filter?.column === "nit" ? item.nit : filter?.column === "razon" ? item.name : filter?.column === "estado" ? item.status : item.invoice;
    return value.toLocaleLowerCase().includes(term);
  });
  // Los totales salen de todo lo consultado; el Registro solo suma las compras activas.
  const totalsSource = activeReport === "registro" ? loaded.filter((item) => item.status === "ACTIVO") : loaded;

  async function exportReport() {
    if (!loaded.length) {
      window.alert("No hay datos para exportar.");
      return;
    }
    if (activeReport === "registro") {
      await exportXlsx([
        ["NIT", "Razón Social", "Cód. Autorización", "Nro Factura", "Nro. DUI/DIM", "Fecha Factura", "Importe Total", "Importe ICE", "Importe IEHD", "Importe IPJ", "Tasas", "Otr NoSuje CF", "Imp. Exentos", "Imp. TasaCero", "Sub Total"],
        ...totalsSource.map((c) => [c.nit, c.name, c.authorization, c.invoice, c.customs, c.date, c.total, c.ice, c.iehd, c.ipj, c.rates, c.notSubject, c.exempt, c.zeroRate, c.subTotal]),
      ], "registro_compras", "Registro");
    } else if (activeReport === "informe") {
      await exportXlsx([
        ["Fecha", "Estado", "Nro. Factura", "NIT", "Proveedor", "Importe", "Descuento", "Total Pagar", "Pagado", "Saldo", "Responsable"],
        ...loaded.map((c) => [c.date, c.status, c.invoice, c.nit, c.name, c.total, c.discount, c.payable, c.paid, c.balance, c.user]),
      ], `informe_compras_${today()}`, "Informe");
    } else {
      await exportXlsx([
        ["Fecha", "Nro. Factura", "NIT", "Proveedor", "Total Pagar", "Pagado", "Saldo", "Forma Pago", "Vencimiento", "Días Mora", "Observación", "Responsable"],
        ...loaded.map((c) => [c.date, c.invoice, c.nit, c.name, c.payable, c.paid, c.balance, c.paymentMethod, c.dueDate, c.overdueDays, c.overdueNote, c.user]),
      ], `cuentas_por_pagar_${today()}`, "Cuentas x Pagar");
    }
  }

  function printReport() {
    if (!loaded.length || !filter) {
      window.alert("No hay datos para imprimir.");
      return;
    }
    const html = activeReport === "informe"
      ? tableReportHtml({
          company,
          title: "INFORME DE COMPRAS",
          headers: ["Fecha", "Estado", "Nro. Factura", "NIT", "Proveedor", "Importe", "Descuento", "Total Pagar", "Pagado", "Saldo", "Responsable"],
          rows: loaded.map((c) => [showDate(c.date), c.status, c.invoice, c.nit, c.name, num(c.total), num(c.discount), num(c.payable), num(c.paid), num(c.balance), c.user]),
          summary: [
            ["Período", filter.from && filter.to ? `${filter.from} al ${filter.to}` : "Todos"],
            ["Total compras", String(loaded.length)],
            ["Importe total", `Bs ${num(sum(loaded, "total"))}`],
            ["Total saldo", `Bs ${num(sum(loaded, "balance"))}`],
          ],
        })
      : tableReportHtml({
          company,
          title: "CUENTAS POR PAGAR",
          headers: ["Fecha", "Nro. Factura", "NIT", "Proveedor", "Total Pagar", "Pagado", "Saldo", "Forma Pago", "Vencimiento", "Días Mora"],
          rows: loaded.map((c) => [showDate(c.date), c.invoice, c.nit, c.name, num(c.payable), num(c.paid), num(c.balance), c.paymentMethod, showDate(c.dueDate), c.overdueDays]),
          summary: [
            ["Total compras", String(loaded.length)],
            ["Total pagar", `Bs ${num(sum(loaded, "payable"))}`],
            ["A cuenta", `Bs ${num(sum(loaded, "paid"))}`],
            ["Saldo pendiente", `Bs ${num(sum(loaded, "balance"))}`],
          ],
        });
    setPreview({ title: activeReport === "informe" ? "INFORME DE COMPRAS" : "CUENTAS POR PAGAR", html });
  }

  const table: { headers: string[]; rows: Array<Array<string | number>> } =
    activeReport === "registro"
      ? {
          headers: ["NIT", "Razón Social", "Cód. Autorización", "Nro Factura", "Nro. DUI/DIM", "Fecha Factura", "Importe Total", "Importe ICE", "Importe IEHD", "Importe IPJ", "Tasas", "Otr NoSuje CF", "Imp. Exentos", "Imp. TasaCero", "Sub Total"],
          rows: rows.map((c) => [trunc(c.nit, 10), trunc(c.name, 12), trunc(c.authorization, 12), c.invoice, c.customs, showDate(c.date), num(c.total), num(c.ice), num(c.iehd), num(c.ipj), num(c.rates), num(c.notSubject), num(c.exempt), num(c.zeroRate), num(c.subTotal)]),
        }
      : activeReport === "informe"
        ? {
            headers: ["Fecha Factura", "Estado", "Nro. Factura", "NIT", "Nombre / Razón Social", "Importe Total", "Descuentos", "Total Pagar", "Total Pagado", "Total Saldo", "Responsable"],
            rows: rows.map((c) => [showDate(c.date), c.status, c.invoice, trunc(c.nit, 10), c.name, num(c.total), num(c.discount), num(c.payable), num(c.paid), num(c.balance), c.user]),
          }
        : {
            headers: ["Fecha Factura", "Nro Factura", "NIT", "Nombre / Razón Social", "Total Pagar", "Total Pagado", "Total Saldo", "Forma Pago", "Días", "Fecha Vencimiento", "Días Mora", "Obs. Mora", "Responsable"],
            rows: rows.map((c) => [showDate(c.date), c.invoice, trunc(c.nit, 10), c.name, num(c.payable), num(c.paid), num(c.balance), c.paymentMethod, c.days, showDate(c.dueDate), c.overdueDays, c.overdueNote, c.user]),
          };

  const registroTotals: Array<[string, number]> = ([
    ["ICE", "ice"], ["IEHD", "iehd"], ["IPJ", "ipj"], ["Tasas", "rates"], ["No Sujeto", "notSubject"], ["Exentos", "exempt"], ["Tasa Cero", "zeroRate"],
  ] as const).map(([label, key]) => [label, sum(totalsSource, key)]);
  // Base del crédito fiscal: el importe menos lo que no lo genera (impuestos, exentos, descuentos y gift card).
  const creditBase = Math.max(0, sum(totalsSource, "total") - sum(totalsSource, "discount") - sum(totalsSource, "giftCard") - registroTotals.reduce((value, [, amount]) => value + amount, 0));
  const control = "h-8 rounded border border-slate-300 bg-white px-2 text-sm";

  return (
    <div className="gc-rep flex h-[calc(100vh-130px)] min-h-[520px] flex-col gap-2">
      <label className="flex items-center gap-2 rounded border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold uppercase text-slate-600">
        <Store size={14} className="text-emerald-700" /> Ver datos de:
        <select value={branch} onChange={(event) => changeBranch(event.target.value)} className="h-7 min-w-48 rounded border border-slate-300 bg-white px-2 text-xs font-medium normal-case">
          {branches.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}
          <option value="todas">Todas (sumadas)</option>
        </select>
      </label>

      <div className="gc-rep-box flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
        <header className="flex items-center gap-2 bg-[var(--orbix-brand)] px-4 py-2 text-white">
          <FileText size={17} />
          <h1 className="text-sm font-bold uppercase tracking-wide">Reporte de compras</h1>
        </header>

        <nav className="flex items-end border-b border-slate-300 bg-slate-100 px-2 pt-1">
          <div ref={menuRef} className="relative mr-1">
            <button type="button" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)} className="flex h-8 items-center gap-1 rounded-t-md border border-b-0 border-slate-300 bg-white px-3 text-sm text-slate-700">
              Compras <ChevronDown size={14} />
            </button>
            {menuOpen && (
              <div role="menu" className="absolute left-0 top-full z-20 min-w-52 rounded-b-md border border-slate-300 bg-white py-1 shadow-lg">
                {reports.map((report) => (
                  <button key={report.id} type="button" role="menuitem" onClick={() => openReport(report.id)} className="block w-full border-b border-slate-100 px-4 py-2 text-left text-sm text-emerald-700 hover:bg-slate-50">
                    {report.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto">
            {openReports.map((id) => {
              const report = reports.find((item) => item.id === id)!;
              const isActive = activeReport === id;
              return (
                <span key={id} className={`flex h-8 shrink-0 items-center gap-1 rounded-t-md border border-b-0 px-2 text-xs ${isActive ? "border-slate-300 bg-white text-slate-800" : "border-slate-200 bg-slate-200 text-slate-500"}`}>
                  <button type="button" aria-current={isActive ? "page" : undefined} onClick={() => setActiveReport(id)} className="flex items-center gap-1 whitespace-nowrap">
                    <ClipboardList size={13} className="text-emerald-700" /> {report.tab}
                  </button>
                  <button type="button" aria-label={`Cerrar ${report.label}`} onClick={() => closeReport(id)} className="text-red-600"><X size={13} /></button>
                </span>
              );
            })}
          </div>
          <button type="button" aria-label="Abrir todas las pestañas" onClick={openAll} className="ml-1 grid h-8 w-8 place-items-center rounded-t-md border border-b-0 border-slate-300 bg-white text-slate-500">
            <ChevronDown size={14} />
          </button>
        </nav>

        {!activeReport || !filter ? (
          <div className="flex flex-1 flex-col items-center justify-center bg-slate-100 px-4 text-center text-slate-400">
            <ClipboardList size={56} strokeWidth={1.2} />
            <p className="mt-4 text-base">Selecciona un reporte del menú <strong>&quot;Compras&quot;</strong></p>
            <p className="mt-1 text-sm">Registro de compras • Informe de compras • Cuentas por pagar</p>
          </div>
        ) : (
          <>
            <div className="gc-rep-filters space-y-1.5 border-b border-slate-200 px-3 py-2">
              <div className="flex flex-wrap items-end gap-3 text-xs text-slate-600">
                <FilterField label="Periodo:">
                  <select value={filter.period} onChange={(event) => changeFilter({ period: event.target.value }, true)} className={control}>
                    <option value="personalizado">Personalizado</option>
                    <option value="hoy">Hoy</option>
                    <option value="semana">Esta semana</option>
                    <option value="mes">Este mes</option>
                  </select>
                </FilterField>
                <FilterField label="Fecha inicial:">
                  <input type="date" value={filter.from} onChange={(event) => changeFilter({ from: event.target.value }, true)} className={control} />
                </FilterField>
                <FilterField label="Fecha final:">
                  <input type="date" value={filter.to} onChange={(event) => changeFilter({ to: event.target.value }, true)} className={control} />
                </FilterField>
                <FilterField label="Estado de envío">
                  <select value={filter.shipping} onChange={(event) => changeFilter({ shipping: event.target.value }, true)} className={control}>
                    <option>Todos</option><option>Pendiente</option><option>Enviado</option>
                  </select>
                </FilterField>
                {activeReport !== "registro" && (
                  <FilterField label="Emisión:"><select className={control}><option>Todos</option></select></FilterField>
                )}
                {activeReport === "cuentas" && (
                  <button type="button" onClick={() => void load("cuentas", filter, branch)} className="inline-flex h-8 items-center gap-1.5 rounded bg-emerald-700 px-4 text-sm font-semibold text-white">
                    <Search size={14} /> Buscar
                  </button>
                )}
              </div>
              {touchLayout !== "mobile" && <p className="text-xs text-slate-400">Selecciona la columna que deseas buscar</p>}
              <div className="flex gap-1.5">
                {touchLayout !== "mobile" && (
                <select aria-label="Columna" value={filter.column} onChange={(event) => changeFilter({ column: event.target.value }, false)} className={control}>
                  <option value="nit">NIT</option>
                  <option value="razon">{activeReport === "registro" ? "Razón Social" : "Nombre/Razón Social"}</option>
                  <option value="factura">Nro Factura</option>
                  {activeReport === "informe" && <option value="estado">Estado Factura</option>}
                </select>
                )}
                <input aria-label="Buscar" placeholder="Buscar" value={filter.term} onChange={(event) => changeFilter({ term: event.target.value }, false)} className={`${control} min-w-0 flex-1`} />
              </div>
            </div>

            <div className="gc-rep-scroll min-h-0 flex-1 overflow-auto" data-loading={activeReport && !results[activeReport] ? "" : undefined}>
              <table className="spreadsheet-grid w-full border-collapse text-xs text-slate-700">
                <thead className="sticky top-0 bg-[var(--orbix-brand)] uppercase text-white">
                  <tr>{table.headers.map((header) => <th key={header} className="whitespace-nowrap border border-white/30 px-2 py-1.5">{header}</th>)}</tr>
                </thead>
                <tbody>
                  {table.rows.map((row, index) => (
                    <tr key={rows[index].id} title={rows[index].status === "ANULADO" ? "Compra anulada" : undefined} className={`hover:bg-emerald-50 ${activeReport === "registro" && rows[index].status === "ANULADO" ? "text-slate-400 line-through" : ""}`}>
                      {row.map((value, cell) => <td key={cell} data-label={touchLayout !== "desktop" ? table.headers[cell] : undefined} className="whitespace-nowrap border border-slate-200 px-2 py-1">{value}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="gc-rep-totals border-t-2 border-slate-800 px-3 py-1 text-xs uppercase">
              <div className="flex flex-wrap justify-between gap-2">
                <span>{activeReport === "registro" ? "Total facturas" : "Total compras"}: <strong>{totalsSource.length}</strong></span>
                <div className="flex flex-wrap gap-3">
                  {activeReport === "registro" && (
                    <>
                      <span><strong>Total</strong> Importe: <strong>{num(sum(totalsSource, "total"))}</strong></span>
                      {registroTotals.map(([label, value]) => <span key={label} className="text-emerald-700">{label}: <strong>{num(value)}</strong></span>)}
                      <span>Sub Total: <strong>{num(sum(totalsSource, "subTotal"))}</strong></span>
                    </>
                  )}
                  {activeReport === "informe" && (
                    <>
                      <span><strong>Total</strong> Importe: <strong>{num(sum(totalsSource, "total"))}</strong></span>
                      <span className="text-red-600">Descuento: <strong>{num(sum(totalsSource, "discount"))}</strong></span>
                    </>
                  )}
                  {activeReport !== "registro" && (
                    <>
                      <span>{activeReport === "cuentas" && <strong>Total </strong>}Total: <strong>{num(sum(totalsSource, "payable"))}</strong></span>
                      <span>A Cuenta: <strong>{num(sum(totalsSource, "paid"))}</strong></span>
                      <span>Saldo: <strong>{num(sum(totalsSource, "balance"))}</strong></span>
                    </>
                  )}
                </div>
              </div>
              {activeReport === "registro" && (
                <div className="flex justify-end gap-4 text-slate-500">
                  <span className="text-red-600">Descuentos/Bonificaciones: <strong>{num(sum(totalsSource, "discount"))}</strong></span>
                  <span className="text-emerald-700">Gift Card: <strong>{num(sum(totalsSource, "giftCard"))}</strong></span>
                  <span>Base CF: <strong>{num(creditBase)}</strong></span>
                  <span>Crédito Fiscal: <strong>{num(Math.round(creditBase * 13) / 100)}</strong></span>
                </div>
              )}
            </div>

            <div className="gc-rep-actions flex gap-2.5 border-t border-slate-200 px-3 py-2 text-sm font-semibold text-white">
              {activeReport === "registro" && (
                <Link href="/compras" className="inline-flex h-9 items-center gap-1.5 rounded bg-green-600 px-4"><Plus size={14} /> Nuevo</Link>
              )}
              {activeReport === "registro" ? (
                <button type="button" onClick={() => window.alert("Editar compra en desarrollo")} className="inline-flex h-9 items-center gap-1.5 rounded bg-slate-500 px-4"><Pencil size={14} /> Editar</button>
              ) : (
                <>
                  <button type="button" onClick={() => window.alert("Pagar en desarrollo")} className="h-9 rounded bg-amber-500 px-4">$ Pagar</button>
                  <button type="button" onClick={() => window.alert("Ver pagos en desarrollo")} className="inline-flex h-9 items-center gap-1.5 rounded bg-green-600 px-4"><Check size={14} /> Ver pagos</button>
                </>
              )}
              <button type="button" onClick={() => void exportReport()} className={`inline-flex h-9 items-center gap-1.5 rounded px-4 ${activeReport === "registro" ? "bg-cyan-600" : "bg-slate-500"}`}>
                <Download size={14} /> {activeReport === "registro" ? "Exportar" : "Exportar CSV"}
              </button>
              {activeReport !== "registro" && (
                <button type="button" onClick={printReport} className="inline-flex h-9 items-center gap-1.5 rounded bg-cyan-600 px-4"><Printer size={14} /> Imprimir</button>
              )}
              {activeReport === "registro" && (
                <label className="flex items-center gap-1 font-normal text-slate-600"><input type="checkbox" /> Exportación masiva</label>
              )}
            </div>
          </>
        )}
      </div>
      {preview && <PrintPreview title={preview.title} html={preview.html} onClose={() => setPreview(null)} />}
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex flex-col gap-0.5">{label}{children}</label>;
}
