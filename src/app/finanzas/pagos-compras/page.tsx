"use client";

import { useCallback, useEffect, useState } from "react";
import { CirclePlus, Plus, RotateCw } from "lucide-react";
import { toast } from "@/lib/notify";
import {
  FinanceDialog, FinanceHeader, TableCard, api, areaClass, cellClass, decimal, errorText, fieldClass,
  labelClass, primaryButton, secondaryButton, shortDate, todayInBolivia,
} from "../finance-ui";
import { Payables } from "./payables";
import { BotonesExportar } from "@/components/exportar";

type Payment = {
  id: number; fecha: string; nroDocumento: string | null; pagarA: string; concepto: string | null;
  glosa: string | null; responsable: string | null; totalBs: number; totalSus: number;
};
type Data = { pagos: Payment[]; totalBs: number; totalSus: number; responsables: string[] };
type Concept = { id: number; nombre: string };

const emptyForm = () => ({
  fecha: todayInBolivia(), nroDocumento: "", pagarA: "", idConcepto: "", glosa: "", responsable: "",
  efectivoReferencia: "", efectivoBs: "0.00", efectivoSus: "0.00",
  tarjetaReferencia: "", tarjetaBs: "0.00", tarjetaSus: "0.00",
});
type Form = ReturnType<typeof emptyForm>;

