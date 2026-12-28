"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { FileSpreadsheet, FileText } from "lucide-react";
import { PrintPreview, tableReportHtml } from "@/components/print-preview";
import { exportXlsxTables, type Tabla } from "@/lib/export-xlsx";
import { fetchEmpresaImpresion } from "@/lib/impresion/empresa-cliente";
import { toast } from "@/lib/notify";

export type Informe = {
  title: string;
  tables: Tabla[];
  /** Filtros aplicados y totales: salen en la cabecera del PDF y al pie del Excel. */
  summary?: Array<[string, string]>;
};
export type FuenteInforme = () => Informe | Promise<Informe>;

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());

/** Excel y PDF de cualquier listado. La fuente entrega las filas ya filtradas (todas, no solo las que se ven). */
export function useExportar() {
  const [preview, setPreview] = useState<{ title: string; html: string } | null>(null);

  async function run(source: FuenteInforme, output: (report: Informe) => Promise<void>) {
    // Si hay mucho que juntar, avisa que está trabajando.
    const aviso = window.setTimeout(() => toast("Preparando el archivo…", "info"), 1500);
    try {
      const report = await source();
      if (!report.tables.some((table) => table.rows.length)) return toast("No hay datos para exportar.", "warning");
      await output(report);
    } catch (error) {
      toast(error instanceof Error ? error.message : "No se pudo exportar.", "error");
    } finally {
      window.clearTimeout(aviso);
    }
  }

  return {
    excel: (source: FuenteInforme) => void run(source, (report) =>
      exportXlsxTables(report.tables, `${report.title.toLowerCase().replace(/\s+/g, "_")}_${today()}`, report.title, report.summary)),
    pdf: (source: FuenteInforme) => void run(source, async (report) => {
      const emp = (await fetchEmpresaImpresion()) ?? undefined;
      const tables = report.tables.filter((table) => table.rows.length);
      setPreview({
        title: report.title,
        html: tableReportHtml({ company: emp?.nombre ?? "ORBIX", emp, title: report.title, headers: tables[0].headers, rows: tables[0].rows, tables, summary: report.summary ?? [] }),
      });
    }),
    preview: preview && createPortal(<PrintPreview title={preview.title} html={preview.html} onClose={() => setPreview(null)} />, document.body),
  };
}

const button = "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";

/** Los dos botones «Excel» y «PDF», iguales en todas las pantallas. */
export function BotonesExportar({ informe, disabled, className = "" }: { informe: FuenteInforme; disabled?: boolean; className?: string }) {
  const output = useExportar();
  return (
    <div className={`orbix-exportar flex shrink-0 gap-2 ${className}`}>
      <button type="button" disabled={disabled} onClick={() => output.excel(informe)} className={button}><FileSpreadsheet size={15} className="text-emerald-700" /> Excel</button>
      <button type="button" disabled={disabled} onClick={() => output.pdf(informe)} className={button}><FileText size={15} className="text-rose-700" /> PDF</button>
      {output.preview}
    </div>
  );
}

const cellText = (node: Node): string => node.nodeType === Node.TEXT_NODE ? node.textContent ?? "" : [...node.childNodes].map((child) => (child.nodeType === Node.ELEMENT_NODE ? ` ${cellText(child)}` : cellText(child))).join("");
const clean = (node: Node) => cellText(node).replace(/\s+/g, " ").trim();

/** Las tablas tal como están en pantalla (ya filtradas). El título sale del encabezado de la sección, si lo hay. */
export function leerTablas(container: Element | null): Tabla[] {
  return [...(container?.querySelectorAll("table") ?? [])].map((table) => {
    const headers = [...(table.tHead?.rows[0]?.cells ?? [])].map(clean);
    const keep = headers.map((header, index) => ({ header, index })).filter(({ header }) => header && !/^(Actualiza|Acciones|Acción)$/i.test(header));
    return {
      titulo: table.closest("section")?.querySelector("h2")?.textContent ?? undefined,
      headers: keep.map(({ header }) => header),
      rows: [...table.tBodies].flatMap((body) => [...body.rows])
        .filter((row) => row.cells.length === headers.length)
        .map((row) => keep.map(({ index }) => clean(row.cells[index]))),
    };
  });
}
