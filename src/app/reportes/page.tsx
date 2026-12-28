"use client";

import { PrintPreview } from "@/components/print-preview";
import { empresaActual, fetchEmpresaImpresion } from "@/lib/impresion/empresa-cliente";
import { datosHtml, f2, informeCartaHtml, notaHtml, totalesHtml, fechaBo } from "@/lib/impresion/informe-carta";
import { useEffect, useState, type ReactNode } from "react";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { stackLabels } from "@/app/reportes/stack-labels";
import { BotonesExportar, leerTablas, type Informe } from "@/components/exportar";
import { Banknote, ChevronDown, FileText, LineChart, List, ReceiptText, Trophy, X } from "lucide-react";

const reports = [
  { id: "registro-siat", label: "Registro de ventas (SIAT)", icon: ReceiptText },
  { id: "informe-general", label: "Informe de ventas", icon: LineChart },
  { id: "informe-detalle", label: "Informe de ventas al detalle", icon: List },
  { id: "record-ventas", label: "Récord de ventas", icon: Trophy },
  { id: "arqueo-cierre", label: "arqueo/cierre de caja", icon: Banknote },
  { id: "nota-debito-credito", label: "Nota débito/crédito", icon: FileText },
] as const;
type ReportId = (typeof reports)[number]["id"];

type Line = {
  id: number;
  codigo: string | null;
  nombre: string;
  presentacion: string | null;
  marca: string | null;
  cantidad: number;
  precio: number;
  totalVenta: number;
  descuentoPorcentaje: number;
  descuentoMonto: number;
  total: number;
};
type Invoice = {
  id: number;
  numeroFactura: string;
  fecha: string;
  estado: string;
  nit: string | null;
  nombre: string | null;
  total: number;
  descuento: number;
  responsable: string;
  detalles: Line[];
};
type CashRow = {
  id: number;
  usuario: string;
  fechaApertura: string;
  fechaCierre: string | null;
  descuento: number;
  ventaContado: number;
  ingresos: number;
  declarado: number;
  diferencia: number;
  observacion: string | null;
};
type NoteRow = {
  id: number;
  tipo: string;
  nroNota: string | null;
  nit: string | null;
  nombre: string | null;
  fechaNota: string | null;
  total: number;
  fechaFactura: string | null;
  facturaNo: string | null;
  totalOriginal: number;
  estado: string;
};
type ReportData = {
  informe: ReportId;
  branches: { id: number; nombre: string }[];
  rows?: unknown[];
  utilidadPorcentaje?: number;
  products?: { nombre: string; cantidad: number; monto: number }[];
  customers?: { nombre: string; nit: string; compras: number; monto: number }[];
  days?: { fecha: string; facturas: number; monto: number }[];
};
type Filters = { from: string; to: string; search: string; branch: string; estado: string; periodo: string };

const day = (value: string | null) => (value ? new Date(value).toLocaleDateString("es-BO", { timeZone: "America/La_Paz" }) : "-");
const hour = (value: string | null) => (value ? new Date(value).toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit", timeZone: "America/La_Paz" }) : "");
const sum = <T,>(rows: T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0).toFixed(2);

function boliviaDate(daysAgo = 0) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date(Date.now() - daysAgo * 86_400_000));
}

