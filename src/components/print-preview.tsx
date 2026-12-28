"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FileDown, Printer, X } from "lucide-react";
import { datosHtml, esc, informeCartaHtml, fechaBo, notaHtml, seccionHtml, tablaHtml, type EmpresaCarta } from "@/lib/impresion/informe-carta";
import { empresaActual } from "@/lib/impresion/empresa-cliente";
import { desktopApi, desktopNotice, printDocument, savedPrinter, savePrinterChoice, type PaperFormat } from "@/lib/desktop";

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
export function PrintPreview({ title, html, onClose, toolbar }: { title: string; html: string; onClose: () => void; toolbar?: React.ReactNode }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const desktop = useSyncExternalStore(() => () => {}, () => desktopApi() !== null, () => false);
  const format: PaperFormat = /size:\s*(letter|8\.5in 11in|11in 8\.5in)/i.test(html) ? "letter" : "thermal";
  const options = { formato: format, landscape: /size:\s*(11in 8\.5in|[^;}]*landscape)/i.test(html) };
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
    const result = await printDocument(api, html, { ...options, deviceName: printer });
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
        {toolbar && <div className="flex justify-center gap-2 border-b border-slate-200 bg-slate-50 py-2">{toolbar}</div>}
        <iframe ref={frameRef} title={title} srcDoc={html} onLoad={(event) => fitSheet(event.currentTarget)} className="min-h-0 flex-1 bg-white" />
        {!desktop && <p className="border-t border-slate-200 bg-amber-50 px-4 py-1.5 text-center text-xs text-amber-900">Para guardar como PDF: toca <strong>Imprimir</strong> y elige <strong>«Guardar como PDF»</strong>.</p>}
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
  return esc(value);
}

const numeric = (value: string | number) => /^\s*(Bs\.?\s*)?-?\d[\d.,]*\s*%?\s*$/.test(String(value));

/**
 * Ancho de cada columna (en %) según lo que lleva: reparte en proporción al texto más largo (con tope),
 * para que códigos y cantidades no ocupen lo mismo que las descripciones.
 */
export function columnWidths(headers: string[], rows: Array<Array<string | number>>) {
  const weight = headers.map((header, index) => {
    const longest = rows.slice(0, 200).reduce((max, row) => Math.max(max, String(row[index] ?? "").length), 0);
    // La palabra más larga del encabezado (en mayúsculas) tampoco debe partirse.
    const word = header.split(/\s+/).reduce((max, part) => Math.max(max, part.length), 0);
    return Math.min(Math.max(longest, header.length * 0.8, word * 1.3, 5), 34);
  });
  const total = weight.reduce((sum, value) => sum + value, 0);
  const raw = weight.map((value) => Math.max(5, (value / total) * 100));
  const scale = 100 / raw.reduce((sum, value) => sum + value, 0);
  return raw.map((value) => Math.round(value * scale * 10) / 10);
}

// Informe tabular en hoja carta con el diseño de la factura (base compartida lib/impresion/informe-carta).
export function tableReportHtml(options: {
  company: string;
  title: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  summary: Array<[string, string]>;
  subtitle?: string;
  emp?: EmpresaCarta;
  /** Varias tablas en el mismo informe; si se pasa, reemplaza a headers/rows. */
  tables?: Array<{ titulo?: string; headers: string[]; rows: Array<Array<string | number>> }>;
}) {
  const emp = options.emp ?? empresaActual(options.company);
  const tables = options.tables ?? [{ headers: options.headers, rows: options.rows }];
  const most = Math.max(...tables.map((table) => table.headers.length));
  const table = ({ titulo, headers, rows }: (typeof tables)[number]) => {
    const widths = columnWidths(headers, rows);
    const columnas = headers.map((title, index) => ({
      titulo: title, ancho: widths[index],
      align: (rows.length > 0 && rows.every((row) => row[index] === "" || row[index] == null || numeric(row[index])) ? "r" : "l") as "r" | "l",
    }));
    return `${titulo ? seccionHtml(titulo) : ""}${tablaHtml({ columnas, filas: rows, vacio: "Sin registros", marcaAgua: emp.fondoCarta || emp.logo })}`;
  };
  const summary = options.summary.map(([label, value]): [string, string] => [label.endsWith(":") ? label : `${label}:`, value]);
  const half = Math.ceil(summary.length / 2);
  const html = informeCartaHtml({
    emp: { ...emp, ...(emp.razonSocial ? {} : { razonSocial: options.company, nombre: options.company }) },
    titulo: options.title, subtitulo: options.subtitle, horizontal: most >= 8,
    identificacion: [["FECHA:", fechaBo(new Date(), { soloFecha: true })]],
    cuerpo: [
      options.summary.length ? datosHtml({ izq: summary.slice(0, half), der: summary.slice(half), compacto: true }) : "",
      ...tables.map(table),
      notaHtml(`Total: ${tables.reduce((total, item) => total + item.rows.length, 0)} registro(s)`),
    ],
  });
  // Con muchas columnas se achica la letra para que ninguna quede cortada.
  return most >= 11 ? html.replace("</style>", ".products-table{font-size:7px}.products-table thead th{font-size:6px;padding:3px 2px}.products-table tbody td{padding:2px}</style>") : html;
}
