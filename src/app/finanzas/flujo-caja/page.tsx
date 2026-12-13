"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Menu, Pencil, Printer, Search } from "lucide-react";
import { PrintPreview, tableReportHtml } from "@/components/print-preview";
import { toast } from "@/lib/notify";
import {
  FinanceDialog, api, areaClass, cellClass, decimal, errorText, fieldClass, labelClass, primaryButton,
  secondaryButton, todayInBolivia, useCardLabels,
} from "../finance-ui";
import { useTouchLayout } from "@/lib/use-touch-layout";

type Movement = {
  id: number; fecha: string; tipoDocumento: string; nroDocumento: string | null; nroFactura: string | null;
  deudorAcreedor: string; glosa: string; metodoPago: string; ingreso: number; salida: number;
  responsable: string; estado: string;
};
type Data = {
  movimientos: Movement[];
  resumen: { saldoAnterior: number; totalIngreso: number; totalSalida: number; saldo: number; saldoActual: number };
  responsables: string[];
  empresa: string;
};
type Filters = { desde: string; hasta: string; metodo: string; responsable: string; tipo: string; concepto: string };
type SearchColumn = "" | "fecha" | "tipoDocumento" | "nroDocumento" | "nroFactura" | "deudorAcreedor" | "responsable";

const methods = [["EFECTIVO", "Efectivo"], ["TRANSFERENCIA", "Transferencia"], ["QR", "QR"], ["TARJETA", "Tarjeta"], ["CHEQUE", "Cheque"]];
const headers = ["Fecha", "Tipo Documento", "Nro. Documento", "Nro. Factura", "Deudor/Acreedor", "Glosa", "Método Pago", "Ingreso", "Salida", "Responsable de Cobro/Pago", "Estado"];

