"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FileDown, Printer, X } from "lucide-react";
import { desktopApi, desktopNotice, savedPrinter, savePrinterChoice, type PaperFormat } from "@/lib/desktop";

// En teléfono y tablet la hoja se encoge para verse entera. El estilo es solo de pantalla: el papel no cambia.
function fitSheet(frame: HTMLIFrameElement) {
  const page = frame.contentDocument?.documentElement;
  if (!page || !window.matchMedia("(max-width: 1023.98px) and (pointer: coarse)").matches) return;
  const { scrollWidth, clientWidth } = page;
  if (scrollWidth <= clientWidth + 1) return;
  const style = frame.contentDocument!.createElement("style");
  style.textContent = `@media screen { html { zoom: ${clientWidth / scrollWidth}; } }`;
  frame.contentDocument!.head.append(style);
}

// Vista previa de impresión, como el modal chavixVista de CHAVIX.
export function PrintPreview({ title, html, onClose }: { title: string; html: string; onClose: () => void }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const desktop = useSyncExternalStore(() => () => {}, () => desktopApi() !== null, () => false);
  const format: PaperFormat = /size:\s*letter/i.test(html) ? "letter" : "thermal";
  const options = { formato: format, landscape: /size:[^;}]*landscape/i.test(html) };
  const [printers, setPrinters] = useState<{ name: string; isDefault: boolean }[]>([]);
  const [printer, setPrinter] = useState("");

  useEffect(() => {
    const api = desktopApi();
    if (!api) return;
    void api.listPrinters().then((list) => {
      setPrinters(list);
      setPrinter(savedPrinter(format));
    });
  }, [format]);

  async function print() {
    const api = desktopApi();
    if (!api) {
      frameRef.current?.contentWindow?.print();
      return;
    }
    desktopNotice("Enviando a la impresora…");
    const result = await api.printSilent(html, { ...options, deviceName: printer });
    desktopNotice(result.ok ? "Enviado a la impresora" : `No se pudo imprimir: ${result.error ?? "error desconocido"}`, 5000);
  }

  async function savePdf() {
    const api = desktopApi();
    if (!api) return;
    const result = await api.savePdf(html, options, `${title} ${new Date().toISOString().slice(0, 10)}`);
    if (result.cancelado) return;
    desktopNotice(result.ok ? `PDF guardado en: ${result.ruta}` : `No se pudo generar el PDF: ${result.error}`, 5000);
  }

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/60 p-4">
      <section role="dialog" aria-modal="true" aria-label={title} className="flex h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <header className="flex items-center justify-between bg-slate-800 px-4 py-2.5 text-white">
          <h2 className="text-sm font-bold uppercase">{title}</h2>
          <button type="button" className="orbix-print-close" aria-label="Cerrar" onClick={onClose}><X size={18} /></button>
        </header>
        <iframe ref={frameRef} title={title} srcDoc={html} onLoad={(event) => fitSheet(event.currentTarget)} className="min-h-0 flex-1 bg-white" />
        <footer className="flex flex-wrap justify-center gap-3 border-t border-slate-200 bg-slate-50 py-3">
          {desktop && (
            <select
              aria-label="Impresora"
              value={printer}
              onChange={(event) => { setPrinter(event.target.value); savePrinterChoice(format, event.target.value); }}
              className="h-9 max-w-64 rounded-md border border-slate-300 bg-white px-2 text-sm"
            >
              <option value="">(Predeterminada de Windows)</option>
              {printers.map((item) => <option key={item.name} value={item.name}>{item.name}{item.isDefault ? " ★" : ""}</option>)}
            </select>
          )}
          <button type="button" onClick={() => void print()} className="inline-flex h-9 items-center gap-2 rounded-md bg-green-600 px-5 text-sm font-semibold text-white">
            <Printer size={15} /> Imprimir
          </button>
          {desktop && (
            <button type="button" onClick={() => void savePdf()} className="inline-flex h-9 items-center gap-2 rounded-md bg-sky-700 px-5 text-sm font-semibold text-white">
              <FileDown size={15} /> Guardar PDF
            </button>
          )}
          <button type="button" onClick={onClose} className="h-9 rounded-md bg-slate-500 px-5 text-sm font-semibold text-white">Cerrar</button>
        </footer>
      </section>
    </div>
  );
}

export function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

// Informe tabular en hoja carta, con la misma estructura que generarVentanaImpresionCompras de CHAVIX.
export function tableReportHtml(options: {
  company: string;
  title: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  summary: Array<[string, string]>;
}) {
  const now = new Date();
  const date = now.toLocaleDateString("es-BO", { year: "numeric", month: "long", day: "numeric" });
  const time = now.toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" });
  const wide = options.headers.length >= 8;
  const cell = (value: string | number) =>
    `<td${/^\s*-?\d[\d.,]*\s*$/.test(String(value)) ? ' style="text-align:right"' : ""}>${escapeHtml(value)}</td>`;
  return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>${escapeHtml(options.title)}</title><style>
*{margin:0;padding:0;box-sizing:border-box}
th,td{overflow-wrap:break-word}th{white-space:nowrap}thead{display:table-header-group}tr{page-break-inside:avoid}
body{font-family:'Segoe UI',Arial,sans-serif;font-size:11px;width:100%;max-width:${wide ? "277mm" : "210mm"};margin:0 auto;padding:8mm 6mm;color:#000}
.header{display:flex;justify-content:space-between;margin-bottom:12px;padding-bottom:8px;border-bottom:2px solid #003366}
.empresa{font-size:18px;font-weight:bold;color:#003366}.sub{font-size:11px;color:#666}.fecha{text-align:right;font-size:10px;color:#666}
.titulo{font-size:15px;font-weight:bold;text-align:center;color:#003366;margin:10px 0 8px;text-transform:uppercase;letter-spacing:1px}
.resumen{background:#f5f7fa;border:1px solid #dce3ea;border-radius:4px;padding:8px 12px;margin-bottom:10px;display:grid;grid-template-columns:repeat(3,1fr);gap:4px 16px}
.item{display:flex;justify-content:space-between;font-size:10px}.item b{color:#003366}
table{width:100%;border-collapse:collapse}thead{background:#003366;color:#fff}th{padding:6px 8px;text-align:left;font-size:10px}
td{padding:5px 8px;font-size:10px;border-bottom:1px solid #eee}
.pie{margin-top:20px;text-align:center;font-size:9px;color:#999;border-top:1px solid #ddd;padding-top:8px}
@page{size:letter ${wide ? "landscape" : "portrait"};margin:10mm}@media print{body{padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body>
<div class="header"><div><div class="empresa">${escapeHtml(options.company)}</div><div class="sub">Sistema de Gestión</div></div><div class="fecha"><div>${date}</div><div>${time}</div></div></div>
<div class="titulo">${escapeHtml(options.title)}</div>
<div class="resumen">${options.summary.map(([label, value]) => `<div class="item"><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b></div>`).join("")}</div>
<table><thead><tr>${options.headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr></thead>
<tbody>${options.rows.map((row) => `<tr>${row.map(cell).join("")}</tr>`).join("")}</tbody></table>
<div class="pie">Total: ${options.rows.length} registro(s) | Generado por Sistema ORBIX | ${date} ${time}</div>
</body></html>`;
}