function periodRange(periodo: string): { from: string; to: string } | null {
  const today = boliviaDate();
  if (periodo === "hoy") return { from: today, to: today };
  if (periodo === "semana") return { from: boliviaDate((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7), to: today };
  if (periodo === "mes") return { from: `${today.slice(0, 8)}01`, to: today };
  return null;
}

export default function SalesReportsPage() {
  const [openTabs, setOpenTabs] = useState<ReportId[]>([]);
  const [active, setActive] = useState<ReportId | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [filters, setFilters] = useState<Filters>(() => ({ from: boliviaDate(90), to: boliviaDate(), search: "", branch: "", estado: "", periodo: "personalizado" }));
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [printing, setPrinting] = useState<CashRow | null>(null);
  const [cashHtml, setCashHtml] = useState<string | null>(null);
  const touch = useTouchLayout() !== "desktop";

  useEffect(() => {
    if (!active) return;
    let current = true;
    const timeout = window.setTimeout(() => {
      setLoading(true);
      setError("");
      const query = new URLSearchParams({ informe: active, from: filters.from, to: filters.to, search: filters.search, branch: filters.branch, estado: filters.estado });
      void fetch(`/api/reportes/ventas?${query}`, { cache: "no-store" })
        .then(async (response) => {
          const result = await response.json() as ReportData & { error?: string };
          if (!response.ok) throw new Error(result.error || "No se pudo cargar el informe.");
          if (current) setData({ ...result, informe: active });
        })
        .catch((loadError: unknown) => {
          if (current) setError(loadError instanceof Error ? loadError.message : "No se pudo cargar el informe.");
        })
        .finally(() => { if (current) setLoading(false); });
    }, 250);
    return () => { current = false; window.clearTimeout(timeout); };
  }, [active, filters]);

  useEffect(() => {
    if (!printing) return;
    let current = true;
    void fetchEmpresaImpresion().then((emp) => {
      if (!current) return;
      setCashHtml(informeCartaHtml({
        emp: emp ?? empresaActual(), titulo: "ARQUEO / CIERRE DE CAJA", identificacion: [["ARQUEO N°:", String(printing.id)]],
        cuerpo: [
          datosHtml({
            izq: [["USUARIO/RESP. VENTAS:", printing.usuario], ["FECHA APERTURA:", `${day(printing.fechaApertura)} ${hour(printing.fechaApertura)}`], ["FECHA CIERRE:", `${day(printing.fechaCierre)} ${hour(printing.fechaCierre)}`]],
            der: [["IMPRESO:", fechaBo(new Date())]],
          }),
          totalesHtml([
            ["TOTAL DESCUENTO", "Bs. " + f2(printing.descuento)], ["VENTA CONTADO", "Bs. " + f2(printing.ventaContado)], ["TOTAL INGRESOS", "Bs. " + f2(printing.ingresos)],
            ["TOTAL DECLARADO", "Bs. " + f2(printing.declarado)], ["DIFERENCIA", "Bs. " + f2(printing.diferencia), { grande: true }],
          ]),
          notaHtml(printing.observacion || "-", "Observación:"),
        ],
      }));
      setPrinting(null);
    });
    return () => { current = false; };
  }, [printing]);

  function openTab(id: ReportId) {
    setOpenTabs((current) => (current.includes(id) ? current : [...current, id]));
    setActive(id);
    setMenuOpen(false);
  }

  function closeTab(id: ReportId) {
    const remaining = openTabs.filter((tab) => tab !== id);
    setOpenTabs(remaining);
    if (active === id) setActive(remaining[remaining.length - 1] ?? null);
  }

  function update(changes: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...changes }));
  }

  const ready = data !== null && data.informe === active;

  // Lo que se exporta es el informe en pantalla: las mismas filas, filtros y totales.
  function informe(): Informe {
    const container = document.getElementById("sales-report");
    const totals = [...(container?.querySelectorAll("[data-total]") ?? [])].map((item): [string, string] => {
      const [label, ...value] = (item.textContent ?? "").split(":");
      return [label, value.join(":").trim()];
    });
    return {
      title: reports.find((report) => report.id === active)!.label.toUpperCase(),
      tables: leerTablas(container),
      summary: [
        ["Período", `${filters.from.split("-").reverse().join("/")} al ${filters.to.split("-").reverse().join("/")}`],
        ["Sucursal", data?.branches.find((branch) => String(branch.id) === filters.branch)?.nombre ?? "Todas"],
        ...(filters.search ? [["Búsqueda", filters.search] as [string, string]] : []),
        ...(filters.estado && active === "arqueo-cierre" ? [["Estado", filters.estado] as [string, string]] : []),
        ...totals.filter(([, value]) => value),
      ],
    };
  }

  const input = "h-8 rounded border border-slate-300 bg-white px-2 text-sm";

  return (
    <>
      <div className="flex min-h-[calc(100vh-180px)] flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm ga-root ga-report-root">
        <header className="flex items-center gap-2 bg-[var(--orbix-brand)] px-4 py-2.5 text-white">
          <FileText size={18} />
          <h1 className="text-sm font-semibold">Reporte de ventas</h1>
        </header>
        {touch && (
          <div className="ga-report-picker">
            <label>
              Tipo de informe
              <select aria-label="Tipo de informe" value={active ?? ""} onChange={(event) => { if (event.target.value) openTab(event.target.value as ReportId); }}>
                <option value="">Selecciona un informe…</option>
                {reports.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
          </div>
        )}
        <div className="flex items-end border-b border-slate-300 bg-slate-100 px-2 pt-1 ga-tabs-row">
          <div className="relative">
            <button type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)} className="flex h-9 items-center gap-2 rounded-t-md border border-b-0 border-slate-300 bg-white px-3 text-sm font-medium text-slate-700">
              <ChevronDown size={14} /> Ventas
            </button>
            {menuOpen && (
              <div role="menu" className="absolute left-0 top-full z-20 min-w-60 rounded-b-md border border-slate-300 bg-white py-1 shadow-lg">
                {reports.map(({ id, label, icon: Icon }) => (
                  <button key={id} type="button" role="menuitem" onClick={() => openTab(id)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">
                    <Icon size={15} /> {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="ml-1 flex min-w-0 flex-1 overflow-x-auto">
            {openTabs.map((id) => {
              const label = reports.find((report) => report.id === id)!.label;
              return (
                <div key={id} className={`flex h-9 shrink-0 items-center border border-b-0 ${active === id ? "border-slate-300 bg-white" : "border-transparent"}`}>
                  <button type="button" aria-current={active === id ? "page" : undefined} onClick={() => setActive(id)} className={`h-full whitespace-nowrap px-3 text-[11px] font-semibold uppercase ${active === id ? "text-slate-900" : "text-slate-500"}`}>{label}</button>
                  <button type="button" aria-label={`Cerrar ${label}`} onClick={() => closeTab(id)} className="mr-1 rounded p-0.5 text-rose-600 hover:bg-rose-50"><X size={12} /></button>
                </div>
              );
            })}
          </div>
          <button type="button" title="Abrir todas las pestañas" aria-label="Abrir todas las pestañas" onClick={() => { setOpenTabs(reports.map((report) => report.id)); setActive((current) => current ?? reports[0].id); }} className="mb-1 grid size-7 shrink-0 place-items-center rounded text-slate-600 hover:bg-white">
            <ChevronDown size={14} />
          </button>
        </div>

        {active === null ? (
          <div className="grid flex-1 place-content-center gap-1 p-10 text-center text-slate-500">
            <p className="text-sm">Selecciona un tipo de informe del menú <strong>&quot;Ventas&quot;</strong></p>
            <p className="text-xs">SIAT • General • Detallado • Récord</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 px-3 py-2.5 text-xs font-medium text-slate-600 ga-filters">
              {active === "arqueo-cierre" && (
                <label className="flex flex-col gap-1">Período:
                  <select value={filters.periodo} onChange={(event) => update({ periodo: event.target.value, ...periodRange(event.target.value) })} className={input}>
                    <option value="personalizado">Personalizado</option>
                    <option value="hoy">Hoy</option>
                    <option value="semana">Esta Semana</option>
                    <option value="mes">Este Mes</option>
                  </select>
                </label>
              )}
              <label className="flex flex-col gap-1">{active === "arqueo-cierre" ? "Fecha inicial:" : "Desde"}
                <input type="date" value={filters.from} onChange={(event) => update({ from: event.target.value, periodo: "personalizado" })} className={input} />
              </label>
              <label className="flex flex-col gap-1">{active === "arqueo-cierre" ? "Fecha final:" : "Hasta"}
                <input type="date" value={filters.to} onChange={(event) => update({ to: event.target.value, periodo: "personalizado" })} className={input} />
              </label>
              {active === "arqueo-cierre" && (
                <label className="flex flex-col gap-1">Estado
                  <select value={filters.estado} onChange={(event) => update({ estado: event.target.value })} className={input}>
                    <option value="">Todos</option>
                    <option value="ABIERTA">Abierta</option>
                    <option value="CERRADA">Cerrada</option>
                  </select>
                </label>
              )}
              <label className="flex flex-col gap-1">Buscar
                <input value={filters.search} onChange={(event) => update({ search: event.target.value })} placeholder={active === "record-ventas" ? "Vendedor/Cliente..." : active === "arqueo-cierre" ? "Usuario/Caja..." : "Factura/Cliente..."} className={`${input} w-52`} />
              </label>
              <label className="flex flex-col gap-1">Sucursal
                <select value={filters.branch} onChange={(event) => update({ branch: event.target.value })} className={`${input} min-w-44`}>
                  <option value="">Todas las sucursales</option>
                  {data?.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
                </select>
              </label>
              <BotonesExportar informe={informe} disabled={!ready} className="ml-auto" />
            </div>
            <div id="sales-report" className="min-h-0 flex-1 overflow-auto bg-slate-50 p-3 ga-scroll">
              {error && <p role="alert" className="mb-3 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
              {!ready ? (
                <p className="p-8 text-center text-sm text-slate-500">{loading || !error ? "Cargando..." : ""}</p>
              ) : (
                <Report data={data} onPrint={setPrinting} />
              )}
            </div>
          </>
        )}
      </div>
      {cashHtml && <PrintPreview title="Arqueo / cierre de caja" html={cashHtml} onClose={() => setCashHtml(null)} />}
    </>
  );
}

function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className={`overflow-x-auto rounded-lg border border-slate-200 bg-white ${headers.length > 4 ? "" : "ga-narrow"}`}>
      <table className={`w-full text-left text-[11px] ${headers.length > 4 ? "ga-stack" : ""}`} style={stackLabels(headers)}>
        <thead className="bg-[var(--orbix-brand)] text-[10px] text-white">
          <tr>{headers.map((header) => <th key={header} className="px-2 py-2 font-semibold">{header}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100 [&_td]:whitespace-nowrap [&_td]:px-2 [&_td]:py-1.5">{children}</tbody>
      </table>
    </div>
  );
}

function Totals({ items }: { items: string[] }) {
  return <div className="mt-2 flex flex-wrap justify-end gap-x-6 gap-y-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800">{items.map((item) => <span key={item} data-total>{item}</span>)}</div>;
}

const Empty = ({ text }: { text: string }) => <p className="p-8 text-center text-sm text-slate-500">{text}</p>;

function Report({ data, onPrint }: { data: ReportData; onPrint: (row: CashRow) => void }) {
  if (data.informe === "record-ventas") {
    const products = data.products ?? [];
    const customers = data.customers ?? [];
    const days = data.days ?? [];
    if (!products.length && !days.length) return <Empty text="No hay datos para el período seleccionado" />;
    return (
      <div className="space-y-4">
        <section>
          <h2 className="mb-1 text-sm font-semibold text-slate-800">Top 10 Productos Vendidos</h2>
          <Table headers={["Producto", "Cantidad", "Monto (Bs.)"]}>
            {products.map((row) => <tr key={row.nombre}><td>{row.nombre}</td><td>{row.cantidad.toFixed(2)}</td><td>{row.monto.toFixed(2)}</td></tr>)}
          </Table>
          <Totals items={[`TOTAL: ${sum(products, (row) => row.cantidad)} unidades | Bs. ${sum(products, (row) => row.monto)}`]} />
        </section>
        <section>
          <h2 className="mb-1 text-sm font-semibold text-slate-800">Top 10 Clientes</h2>
          <Table headers={["Cliente", "NIT", "Compras", "Monto (Bs.)"]}>
            {customers.map((row) => <tr key={`${row.nit}-${row.nombre}`}><td>{row.nombre}</td><td>{row.nit}</td><td>{row.compras}</td><td>{row.monto.toFixed(2)}</td></tr>)}
          </Table>
        </section>
        <section>
          <h2 className="mb-1 text-sm font-semibold text-slate-800">Récord Diario</h2>
          <Table headers={["Fecha", "Facturas", "Monto (Bs.)"]}>
            {days.map((row) => <tr key={row.fecha}><td>{row.fecha.split("-").reverse().join("/")}</td><td>{row.facturas}</td><td>{row.monto.toFixed(2)}</td></tr>)}
          </Table>
        </section>
      </div>
    );
  }

  if (data.informe === "arqueo-cierre") {
    const rows = (data.rows ?? []) as CashRow[];
    if (!rows.length) return <Empty text="No hay datos de arqueo para la fecha seleccionada" />;
    return (
      <>
        <Table headers={["Usuario/Resp Ventas", "Fecha", "Fecha Apertura", "Fecha Cierre", "Total Descuento", "T.Venta Contado", "Total Ingresos", "Total Declarado", "Diferencia", "Observación", "Actualiza"]}>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{row.usuario}</td>
              <td>{day(row.fechaApertura)}</td>
              <td>{day(row.fechaApertura)} {hour(row.fechaApertura)}</td>
              <td>{day(row.fechaCierre)} {hour(row.fechaCierre)}</td>
              <td>{row.descuento.toFixed(2)}</td>
              <td>{row.ventaContado.toFixed(2)}</td>
              <td>{row.ingresos.toFixed(2)}</td>
              <td>{row.declarado.toFixed(2)}</td>
              <td className={row.diferencia < 0 ? "text-rose-700" : "text-emerald-700"}>{row.diferencia.toFixed(2)}</td>
              <td>{row.observacion || "-"}</td>
              <td>
                <button type="button" onClick={() => onPrint(row)} className="mr-1 rounded bg-sky-600 px-2 py-0.5 text-[10px] font-semibold text-white">Ver</button>
                <button type="button" onClick={() => onPrint(row)} className="rounded bg-slate-600 px-2 py-0.5 text-[10px] font-semibold text-white">Print</button>
              </td>
            </tr>
          ))}
        </Table>
        <Totals items={[`Registros: ${rows.length}`, "TOTAL", `Descuento: ${sum(rows, (row) => row.descuento)}`, `Venta Contado: ${sum(rows, (row) => row.ventaContado)}`, `Ingresos: ${sum(rows, (row) => row.ingresos)}`, `Declarado: ${sum(rows, (row) => row.declarado)}`, `Diferencia: ${sum(rows, (row) => row.diferencia)}`]} />
      </>
    );
  }

  if (data.informe === "nota-debito-credito") {
    const rows = (data.rows ?? []) as NoteRow[];
    if (!rows.length) return <Empty text="No hay notas para el período seleccionado" />;
    return (
      <>
        <Table headers={["Fecha Nota", "Nro. Nota", "Código Autorizacion", "NIT Cliente", "Tipo", "Razón Social Cliente", "Total Nota", "Fecha Factura", "Nro. Factura", "Total Original", "Estado"]}>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{day(row.fechaNota)}</td>
              <td>{row.nroNota || "-"}</td>
              <td>---</td>
              <td>{row.nit || "-"}</td>
              <td>{row.tipo === "CREDITO" ? "Crédito" : "Débito"}</td>
              <td>{row.nombre || "N/A"}</td>
              <td>{row.total.toFixed(2)}</td>
              <td>{day(row.fechaFactura)}</td>
              <td>{row.facturaNo || "-"}</td>
              <td>{row.totalOriginal.toFixed(2)}</td>
              <td>{row.estado}</td>
            </tr>
          ))}
        </Table>
        <Totals items={[`Total Notas: ${rows.length}`, `Total Monto: ${sum(rows.filter((row) => row.estado !== "ANULADA"), (row) => row.total)}`]} />
      </>
    );
  }

  const invoices = (data.rows ?? []) as Invoice[];
  const profitRate = data.utilidadPorcentaje ?? 15;
  // Las anuladas se ven en la lista pero no suman.
  const valid = invoices.filter((row) => row.estado !== "ANULADA");

  if (data.informe === "registro-siat") {
    if (!invoices.length) return <Empty text="No hay facturas para el período seleccionado" />;
    return (
      <>
        <Table headers={["Fecha Factura", "Nro. Factura", "Código Autorización", "NIT", "Razón Social", "Importe Total", "ICE", "IEHD", "IPI"]}>
          {invoices.map((row) => (
            <tr key={row.id}>
              <td>{day(row.fecha)} {hour(row.fecha)}</td>
              <td>{row.numeroFactura}{row.estado === "ANULADA" && <strong className="ml-1 text-rose-700">ANULADA</strong>}</td>
              <td>-----</td>
              <td>{row.nit || "1"}</td>
              <td>{row.nombre || "CONSUMIDOR FINAL"}</td>
              <td>{row.total.toFixed(2)}</td>
              <td>0.00</td>
              <td>0.00</td>
              <td>0.00</td>
            </tr>
          ))}
        </Table>
        <Totals items={[`Total facturas: ${valid.length}`, `TOTAL Importe: ${sum(valid, (row) => row.total)}`, "ICE: 0.00", "IEHD: 0.00", "IPI: 0.00"]} />
      </>
    );
  }

  if (data.informe === "informe-general") {
    if (!invoices.length) return <Empty text="No hay datos para el período seleccionado" />;
    // Mismas fórmulas que el informe de CHAVIX: la utilidad es un porcentaje del importe y la fila muestra ese porcentaje.
    const profit = (row: Invoice) => (row.total > 0 ? row.total * (profitRate / 100) : 0);
    const paid = (row: Invoice) => (row.estado === "ANULADA" ? 0 : row.total);
    return (
      <>
        <Table headers={["Fecha Factura", "Estado", "Nro. Factura", "NIT", "Nombre/Razón Social", "Código Venta", "Importe Total", "Descuentos/ Bonificaciones", "Total Pagar", "Total Pagado", "Total Saldo", "Utilidad Neta", "Responsable Ventas"]}>
          {invoices.map((row) => (
            <tr key={row.id}>
              <td>{day(row.fecha)}</td>
              <td className="text-center"><span className={`rounded-[3px] px-1.5 py-0.5 text-[10px] font-bold text-white ${row.estado === "ANULADA" ? "bg-rose-600" : "bg-emerald-600"}`}>{row.estado || "ACTIVO"}</span></td>
              <td className="text-center"><strong>{row.numeroFactura || "-"}</strong></td>
              <td className="text-center">{row.nit || "1"}</td>
              <td>{row.nombre || "Consumidor Final"}</td>
              <td className="text-center">{row.id}</td>
              <td className="text-right">{(row.total + row.descuento).toFixed(2)}</td>
              <td className="text-right">{row.descuento.toFixed(2)}</td>
              <td className="text-right"><strong>{row.total.toFixed(2)}</strong></td>
              <td className="text-right">{paid(row).toFixed(2)}</td>
              <td className="text-right">0.00</td>
              <td className="text-right">{(paid(row) > 0 ? profitRate : 0).toFixed(2)}%</td>
              <td>{row.responsable}</td>
            </tr>
          ))}
        </Table>
        <Totals items={[`Total ventas: ${valid.length}`, `TOTAL Importe: ${sum(valid, (row) => row.total + row.descuento)}`, `Descuento: ${sum(valid, (row) => row.descuento)}`, `Total: ${sum(valid, (row) => row.total)}`, `A Cuenta: ${sum(valid, (row) => row.total)}`, "Saldo: 0.00", `UTILIDAD Neta: ${sum(valid, profit)}`]} />
      </>
    );
  }

  const lines = valid.flatMap((invoice, index) => invoice.detalles.map((line) => ({ invoice, index, line })));
  if (!lines.length) return <Empty text="No hay datos para mostrar" />;
  return (
    <>
      <Table headers={["Id Venta", "Fecha Factura", "NIT", "Código", "Nombre Comercial", "Presentación", "Marca", "Cantidad", "P.Venta", "Total P.Venta", "Desc. %", "Desc. Monto", "Total", "Responsable Ventas"]}>
        {lines.map(({ invoice, index, line }) => (
          <tr key={line.id}>
            <td>{index + 1}</td>
            <td>{day(invoice.fecha)}</td>
            <td>{invoice.nit || "1"}</td>
            <td>{line.codigo || "---"}</td>
            <td>{line.nombre}</td>
            <td>{line.presentacion || "---"}</td>
            <td>{line.marca || "---"}</td>
            <td>{line.cantidad.toFixed(2)}</td>
            <td>{line.precio.toFixed(2)}</td>
            <td>{line.totalVenta.toFixed(2)}</td>
            <td>{line.descuentoPorcentaje.toFixed(2)}</td>
            <td>{line.descuentoMonto.toFixed(2)}</td>
            <td>{line.total.toFixed(2)}</td>
            <td>{invoice.responsable}</td>
          </tr>
        ))}
      </Table>
      <Totals items={[`Total Items: ${lines.length}`, `TOTAL Cantidad: ${sum(lines, (row) => row.line.cantidad)}`, `Subtotal: ${sum(lines, (row) => row.line.totalVenta)}`, `Dto: ${sum(lines, (row) => row.line.descuentoMonto)}`, `Total: ${sum(lines, (row) => row.line.total)}`, `UTILIDAD: ${(lines.reduce((total, row) => total + row.line.total, 0) * (profitRate / 100)).toFixed(2)}`]} />
    </>
  );
}