const periodStart = (period: string, today: string) => {
  const [year, month] = today.split("-").map(Number);
  const pad = (value: number) => String(value).padStart(2, "0");
  if (period === "hoy") return today;
  if (period === "semana") {
    const date = new Date(`${today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - date.getUTCDay());
    return date.toISOString().slice(0, 10);
  }
  if (period === "mes") return `${year}-${pad(month)}-01`;
  if (period === "trimestre") return `${year}-${pad(Math.floor((month - 1) / 3) * 3 + 1)}-01`;
  if (period === "anio") return `${year}-01-01`;
  return null;
};

const manualForm = (tipo: "INGRESO" | "SALIDA") => ({
  tipo, fecha: todayInBolivia(), nroDocumento: "", nroFactura: "", metodoPago: "EFECTIVO",
  deudorAcreedor: "", concepto: "", monto: "", glosa: "", responsable: "",
});
type ManualForm = ReturnType<typeof manualForm>;

const cut = (value: string, length: number) => (value.length > length ? `${value.slice(0, length)}...` : value);

export default function CashFlowPage() {
  const tableRef = useCardLabels();
  const phone = useTouchLayout() === "mobile";
  const [filters, setFilters] = useState<Filters>(() => {
    const today = todayInBolivia();
    return { desde: periodStart("mes", today)!, hasta: today, metodo: "", responsable: "", tipo: "", concepto: "" };
  });
  const [period, setPeriod] = useState("mes");
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [concepts, setConcepts] = useState<{ id: number; nombre: string }[]>([]);
  const [column, setColumn] = useState<SearchColumn>("");
  const [searchText, setSearchText] = useState("");
  const [selected, setSelected] = useState<Movement | null>(null);
  const [form, setForm] = useState<ManualForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  const load = useCallback((current: Filters) => {
    setLoading(true);
    setSelected(null);
    api<Data>(`/api/finanzas/flujo-caja?${new URLSearchParams(current)}`)
      .then(setData)
      .catch((error) => toast(errorText(error), "error"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    api<Data>(`/api/finanzas/flujo-caja?${new URLSearchParams({ desde: periodStart("mes", todayInBolivia())!, hasta: todayInBolivia() })}`)
      .then(setData)
      .catch((error) => toast(errorText(error), "error"))
      .finally(() => setLoading(false));
    api<{ id: number; nombre: string }[]>("/api/finanzas/pagos/conceptos").then(setConcepts).catch(() => {});
  }, []);

  const close = useCallback(() => setForm(null), []);
  const set = (key: keyof ManualForm, value: string) => setForm((current) => current && { ...current, [key]: value });

  // Tipo y concepto buscan al cambiar; el resto espera al botón Buscar.
  function change(key: keyof Filters, value: string, search = false) {
    const next = { ...filters, [key]: value };
    setFilters(next);
    if (key === "desde" || key === "hasta") setPeriod("personalizado");
    if (search) load(next);
  }

  function changePeriod(value: string) {
    setPeriod(value);
    const today = todayInBolivia();
    const desde = periodStart(value, today);
    if (!desde) return;
    const next = { ...filters, desde, hasta: today };
    setFilters(next);
    load(next);
  }

  const query = searchText.trim().toLowerCase();
  // En el celular no hay selector de columna: se busca en todas.
  const rows = (data?.movimientos ?? []).filter((row) => {
    if (!query) return true;
    const values = phone
      ? [row.fecha, row.tipoDocumento, row.nroDocumento, row.nroFactura, row.deudorAcreedor, row.glosa, row.responsable]
      : column ? [row[column]] : null;
    return !values || values.some((value) => String(value ?? "").toLowerCase().includes(query));
  });
  const summary = data?.resumen ?? { saldoAnterior: 0, totalIngreso: 0, totalSalida: 0, saldo: 0, saldoActual: 0 };

  async function save() {
    if (!form) return;
    if (!form.deudorAcreedor.trim()) return toast("Ingrese el campo Deudor/Acreedor", "warning");
    if (!(Number(form.monto) > 0)) return toast("El monto debe ser mayor a cero", "warning");
    setSaving(true);
    try {
      await api("/api/finanzas/flujo-caja", form);
      toast(form.tipo === "INGRESO" ? "Ingreso registrado correctamente" : "Salida registrada correctamente", "success");
      setForm(null);
      load(filters);
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setSaving(false);
    }
  }

  function edit() {
    if (!selected) return toast("Seleccione una fila primero", "warning");
    if (selected.tipoDocumento === "Venta" || selected.tipoDocumento === "Compra") {
      return toast("Las ventas y compras se editan desde sus módulos correspondientes", "info");
    }
    toast("Edición de manuales en desarrollo", "info");
  }

  function print() {
    if (!rows.length) return toast("No hay movimientos para imprimir.", "warning");
    const report = tableReportHtml({
      company: data?.empresa ?? "ORBIX",
      title: "Flujo de caja",
      headers: ["Fecha", "Tipo doc.", "Nro. doc.", "Nro. factura", "Deudor / Acreedor", "Glosa", "Método", "Ingreso", "Salida", "Responsable", "Estado"],
      rows: rows.map((row) => [row.fecha, row.tipoDocumento, row.nroDocumento ?? "", row.nroFactura ?? "", row.deudorAcreedor, row.glosa, row.metodoPago, row.ingreso.toFixed(2), row.salida.toFixed(2), row.responsable, row.estado]),
      summary: [
        ["Período", `${filters.desde} al ${filters.hasta}`],
        ["Ingresos", `Bs ${decimal(summary.totalIngreso)}`],
        ["Salidas", `Bs ${decimal(summary.totalSalida)}`],
        ["Saldo", `Bs ${decimal(summary.saldo)}`],
        ["Saldo actual", `Bs ${decimal(summary.saldoActual)}`],
      ],
    });
    // En el celular la hoja de 11 columnas se reduce para verse entera en la vista previa.
    setPreview(phone ? report.replace("</style>", "@media screen{body{zoom:.45}}</style>") : report);
  }

  const filterField = `${labelClass} w-40`;
  const searchField = fieldClass.replace("mt-1 ", "").replace("w-full ", "");

  return (
    <div className="space-y-3">
      <h1 className="sr-only">Flujo de Caja</h1>
      <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-100 p-3">
        <div className="gf-fill flex flex-wrap items-end gap-2">
          <label className={filterField}>Período:
            <select className={fieldClass} value={period} onChange={(event) => changePeriod(event.target.value)}>
              <option value="personalizado">Personalizado</option>
              <option value="hoy">Hoy</option>
              <option value="semana">Esta semana</option>
              <option value="mes">Este mes</option>
              <option value="trimestre">Este trimestre</option>
              <option value="anio">Este año</option>
            </select>
          </label>
          <label className={filterField}>Fecha inicial:<input className={fieldClass} type="date" value={filters.desde} onChange={(event) => change("desde", event.target.value)} /></label>
          <label className={filterField}>Fecha final:<input className={fieldClass} type="date" value={filters.hasta} onChange={(event) => change("hasta", event.target.value)} /></label>
          <label className={filterField}>Método de Pago:
            <select className={fieldClass} value={filters.metodo} onChange={(event) => change("metodo", event.target.value)}>
              <option value="">Todos</option>
              {methods.map(([value]) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className={filterField}>Responsable:
            <select className={fieldClass} value={filters.responsable} onChange={(event) => change("responsable", event.target.value)}>
              <option value="">Todos</option>
              {data?.responsables.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <button type="button" className={`${primaryButton} h-9`} onClick={() => load(filters)}><Search size={15} /> Buscar</button>
        </div>
        <div className="gf-fill flex flex-wrap items-end gap-2">
          <label className={filterField}>Tipo de Transacción:
            <select className={fieldClass} value={filters.tipo} onChange={(event) => change("tipo", event.target.value, true)}>
              <option value="">Todos</option>
              <option value="VENTA">Venta</option>
              <option value="COMPRA">Compra</option>
              <option value="INGRESO">Ingreso Manual</option>
              <option value="SALIDA">Salida Manual</option>
            </select>
          </label>
          <label className={`${labelClass} min-w-60 flex-1`}>Concepto de la Transacción:
            <select className={fieldClass} value={filters.concepto} onChange={(event) => change("concepto", event.target.value, true)}>
              <option value="">Todos</option>
              {concepts.map((concept) => <option key={concept.id} value={concept.nombre}>{concept.nombre}</option>)}
            </select>
          </label>
        </div>
      </section>

      <div className="gf-search flex flex-wrap items-center gap-2">
        {!phone && (
          <select aria-label="Columna de búsqueda" className={searchField} value={column} onChange={(event) => setColumn(event.target.value as SearchColumn)}>
            <option value="">Selecciona la columna que deseas buscar</option>
            <option value="fecha">Fecha</option>
            <option value="tipoDocumento">Tipo Documento</option>
            <option value="nroDocumento">Nro. Documento</option>
            <option value="nroFactura">Nro. Factura</option>
            <option value="deudorAcreedor">Deudor/Acreedor</option>
            <option value="responsable">Responsable</option>
          </select>
        )}
        <input aria-label="Buscar" className={`${searchField} w-56`} placeholder="Buscar..." value={searchText} onChange={(event) => setSearchText(event.target.value)} />
        <button type="button" className={secondaryButton} title="Opciones" aria-label="Opciones"><Menu size={15} /></button>
      </div>

      <div className="max-h-[50vh] min-h-48 overflow-auto rounded-xl border border-slate-200 bg-white">
        <table ref={tableRef} className="gf-cards w-full text-left text-xs text-slate-700">
          <thead className="sticky top-0 bg-emerald-700 text-white">
            <tr>{headers.map((header) => <th key={header} className={`px-3 py-2 ${header === "Ingreso" || header === "Salida" ? "text-right" : ""}`}>{header}</th>)}</tr>
          </thead>
          <tbody>
            {loading || rows.length === 0 ? (
              <tr><td colSpan={headers.length} className="px-3 py-12 text-center text-slate-500">{loading ? "Cargando..." : "Sin registros para el período seleccionado"}</td></tr>
            ) : rows.map((row) => {
              const key = `${row.tipoDocumento}-${row.id}`;
              const active = selected && `${selected.tipoDocumento}-${selected.id}` === key;
              return (
                <tr key={key} aria-selected={!!active} onClick={() => setSelected(row)} className={`cursor-pointer ${active ? "bg-emerald-100" : "hover:bg-slate-50"}`}>
                  <td className={`${cellClass} whitespace-nowrap`}>{row.fecha || "—"}</td>
                  <td className={cellClass}>{row.tipoDocumento}</td>
                  <td className={cellClass}>{row.nroDocumento ?? "—"}</td>
                  <td className={cellClass}>{row.nroFactura ?? "—"}</td>
                  <td className={cellClass} title={row.deudorAcreedor}>{cut(row.deudorAcreedor, 22)}</td>
                  <td className={cellClass} title={row.glosa}>{cut(row.glosa, 20)}</td>
                  <td className={cellClass} title={row.metodoPago}>{cut(row.metodoPago, 8)}</td>
                  <td className={`${cellClass} text-right font-semibold text-emerald-700`}>{decimal(row.ingreso)}</td>
                  <td className={`${cellClass} text-right font-semibold text-rose-700`}>{decimal(row.salida)}</td>
                  <td className={cellClass} title={row.responsable}>{cut(row.responsable, 14)}</td>
                  <td className={cellClass}>{row.estado}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap justify-end gap-x-6 gap-y-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm">
        {([
          ["Saldo anterior:", summary.saldoAnterior],
          ["TOTAL Ingreso:", summary.totalIngreso],
          ["Salida:", summary.totalSalida],
          ["Saldo:", summary.saldo],
          ["Saldo actual:", summary.saldoActual],
        ] as const).map(([label, value]) => (
          <span key={label} className="text-slate-600">{label} <strong className={label === "Salida:" || value < 0 ? "text-rose-700" : "text-emerald-700"}>{decimal(value)}</strong></span>
        ))}
      </div>

      <div className="gf-fill flex flex-wrap gap-2">
        <button type="button" className={primaryButton} onClick={() => setForm(manualForm("INGRESO"))}><ArrowDown size={15} /> Ingreso</button>
        <button type="button" className={`${primaryButton} bg-rose-700 hover:bg-rose-800`} onClick={() => setForm(manualForm("SALIDA"))}><ArrowUp size={15} /> Salida</button>
        <button type="button" className={`${secondaryButton} h-10`} onClick={edit}><Pencil size={15} /> Editar</button>
        <button type="button" className={`${secondaryButton} h-10`} onClick={print}><Printer size={15} /> Imprimir</button>
      </div>

      {form && (
        <FinanceDialog
          title={form.tipo === "INGRESO" ? "Registrar Ingreso" : "Registrar Salida"}
          onClose={close}
          footer={<button type="button" className={primaryButton} disabled={saving} onClick={() => void save()}>{saving ? "Guardando..." : "Aceptar"}</button>}
        >
          <div className="grid grid-cols-2 gap-3">
            <label className={labelClass}>Fecha *<input className={fieldClass} type="date" value={form.fecha} onChange={(event) => set("fecha", event.target.value)} /></label>
            <label className={labelClass}>Nro. Documento<input className={fieldClass} maxLength={100} value={form.nroDocumento} onChange={(event) => set("nroDocumento", event.target.value)} /></label>
            <label className={labelClass}>Nro. Factura<input className={fieldClass} maxLength={100} value={form.nroFactura} onChange={(event) => set("nroFactura", event.target.value)} /></label>
            <label className={labelClass}>Método de Pago *
              <select className={fieldClass} value={form.metodoPago} onChange={(event) => set("metodoPago", event.target.value)}>
                {methods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
          <label className={labelClass}>Deudor / Acreedor *<input className={fieldClass} maxLength={200} placeholder={form.tipo === "INGRESO" ? "Nombre de quien paga" : "A quién se paga"} value={form.deudorAcreedor} onChange={(event) => set("deudorAcreedor", event.target.value)} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className={labelClass}>Concepto<input className={fieldClass} maxLength={200} value={form.concepto} onChange={(event) => set("concepto", event.target.value)} /></label>
            <label className={labelClass}>Monto *<input className={fieldClass} type="number" min="0.01" step="0.01" placeholder="0.00" value={form.monto} onChange={(event) => set("monto", event.target.value)} /></label>
          </div>
          <label className={labelClass}>Glosa / Descripción<textarea className={areaClass} rows={2} value={form.glosa} onChange={(event) => set("glosa", event.target.value)} /></label>
          <label className={labelClass}>Responsable
            <select className={fieldClass} value={form.responsable} onChange={(event) => set("responsable", event.target.value)}>
              <option value="">Todos</option>
              {data?.responsables.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
        </FinanceDialog>
      )}

      {preview && <PrintPreview title="Flujo de caja" html={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}
