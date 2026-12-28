"use client";

import { useEffect, useState } from "react";
import { ReceiptText } from "lucide-react";
import { stackLabels } from "@/app/reportes/stack-labels";
import { BotonesExportar } from "@/components/exportar";

type Invoice = {
  id: number;
  numeroFactura: string | null;
  nombreCliente: string | null;
  metodoPago: string;
  tipoVenta: string;
  estado: string;
  fecha: string;
  montoTotal: number;
  sucursal: { nombre: string } | null;
};

const money = new Intl.NumberFormat("es-BO", {
  style: "currency",
  currency: "BOB",
});
const dateTime = new Intl.DateTimeFormat("es-BO", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/La_Paz",
});

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/facturas", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as {
          error?: string;
          invoices?: Invoice[];
        };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar las ventas.");
        if (active) setInvoices(result.invoices ?? []);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Error al cargar ventas.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-7 ga-root">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Ventas</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Comprobantes</h1>
        <p className="mt-2 text-sm text-slate-500">Notas de venta registradas en tus sucursales.</p>
        <BotonesExportar className="mt-3" informe={() => ({
          title: "Comprobantes",
          tables: [{ headers: ["Comprobante", "Estado", "Cliente", "Sucursal", "Fecha", "Pago", "Tipo", "Total"], rows: invoices.map((invoice) => [invoice.numeroFactura || `Venta #${invoice.id}`, invoice.estado, invoice.nombreCliente || "Consumidor final", invoice.sucursal?.nombre || "Sucursal", dateTime.format(new Date(invoice.fecha)), invoice.metodoPago, invoice.tipoVenta === "NOTA_VENTA" ? "No fiscal" : invoice.tipoVenta, Number(invoice.montoTotal).toFixed(2)]) }],
        })} />
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Cargando comprobantes…</div>
      ) : invoices.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center shadow-sm">
          <ReceiptText size={28} className="mx-auto text-slate-300" />
          <p className="mt-3 font-semibold text-slate-800">Todavía no hay comprobantes</p>
          <p className="mt-1 text-sm text-slate-500">Las ventas se mostrarán aquí al registrarse.</p>
        </section>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm ga-stack" style={stackLabels(["Comprobante", "Cliente", "Sucursal / fecha", "Pago", "Tipo", "Total"])}>
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Comprobante</th>
                  <th className="px-5 py-3 font-medium">Cliente</th>
                  <th className="px-5 py-3 font-medium">Sucursal / fecha</th>
                  <th className="px-5 py-3 font-medium">Pago</th>
                  <th className="px-5 py-3 font-medium">Tipo</th>
                  <th className="px-5 py-3 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td className="px-5 py-3.5">
                      <span className="block font-medium text-slate-800">
                        {invoice.numeroFactura || `Venta #${invoice.id}`}
                      </span>
                      <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${invoice.estado === "EMITIDA" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                        {invoice.estado}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{invoice.nombreCliente || "Consumidor final"}</td>
                    <td className="px-5 py-3.5 text-slate-500">
                      <span className="block">{invoice.sucursal?.nombre || "Sucursal"}</span>
                      <span className="mt-0.5 block text-xs">{dateTime.format(new Date(invoice.fecha))}</span>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{invoice.metodoPago}</td>
                    <td className="px-5 py-3.5">
                      <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${invoice.tipoVenta === "NOTA_VENTA" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-700"}`}>
                        {invoice.tipoVenta === "NOTA_VENTA" ? "No fiscal" : invoice.tipoVenta}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-slate-900">{money.format(invoice.montoTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
