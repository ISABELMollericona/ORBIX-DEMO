"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, Check, CirclePlus, Download, Eye, Receipt, RotateCcw, X } from "lucide-react";
import { PrintPreview } from "@/components/print-preview";
import { fechaBo, informeCartaHtml, seccionHtml, tablaHtml } from "@/lib/impresion/informe-carta";
import { empresaActual } from "@/lib/impresion/empresa-cliente";
import { exportXlsx } from "@/lib/export-xlsx";
import { toast } from "@/lib/notify";
import {
  FinanceDialog, FinanceHeader, TableCard, api, areaClass, cellClass, errorText, fieldClass, labelClass,
  primaryButton, secondaryButton, todayInBolivia,
} from "../finance-ui";

type Request_ = {
  id: number; numeroComprobante: string | null; usuario: string; beneficiario: string; concepto: string;
  montoFondo: number; montoGasto: number; estado: string; fecha: string;
};
type Summary = { cantidad: number; solicitado: number; gastado: number };
type Data = {
  solicitudes: Request_[];
  totales: { solicitado: number; aprobado: number; gastado: number };
  porEstado: (Summary & { estado: string })[];
  porUsuario: (Summary & { nombre: string })[];
  empresa: string;
};
type Dialog =
  | { kind: "solicitar" }
  | { kind: "aprobar" | "rechazar" | "gasto"; row: Request_ };

const concepts = ["Transporte", "Alimentación", "Papelería", "Servicios", "Reparaciones", "Limpieza", "Otros"];
const statusStyles: Record<string, [string, string]> = {
  PENDIENTE: ["Pendiente", "bg-amber-100 text-amber-800"],
  APROBADO: ["Aprobado", "bg-sky-100 text-sky-800"],
  PAGADO: ["Pagado", "bg-emerald-100 text-emerald-800"],
  RECHAZADO: ["Rechazado", "bg-rose-100 text-rose-800"],
};
const emptyForm = { numeroComprobante: "", montoFondo: "", beneficiario: "", concepto: "", observaciones: "", montoGasto: "" };
// CHAVIX muestra «$» en pantalla y «Bs» en el reporte.
const dollars = (value: number) => `$${value.toFixed(2)}`;
const monthStart = () => `${todayInBolivia().slice(0, 8)}01`;

