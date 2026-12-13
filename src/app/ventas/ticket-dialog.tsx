"use client";

import { PlusCircle, Printer, ReceiptText, X } from "lucide-react";
import { printPage } from "@/lib/desktop";

// Equivalente al modal de ticket que CHAVIX abre después de vender.
export type Ticket = {
  id: number;
  date: string;
  customerName: string;
  customerDocument: string;
  lines: Array<{ name: string; quantity: number; price: number; subtotal: number }>;
  discount: number;
  total: number;
  cash: number;
  qr: number;
  change: number;
};
export type Company = { nombre: string; nit: string; direccion: string; telefono: string };

export function TicketDialog({ ticket, company, onClose }: { ticket: Ticket; company: Company; onClose: () => void }) {
  return (
    <div className="orbix-modal-overlay fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4">
      <style jsx global>{`
        @media print {
          body * { visibility: hidden !important; }
          .sale-ticket, .sale-ticket * { visibility: visible !important; }
          .sale-ticket { position: fixed !important; top: 0; left: 0; width: 80mm !important; padding: 4mm !important; }
        }
      `}</style>
      <div role="dialog" aria-modal="true" aria-label="Nota de Venta" className="orbix-modal gb-ticket flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-lg bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-[var(--orbix-brand)] px-4 py-3 text-white">
          <span className="flex items-center gap-2 text-sm font-bold"><ReceiptText size={16} /> Nota de Venta</span>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded p-1 hover:bg-white/15"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto bg-slate-100 p-4">
          <article className="sale-ticket mx-auto w-full max-w-[300px] bg-white p-4 font-mono text-[11px] leading-4 text-black">
            <header className="text-center">
              <p className="font-bold">{company.nombre || "ORBIX"}</p>
              {company.nit && <p>NIT: {company.nit}</p>}
              {company.direccion && <p>{company.direccion}</p>}
              {company.telefono && <p>Tel: {company.telefono}</p>}
              <p className="mt-2 font-bold">NOTA DE VENTA #{ticket.id}</p>
              <p>{ticket.date}</p>
            </header>
            <p className="mt-2 border-t border-dashed border-black pt-2">Cliente: {ticket.customerName}</p>
            {ticket.customerDocument && <p>NIT/CI: {ticket.customerDocument}</p>}
            <table className="mt-2 w-full border-y border-dashed border-black">
              <tbody>
                {ticket.lines.map((line, index) => (
                  <tr key={index} className="align-top">
                    <td className="py-0.5 pr-2">{line.name}<br />{line.quantity} x {line.price.toFixed(2)}</td>
                    <td className="py-0.5 text-right">{line.subtotal.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="mt-2 grid grid-cols-2">
              {ticket.discount > 0 && (<><dt>Descuento</dt><dd className="text-right">-{ticket.discount.toFixed(2)}</dd></>)}
              <dt className="font-bold">TOTAL Bs</dt><dd className="text-right font-bold">{ticket.total.toFixed(2)}</dd>
              {ticket.cash > 0 && (<><dt>Efectivo</dt><dd className="text-right">{ticket.cash.toFixed(2)}</dd></>)}
              {ticket.qr > 0 && (<><dt>QR / Billetera</dt><dd className="text-right">{ticket.qr.toFixed(2)}</dd></>)}
              <dt>Cambio</dt><dd className="text-right">{ticket.change.toFixed(2)}</dd>
            </dl>
          </article>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">
          <button type="button" onClick={() => void printPage("thermal")} className="flex h-10 items-center gap-2 rounded-md bg-emerald-600 px-5 text-sm font-bold text-white"><Printer size={16} /> Imprimir</button>
          <button type="button" onClick={onClose} className="flex h-10 items-center gap-2 rounded-md bg-[var(--orbix-brand)] px-5 text-sm font-bold text-white"><PlusCircle size={16} /> Nueva Venta</button>
        </div>
      </div>
    </div>
  );
}
