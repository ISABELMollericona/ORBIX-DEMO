"use client";

import { PlusCircle, Printer, ReceiptText, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { desktopApi, desktopNotice, printDocument, savedPrinter, savedTicketPrinter } from "@/lib/desktop";
import { empresaActual, fetchEmpresaImpresion } from "@/lib/impresion/empresa-cliente";
import { comprobanteTicketHtml } from "@/lib/impresion/ventas-ticket";

// Equivalente al modal de ticket que CHAVIX abre después de vender.
/** `html`: ticket provisional de una venta que todavía no se envió. */
export type Ticket = { id: number; change: number; html?: string };
export type Company = { nombre: string; nit: string; direccion: string; telefono: string };

export function TicketDialog({ ticket, onClose }: { ticket: Ticket; onClose: () => void }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [html, setHtml] = useState(ticket.html ?? "");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (ticket.html) return;
    let active = true;
    void Promise.all([fetch(`/api/facturas/${ticket.id}`, { cache: "no-store" }), fetchEmpresaImpresion()])
      .then(async ([response, company]) => {
        if (!response.ok) throw new Error();
        const { invoice } = await response.json();
        if (active) setHtml(comprobanteTicketHtml(invoice, company ?? empresaActual(), { widthMm: savedTicketPrinter()?.widthMm }));
      })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [ticket.id, ticket.html, attempt]);

  async function print() {
    const api = desktopApi();
    if (!api) {
      frameRef.current?.contentWindow?.print();
      return;
    }
    desktopNotice("Enviando a la impresora…");
    const result = await printDocument(api, html, { formato: "thermal", deviceName: savedPrinter("thermal") });
    desktopNotice(result.ok ? "Enviado a la impresora" : `No se pudo imprimir: ${result.error ?? "error desconocido"}`, 5000);
  }

  return (
    <div className="orbix-modal-overlay fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4">
      <div role="dialog" aria-modal="true" aria-label="Nota de Venta" className="orbix-modal gb-ticket flex h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-lg bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-[var(--orbix-brand)] px-4 py-3 text-white">
          <span className="flex items-center gap-2 text-sm font-bold"><ReceiptText size={16} /> {ticket.html ? "Venta guardada: se enviará al volver internet" : "Nota de Venta"}</span>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded p-1 hover:bg-white/15"><X size={18} /></button>
        </div>
        <div className="flex min-h-0 flex-1 justify-center bg-slate-100 p-3">
          {html ? (
            <iframe ref={frameRef} title="Ticket" srcDoc={html} className="h-full w-full max-w-[340px] bg-white" />
          ) : failed ? (
            <div className="self-center text-center text-sm text-slate-600">
              <p>La venta #{ticket.id} quedó registrada, pero no se pudo cargar el ticket.</p>
              <button type="button" onClick={() => { setFailed(false); setAttempt((value) => value + 1); }} className="mt-3 h-9 rounded-md border border-slate-300 bg-white px-4 font-semibold">Reintentar</button>
            </div>
          ) : (
            <p className="self-center text-sm text-slate-500">Cargando ticket…</p>
          )}
        </div>
        <p className="border-t border-slate-200 px-4 py-2 text-right text-sm font-bold text-slate-800">Cambio: Bs {ticket.change.toFixed(2)}</p>
        <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">
          <button type="button" disabled={!html} onClick={() => void print()} className="flex h-10 items-center gap-2 rounded-md bg-emerald-600 px-5 text-sm font-bold text-white disabled:opacity-50"><Printer size={16} /> Imprimir</button>
          <button type="button" onClick={onClose} className="flex h-10 items-center gap-2 rounded-md bg-[var(--orbix-brand)] px-5 text-sm font-bold text-white"><PlusCircle size={16} /> Nueva Venta</button>
        </div>
      </div>
    </div>
  );
}