export default function PettyCashPage() {
  const [filters, setFilters] = useState(() => ({ estado: "", desde: monthStart(), hasta: todayInBolivia() }));
  const [searchText, setSearchText] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Data>(`/api/finanzas/caja-chica?${new URLSearchParams(filters)}`)
      .then(setData)
      .catch((error) => toast(errorText(error), "error"));
  }, [filters]);

  // Se actualiza cada 30 segundos, como en CHAVIX.
  useEffect(() => {
    load();
    const timer = window.setInterval(load, 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const close = useCallback(() => setDialog(null), []);
  const open = (next: Dialog) => { setForm(emptyForm); setDialog(next); };
  const set = (key: keyof typeof emptyForm, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const query = searchText.trim().toLowerCase();
  const rows = (data?.solicitudes ?? []).filter((row) =>
    !query || [row.beneficiario, row.concepto, row.numeroComprobante ?? ""].some((value) => value.toLowerCase().includes(query)));
  const totals = data?.totales ?? { solicitado: 0, aprobado: 0, gastado: 0 };

  async function send(body: object, success: string, type: "success" | "info" = "success") {
    setSaving(true);
    try {
      await api("/api/finanzas/caja-chica", body);
      setDialog(null);
      toast(success, type);
      load();
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setSaving(false);
    }
  }

  function confirm() {
    if (!dialog) return;
    const { observaciones } = form;
    if (dialog.kind === "solicitar") {
      if (!(Number(form.montoFondo) > 0)) return toast("El monto debe ser mayor a cero", "warning");
      if (!form.beneficiario.trim()) return toast("Ingrese el beneficiario", "warning");
      if (!form.concepto) return toast("Seleccione el concepto", "warning");
      void send({ ...form, accion: "SOLICITAR" }, "Solicitud registrada correctamente");
    } else if (dialog.kind === "aprobar") {
      void send({ accion: "APROBAR", id: dialog.row.id, observaciones }, "Solicitud aprobada");
    } else if (dialog.kind === "rechazar") {
      if (!observaciones.trim()) return toast("Debe especificar el motivo del rechazo", "warning");
      void send({ accion: "RECHAZAR", id: dialog.row.id, observaciones }, "Solicitud rechazada", "info");
    } else {
      const amount = Number(form.montoGasto);
      if (!(amount > 0)) return toast("Ingrese un monto válido", "warning");
      if (amount > dialog.row.montoFondo) return toast("El gasto excede el fondo disponible", "error");
      void send({ accion: "GASTO", id: dialog.row.id, montoGasto: amount, observaciones }, "Gasto registrado correctamente");
    }
  }

  function exportExcel() {
    void exportXlsx([
      ["Comprobante", "Usuario", "Beneficiario", "Concepto", "Fondo", "Gasto", "Estado", "Fecha"],
      ...(data?.solicitudes ?? []).map((row) => [row.numeroComprobante ?? "", row.usuario, row.beneficiario, row.concepto, row.montoFondo, row.montoGasto, row.estado, row.fecha]),
    ], "caja-chica", "Caja Chica");
  }

  function report() {
    const number = (value: number) => value.toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const table = (head: string[], body: (string | number)[][], widths: number[]) =>
      tablaHtml({ columnas: head.map((titulo, index) => ({ titulo, ancho: widths[index], align: index ? "r" as const : "l" as const })), filas: body, vacio: "Sin registros en el período" });
    const emp = empresaActual();
    setPreview(informeCartaHtml({
      emp, titulo: "Reporte de Caja Chica", subtitulo: `Período: ${filters.desde || "..."} al ${filters.hasta || "..."} · Montos en Bs`,
      identificacion: [["FECHA:", fechaBo(new Date(), { soloFecha: true })]],
      cuerpo: [
        seccionHtml("Resumen por estado"),
        table(["Estado", "Solicitudes", "Solicitado", "Gastado"], (data?.porEstado ?? []).map((row) => [row.estado, row.cantidad, number(row.solicitado), number(row.gastado)]), [34, 18, 24, 24]),
        seccionHtml("Resumen por usuario"),
        table(["Usuario", "Solicitudes", "Solicitado", "Gastado"], (data?.porUsuario ?? []).map((row) => [row.nombre, row.cantidad, number(row.solicitado), number(row.gastado)]), [34, 18, 24, 24]),
      ],
    }));
  }

  const dialogTitle = { solicitar: "Solicitar Fondo de Caja Chica", aprobar: "Aprobar Solicitud", rechazar: "Rechazar Solicitud", gasto: "Registrar Gasto" };
  const dialogAction = { solicitar: "Solicitar Fondo",aprobar: "Aprobar", rechazar: "Rechazar", gasto: "Registrar Gasto" };

  return (
    <div className="space-y-4">
      <FinanceHeader title="Caja Chica" subtitle="Control de gastos menores y fondo de caja chica">
        <button type="button" className={primaryButton} onClick={() => open({ kind: "solicitar" })}><CirclePlus size={16} /> Solicitar Fondo</button>
      </FinanceHeader>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {([
          ["Solicitado", totals.solicitado, "#138496"],
          ["Aprobado", totals.aprobado, "#d99e00"],
          ["Gastado", totals.gastado, "#218838"],
          ["Diferencia", totals.aprobado - totals.gastado, "#c82333"],
        ] as const).map(([label, value, color]) => (
          <div key={label} className="rounded-xl p-4 text-white" style={{ backgroundColor: color }}>
            <p className="text-xs font-semibold uppercase">{label}</p>
            <p className="mt-1 text-xl font-bold">{dollars(value)}</p>
          </div>
        ))}
      </div>

      <section className="gf-fill flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <label className={`${labelClass} min-w-36`}>Estado
          <select className={fieldClass} value={filters.estado} onChange={(event) => setFilters({ ...filters, estado: event.target.value })}>
            <option value="">Todos</option>
            {Object.entries(statusStyles).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className={labelClass}>Desde<input className={fieldClass} type="date" value={filters.desde} onChange={(event) => setFilters({ ...filters, desde: event.target.value })} /></label>
        <label className={labelClass}>Hasta<input className={fieldClass} type="date" value={filters.hasta} onChange={(event) => setFilters({ ...filters, hasta: event.target.value })} /></label>
        <label className={`${labelClass} min-w-48 flex-1 lg:min-w-24`}>Buscar<input className={fieldClass} placeholder="Beneficiario, concepto..." value={searchText} onChange={(event) => setSearchText(event.target.value)} /></label>
        <button type="button" className={secondaryButton} onClick={() => { setSearchText(""); setFilters({ estado: "", desde: monthStart(), hasta: todayInBolivia() }); }}><RotateCcw size={14} /> Limpiar</button>
        <button type="button" className={secondaryButton} onClick={exportExcel}><Download size={14} /> Exportar</button>
        <button type="button" className={secondaryButton} onClick={report}><BarChart3 size={14} /> Reporte</button>
      </section>

      <TableCard
        title="Solicitudes Registradas"
        extra={<span className="rounded bg-white px-2 py-0.5 text-xs font-bold text-emerald-800">{rows.length}</span>}
        headers={["Comprobante", "Usuario", "Beneficiario", "Concepto", "Fondo", "Gasto", "Estado", "Acciones"]}
        rightFrom={["Fondo", "Gasto"]}
        empty={!data ? "Cargando..." : rows.length === 0 ? "Sin registros" : null}
      >
        {rows.map((row) => {
          const [label, color] = statusStyles[row.estado] ?? [row.estado, "bg-slate-100 text-slate-700"];
          return (
            <tr key={row.id}>
              <td className={`${cellClass} font-bold`}>{row.numeroComprobante || "-"}</td>
              <td className={cellClass}>{row.usuario || "-"}</td>
              <td className={cellClass}>{row.beneficiario}</td>
              <td className={cellClass}>{row.concepto}</td>
              <td className={`${cellClass} text-right font-bold text-sky-700`}>{dollars(row.montoFondo)}</td>
              <td className={`${cellClass} text-right font-bold text-emerald-700`}>{dollars(row.montoGasto)}</td>
              <td className={cellClass}><span className={`rounded px-2 py-0.5 text-xs font-bold ${color}`}>{label}</span></td>
              <td className={cellClass}>
                <span className="flex gap-1">
                  {row.estado === "PENDIENTE" ? (
                    <>
                      <button type="button" className={`${secondaryButton} px-2 text-emerald-700`} title="Aprobar" aria-label="Aprobar" onClick={() => open({ kind: "aprobar", row })}><Check size={15} /></button>
                      <button type="button" className={`${secondaryButton} px-2 text-rose-700`} title="Rechazar" aria-label="Rechazar" onClick={() => open({ kind: "rechazar", row })}><X size={15} /></button>
                    </>
                  ) : row.estado === "APROBADO" ? (
                    <button type="button" className={`${secondaryButton} px-2`} title="Registrar gasto" aria-label="Registrar gasto" onClick={() => open({ kind: "gasto", row })}><Receipt size={15} /></button>
                  ) : (
                    <button type="button" className={`${secondaryButton} px-2 opacity-40`} title="Finalizado" aria-label="Finalizado" disabled><Eye size={15} /></button>
                  )}
                </span>
              </td>
            </tr>
          );
        })}
      </TableCard>

      {dialog && (
        <FinanceDialog
          title={dialogTitle[dialog.kind]}
          onClose={close}
          footer={<>
            <button type="button" className={secondaryButton} onClick={close}>Cancelar</button>
            <button type="button" className={primaryButton} disabled={saving} onClick={confirm}>{dialogAction[dialog.kind]}</button>
          </>}
        >
          {dialog.kind === "solicitar" && (
            <>
              <label className={labelClass}>Número de Comprobante<input className={fieldClass} maxLength={50} placeholder="Ej: CC-001" value={form.numeroComprobante} onChange={(event) => set("numeroComprobante", event.target.value)} /></label>
              <label className={labelClass}>Monto del Fondo *<input className={fieldClass} type="number" min="1" step="0.01" placeholder="0.00" value={form.montoFondo} onChange={(event) => set("montoFondo", event.target.value)} /></label>
              <label className={labelClass}>Beneficiario *<input className={fieldClass} maxLength={200} placeholder="Nombre de quien recibe el fondo" value={form.beneficiario} onChange={(event) => set("beneficiario", event.target.value)} /></label>
              <label className={labelClass}>Concepto *
                <select className={fieldClass} value={form.concepto} onChange={(event) => set("concepto", event.target.value)}>
                  <option value="">Seleccionar...</option>
                  {concepts.map((concept) => <option key={concept} value={concept}>{concept}</option>)}
                </select>
              </label>
              <label className={labelClass}>Observaciones<textarea className={areaClass} rows={3} placeholder="Detalles adicionales..." value={form.observaciones} onChange={(event) => set("observaciones", event.target.value)} /></label>
            </>
          )}
          {dialog.kind === "aprobar" && (
            <>
              <p className="text-sm text-slate-600">Verifica los datos antes de aprobar</p>
              <label className={labelClass}>Observaciones<textarea className={areaClass} rows={2} placeholder="Notas sobre la aprobación..." value={form.observaciones} onChange={(event) => set("observaciones", event.target.value)} /></label>
            </>
          )}
          {dialog.kind === "rechazar" && (
            <>
              <p className="text-sm text-rose-700">Esta acción no se puede deshacer</p>
              <label className={labelClass}>Motivo del Rechazo *<textarea className={areaClass} rows={3} placeholder="Explique por qué rechaza esta solicitud..." value={form.observaciones} onChange={(event) => set("observaciones", event.target.value)} /></label>
            </>
          )}
          {dialog.kind === "gasto" && (
            <>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <p className="rounded-lg bg-slate-50 p-3">Fondo Asignado<strong className="block">{dollars(dialog.row.montoFondo)}</strong></p>
                <p className="rounded-lg bg-slate-50 p-3">Disponible<strong className="block">{dollars(dialog.row.montoFondo - (Number(form.montoGasto) || 0))}</strong></p>
              </div>
              <label className={labelClass}>Monto Gastado *<input className={fieldClass} type="number" min="0.01" step="0.01" placeholder="0.00" value={form.montoGasto} onChange={(event) => set("montoGasto", event.target.value)} /></label>
              {Number(form.montoGasto) > 0 && (
                Number(form.montoGasto) > dialog.row.montoFondo
                  ? <p className="text-xs text-rose-700">El gasto excede el fondo disponible</p>
                  : <p className="text-xs text-emerald-700">Diferencia: {dollars(dialog.row.montoFondo - Number(form.montoGasto))}</p>
              )}
              <label className={labelClass}>Observaciones del Gasto<textarea className={areaClass} rows={3} placeholder="Detalles del gasto..." value={form.observaciones} onChange={(event) => set("observaciones", event.target.value)} /></label>
            </>
          )}
        </FinanceDialog>
      )}

      {preview && <PrintPreview title="Reporte de caja chica" html={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}