export default function PurchasePaymentsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [concepts, setConcepts] = useState<Concept[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [newConcept, setNewConcept] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Data>("/api/finanzas/pagos/compras").then(setData).catch((error) => toast(errorText(error), "error"));
  }, []);
  const loadConcepts = useCallback(() => {
    api<Concept[]>("/api/finanzas/pagos/conceptos").then(setConcepts).catch((error) => toast(errorText(error), "error"));
  }, []);
  useEffect(() => { load(); loadConcepts(); }, [load, loadConcepts]);
  const close = useCallback(() => { setForm(null); setNewConcept(null); }, []);
  const set = (key: keyof Form, value: string) => setForm((current) => current && { ...current, [key]: value });

  async function addConcept() {
    const nombre = newConcept?.trim();
    if (!nombre) return toast("Ingrese el nombre del concepto", "warning");
    try {
      const created = await api<Concept>("/api/finanzas/pagos/conceptos", { nombre });
      loadConcepts();
      set("idConcepto", String(created.id));
      setNewConcept(null);
    } catch (error) {
      toast(errorText(error), "error");
    }
  }

  const totalBs = form ? (Number(form.efectivoBs) || 0) + (Number(form.tarjetaBs) || 0) : 0;
  const totalSus = form ? (Number(form.efectivoSus) || 0) + (Number(form.tarjetaSus) || 0) : 0;

  async function save() {
    if (!form) return;
    if (!form.pagarA.trim()) return toast('Ingrese el destinatario en "Pagar a"', "warning");
    if (!form.fecha) return toast("Seleccione una fecha", "warning");
    if (totalBs <= 0 && totalSus <= 0) return toast("Ingrese al menos un importe mayor a cero", "warning");
    setSaving(true);
    try {
      await api("/api/finanzas/pagos/compras", form);
      close();
      toast("Pago registrado correctamente", "success");
      load();
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setSaving(false);
    }
  }

  const amountInput = (key: keyof Form, label: string) => (
    <input aria-label={label} className={`${fieldClass} mt-0 text-right`} type="number" min="0" step="0.01" value={form?.[key] ?? ""} onChange={(event) => set(key, event.target.value)} />
  );

  return (
    <div className="space-y-6">
      <FinanceHeader title="Pagos y Compras" subtitle="Registro de pagos realizados a proveedores y terceros">
        <button type="button" className={primaryButton} onClick={() => setForm(emptyForm())}><CirclePlus size={16} /> Nuevo Pago</button>
      </FinanceHeader>

      <div className="flex justify-end"><BotonesExportar disabled={!data} informe={() => ({
        title: "Pagos registrados",
        tables: [{ headers: ["#", "Fecha", "Nro. Doc.", "Pagar a", "Concepto", "Glosa", "Responsable", "Total Bs", "Total $us"], rows: (data?.pagos ?? []).map((row, index) => [index + 1, shortDate(row.fecha), row.nroDocumento ?? "", row.pagarA, row.concepto ?? "", row.glosa ?? "", row.responsable ?? "", row.totalBs.toFixed(2), row.totalSus.toFixed(2)]) }],
        summary: [["Total Bs", decimal(data?.totalBs ?? 0)], ["Total $us", decimal(data?.totalSus ?? 0)]],
      })} /></div>

      <TableCard
        title="Pagos Registrados"
        extra={<span className="flex gap-4"><span>Total Bs: {decimal(data?.totalBs ?? 0)}</span><span>Total $us: {decimal(data?.totalSus ?? 0)}</span></span>}
        headers={["#", "Fecha", "Nro. Doc.", "Pagar a", "Concepto", "Glosa", "Responsable", "Total Bs", "Total $us"]}
        rightFrom={["Total Bs", "Total $us"]}
        empty={!data ? "Cargando..." : data.pagos.length === 0 ? "Sin registros" : null}
      >
        {data?.pagos.map((row, index) => (
          <tr key={row.id}>
            <td className={cellClass}>{index + 1}</td>
            <td className={cellClass}>{shortDate(row.fecha)}</td>
            <td className={cellClass}>{row.nroDocumento || "—"}</td>
            <td className={`${cellClass} font-semibold`}>{row.pagarA}</td>
            <td className={cellClass}>{row.concepto || "—"}</td>
            <td className={cellClass}>{row.glosa || "—"}</td>
            <td className={cellClass}>{row.responsable || "—"}</td>
            <td className={`${cellClass} text-right font-semibold`}>{decimal(row.totalBs)}</td>
            <td className={`${cellClass} text-right`}>{decimal(row.totalSus)}</td>
          </tr>
        ))}
      </TableCard>

      <Payables />

      {form && (
        <FinanceDialog
          title="Nuevo pago"
          onClose={close}
          footer={<button type="button" className={primaryButton} disabled={saving} onClick={() => void save()}>Aceptar</button>}
        >
          <div className="grid grid-cols-2 gap-3">
            <label className={labelClass}>Fecha: *<input className={fieldClass} type="date" value={form.fecha} onChange={(event) => set("fecha", event.target.value)} /></label>
            <label className={labelClass}>Nro. Documento:<input className={fieldClass} maxLength={100} value={form.nroDocumento} onChange={(event) => set("nroDocumento", event.target.value)} /></label>
          </div>
          <label className={labelClass}>Pagar a: *<input className={fieldClass} maxLength={200} value={form.pagarA} onChange={(event) => set("pagarA", event.target.value)} /></label>
          <div className="flex items-end gap-2">
            <label className={`${labelClass} flex-1`}>Concepto:
              <select className={fieldClass} value={form.idConcepto} onChange={(event) => set("idConcepto", event.target.value)}>
                <option value=""></option>
                {concepts.map((concept) => <option key={concept.id} value={concept.id}>{concept.nombre}</option>)}
              </select>
            </label>
            <button type="button" className={secondaryButton} title="Recargar" aria-label="Recargar" onClick={loadConcepts}><RotateCw size={15} /></button>
            <button type="button" className={secondaryButton} title="Agregar concepto" aria-label="Agregar concepto" onClick={() => setNewConcept((current) => current === null ? "" : null)}><Plus size={15} /></button>
          </div>
          {newConcept !== null && (
            <div className="flex items-end gap-2">
              <label className={`${labelClass} flex-1`}>Nuevo concepto: *<input className={fieldClass} autoFocus maxLength={200} value={newConcept} onChange={(event) => setNewConcept(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void addConcept(); }} /></label>
              <button type="button" className={secondaryButton} onClick={() => void addConcept()}>Agregar</button>
            </div>
          )}
          <label className={labelClass}>Glosa / Descripción:<textarea className={areaClass} rows={2} value={form.glosa} onChange={(event) => set("glosa", event.target.value)} /></label>
          <label className={labelClass}>Responsable de pago:
            <select className={fieldClass} value={form.responsable} onChange={(event) => set("responsable", event.target.value)}>
              <option value=""></option>
              {data?.responsables.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <table className="gf-paymethods w-full text-sm">
            <thead>
              <tr className="text-xs">
                <th className="px-1 py-1 text-left">Método de Pago</th>
                <th className="px-1 text-left">Referencia</th>
                <th className="px-1 text-right">Importe Bs *</th>
                <th className="text-right">Importe $us *</th>
              </tr>
            </thead>
            <tbody>
              {(["efectivo", "tarjeta"] as const).map((method) => (
                <tr key={method}>
                  <td className="py-1 font-semibold uppercase">{method}</td>
                  <td className="px-1"><input aria-label={`Referencia ${method}`} className={`${fieldClass} mt-0`} maxLength={200} value={form[`${method}Referencia`]} onChange={(event) => set(`${method}Referencia`, event.target.value)} /></td>
                  <td className="w-24 px-1">{amountInput(`${method}Bs`, `Importe Bs ${method}`)}</td>
                  <td className="w-24">{amountInput(`${method}Sus`, `Importe $us ${method}`)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 font-bold">
                <td colSpan={2} className="py-2 text-right">TOTAL IMPORTE:</td>
                <td className="px-1 text-right">{decimal(totalBs)}</td>
                <td className="text-right">{decimal(totalSus)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="text-xs text-slate-500">* Ingresa al menos un importe (Bs o $us).</p>
        </FinanceDialog>
      )}
    </div>
  );
}
