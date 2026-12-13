import { escapeHtml, tableReportHtml } from "@/components/print-preview";
import type { Line } from "./purchase-types";

export type PrintPurchase = {
  company: string;
  nit: string;
  supplier: string;
  invoiceNumber: string;
  invoiceDate: string;
  discount: number;
  total: number;
  observation: string;
  lines: Line[];
};

// Formatos «Hoja Carta» y «Ticket» del registro de compra, con la estructura de CHAVIX.
export function purchasePrintHtml(purchase: PrintPurchase, format: "letter" | "thermal") {
  const rows = purchase.lines.flatMap((line) =>
    (line.lots.length ? line.lots : [{ number: "", expiryDate: "", quantity: line.quantity }]).map((lot) => ({
      name: line.name,
      brand: line.brand,
      quantity: lot.quantity,
      unitCost: line.unitCost,
      subtotal: lot.quantity * line.unitCost,
      lot: lot.number || "-",
      expiry: lot.expiryDate || "-",
    })),
  );
  const summary: Array<[string, string]> = [
    ["NIT Proveedor", purchase.nit || "-"],
    ["Razón Social", purchase.supplier || "-"],
    ["Nro. Factura", purchase.invoiceNumber || "-"],
    ["Fecha Factura", purchase.invoiceDate || "-"],
    ["Descuento", `Bs ${purchase.discount.toFixed(2)}`],
    ["Total a Pagar", `Bs ${purchase.total.toFixed(2)}`],
    ["Observación", purchase.observation || "-"],
  ];
  if (format === "letter") {
    return tableReportHtml({
      company: purchase.company,
      title: "REGISTRO DE COMPRA",
      headers: ["Producto", "Cantidad", "P. Unitario", "Subtotal", "Nro. Lote", "Vencimiento"],
      rows: rows.map((row) => [row.name, row.quantity, `Bs ${row.unitCost.toFixed(2)}`, `Bs ${row.subtotal.toFixed(2)}`, row.lot, row.expiry]),
      summary,
    });
  }
  const e = escapeHtml;
  return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Registro de compra</title><style>
*{margin:0;padding:0;box-sizing:border-box}body{font-family:'Courier New',monospace;font-size:10px;font-weight:bold;width:80mm;padding:3mm 6mm;margin:0 auto}
.c{text-align:center}.sep{border-top:1px dashed #000;margin:4px 0}.row{display:flex;justify-content:space-between;gap:6px;font-size:9px}
.cols{display:grid;grid-template-columns:15mm 9mm 12mm 13mm 1fr;column-gap:1.5mm;font-size:9px}.it{border-bottom:1px dashed #000;padding:1px 0}@page{margin:0}
</style></head><body>
<div class="c" style="font-size:12px">${e(purchase.company)}</div><div class="c">REGISTRO DE COMPRA</div><div class="sep"></div>
<div class="row"><span>Fecha emisión:</span><span>${new Date().toLocaleString("es-BO", { timeZone: "America/La_Paz" })}</span></div>
${summary.map(([label, value]) => `<div class="row"><span>${e(label)}:</span><span>${e(value)}</span></div>`).join("")}
<div class="sep"></div><div class="cols"><span>VTO.</span><span>CANT.</span><span>P.UNIT.</span><span>SUBTOTAL</span><span>NRO.LOTE</span></div>
${rows.map((row) => `<div class="it"><div>${e(row.name)}${row.brand ? ` (${e(row.brand)})` : ""}</div><div class="cols"><span>${e(row.expiry)}</span><span>${row.quantity.toFixed(2)}</span><span>${row.unitCost.toFixed(2)}</span><span>${row.subtotal.toFixed(2)}</span><span>${e(row.lot)}</span></div></div>`).join("")}
<div class="sep"></div><div class="c">${rows.length} línea(s) — Sistema ORBIX</div>
</body></html>`;
}
