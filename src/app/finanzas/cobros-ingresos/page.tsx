"use client";

import { useCallback, useEffect, useState } from "react";
import { CirclePlus } from "lucide-react";
import { toast } from "@/lib/notify";
import {
  FinanceDialog, FinanceHeader, TableCard, api, areaClass, cellClass, decimal, errorText, fieldClass,
  labelClass, primaryButton, secondaryButton, shortDate,
} from "../finance-ui";
import { Receivables } from "./receivables";
import { BotonesExportar } from "@/components/exportar";

type Collection = {
  id: number; numeroFactura: string; cliente: string; monto: number; medioPago: string;
  referencia: string | null; observaciones: string | null; createdAt: string;
};
type Data = { cobros: Collection[]; total: number };

const emptyForm = { numeroFactura: "", cliente: "", monto: "", medioPago: "", referencia: "", observaciones: "" };

export default function CollectionsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState<typeof emptyForm | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    api<Data>("/api/finanzas/cobros/ingresos").then(setData).catch((error) => toast(errorText(error), "error"));
  }, []);
  useEffect(load, [load]);
  const close = useCallback(() => setForm(null), []);
  const set = (key: keyof typeof emptyForm, value: string) => setForm((current) => current && { ...current, [key]: value });

  async function save() {
    if (!form) return;
    if (!form.numeroFactura.trim()) return toast("Ingrese el número de factura", "warning");
    if (!form.cliente.trim()) return toast("Ingrese el nombre del cliente", "warning");
    if (!(Number(form.monto) > 0)) return toast("El monto debe ser mayor a cero", "warning");
    if (!form.medioPago) return toast("Seleccione el medio de pago", "warning");
    setSaving(true);
    try {
      await api("/api/finanzas/cobros/ingresos", form);
      setForm(null);
      toast("Cobro registrado correctamente", "success");
      load();
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <FinanceHeader title="Cobros e Ingresos" subtitle="Registro de pagos recibidos de clientes">
        <button type="button" className={primaryButton} onClick={() => setForm(emptyForm)}><CirclePlus size={16} /> Registrar Cobro</button>
      </FinanceHeader>

      <div className="flex justify-end"><BotonesExportar disabled={!data} informe={() => ({
        title: "Cobros registrados",
        tables: [{ headers: ["#", "Factura", "Cliente", "Monto", "Medio de Pago", "Referencia", "Fecha", "Observaciones"], rows: (data?.cobros ?? []).map((row, index) => [index + 1, row.numeroFactura, row.cliente, row.monto.toFixed(2), row.medioPago, row.referencia ?? "", shortDate(row.createdAt), row.observaciones ?? ""]) }],
        summary: [["Total", `Bs ${decimal(data?.total ?? 0)}`]],
      })} /></div>

      <TableCard
        title="Cobros Registrados"
        extra={<span>Total: Bs. {decimal(data?.total ?? 0)}</span>}
        headers={["#", "Factura", "Cliente", "Monto", "Medio de Pago", "Referencia", "Fecha", "Observaciones"]}
        rightFrom={["Monto"]}
        empty={!data ? "Cargando..." : data.cobros.length === 0 ? "Sin registros" : null}
      >
        {data?.cobros.map((row, index) => (
          <tr key={row.id}>
            <td className={cellClass}>{index + 1}</td>
            <td className={`${cellClass} font-semibold`}>{row.numeroFactura}</td>
            <td className={cellClass}>{row.cliente}</td>
            <td className={`${cellClass} text-right font-semibold`}>{decimal(row.monto)}</td>
            <td className={cellClass}>{row.medioPago}</td>
            <td className={cellClass}>{row.referencia || "—"}</td>
            <td className={cellClass}>{shortDate(row.createdAt)}</td>
            <td className={cellClass}>{row.observaciones || "—"}</td>
          </tr>
        ))}
      </TableCard>

      <Receivables />

      {form && (
        <FinanceDialog
          title="Registrar Cobro"
          onClose={close}
          footer={<>
            <button type="button" className={secondaryButton} onClick={close}>Cancelar</button>
            <button type="button" className={primaryButton} disabled={saving} onClick={() => void save()}>Registrar Cobro</button>
          </>}
        >
          <label className={labelClass}>Factura *<input className={fieldClass} maxLength={50} placeholder="Ej: FV-001" value={form.numeroFactura} onChange={(event) => set("numeroFactura", event.target.value)} /></label>
          <label className={labelClass}>Cliente *<input className={fieldClass} maxLength={200} placeholder="Nombre del cliente" value={form.cliente} onChange={(event) => set("cliente", event.target.value)} /></label>
          <label className={labelClass}>Monto *
            <span className="flex items-center gap-2"><span className="mt-1 text-sm text-slate-500">Bs.</span><input className={fieldClass} type="number" min="0.01" step="0.01" placeholder="0.00" value={form.monto} onChange={(event) => set("monto", event.target.value)} /></span>
          </label>
          <label className={labelClass}>Medio de Pago *
            <select className={fieldClass} value={form.medioPago} onChange={(event) => set("medioPago", event.target.value)}>
              <option value="">Seleccionar...</option>
              <option value="EFECTIVO">Efectivo</option>
              <option value="TRANSFERENCIA">Transferencia</option>
              <option value="QR">QR / Móvil</option>
              <option value="TARJETA">Tarjeta</option>
              <option value="CHEQUE">Cheque</option>
            </select>
          </label>
          <label className={labelClass}>Referencia de Pago<input className={fieldClass} maxLength={200} placeholder="Ej: Ref. 12345 o número de transferencia" value={form.referencia} onChange={(event) => set("referencia", event.target.value)} /></label>
          <label className={labelClass}>Observaciones<textarea className={areaClass} rows={2} placeholder="Notas adicionales..." value={form.observaciones} onChange={(event) => set("observaciones", event.target.value)} /></label>
        </FinanceDialog>
      )}
    </div>
  );
}
