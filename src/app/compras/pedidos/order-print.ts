import { escapeHtml } from "@/components/print-preview";

export type PrintOrder = {
  number: string;
  date: string;
  company: { name: string; nit: string; phone: string; address: string };
  supplier: { name: string; nit: string; phone: string; address: string };
  lines: Array<{ name: string; quantity: number; unitCost: number }>;
};

const money = (value: number) => `Bs. ${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Formatos «Hoja Carta» y «Ticket» del pedido de compra, con la estructura de CHAVIX.
export function orderPrintHtml(order: PrintOrder, format: "letter" | "thermal") {
  const e = escapeHtml;
  const subtotal = order.lines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0);
  const date = new Date(order.date).toLocaleDateString("es-BO", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/La_Paz" });
  const orNA = (value: string) => e(value || "N/A");
  if (format === "thermal") {
    return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Pedido de compra</title><style>
*{margin:0;padding:0;box-sizing:border-box}body{font-family:'Courier New',monospace;font-size:10px;width:80mm;padding:5mm;margin:0 auto}
.c{text-align:center}.sep{border-top:1px dashed #000;margin:5px 0}.row{display:flex;justify-content:space-between;gap:6px}h1{font-size:13px}@page{margin:0}
</style></head><body>
<div class="c"><h1>${e(order.company.name)}</h1>NIT: ${orNA(order.company.nit)}<br>Tel: ${orNA(order.company.phone)}<br>${orNA(order.company.address)}</div><div class="sep"></div>
<div class="c"><strong>PEDIDO DE COMPRA</strong><br>No. ${e(order.number)}<br>${date}</div><div class="sep"></div>
<strong>Proveedor</strong><br>${orNA(order.supplier.name)}<br>NIT: ${orNA(order.supplier.nit)}<div class="sep"></div>
${order.lines.map((line) => `<div class="row"><span>${line.quantity}</span><span style="flex:1">${e(line.name.slice(0, 20))}</span><span>${money(line.quantity * line.unitCost)}</span></div><div style="color:#666">@ ${money(line.unitCost)}</div>`).join("")}
<div class="sep"></div><div class="row"><span>Subtotal:</span><span>${money(subtotal)}</span></div><div class="row"><strong>TOTAL:</strong><strong>${money(subtotal)}</strong></div>
<div class="sep"></div><div class="c">Formato: Papel Térmico (80mm)<br>Generado por ORBIX</div>
<div class="c" style="margin-top:35px"><span style="border-top:1px solid #000;padding-top:3px">Firma / Sello</span></div>
</body></html>`;
  }
  const party = (label: string, data: PrintOrder["company"]) =>
    `<div class="party"><b>${label}</b><div><strong>${orNA(data.name)}</strong></div><div>NIT: ${orNA(data.nit)}</div><div>Dirección: ${orNA(data.address)}</div><div>Teléfono: ${orNA(data.phone)}</div></div>`;
  return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Pedido de compra</title><style>
*{margin:0;padding:0;box-sizing:border-box}body{font-family:'Segoe UI',Arial,sans-serif;font-size:12px;color:#2c3e50;padding:10mm}
.header{display:flex;justify-content:space-between;border-bottom:3px solid #2c3e50;padding-bottom:10px}h1{font-size:19px}.doc{text-align:right}.doc b{font-size:15px}
.parties{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:14px 0}table{width:100%;border-collapse:collapse}th{background:#2c3e50;color:#fff;padding:6px;text-align:left}
td{border-bottom:1px solid #ddd;padding:6px}.n{text-align:right}.totals{margin-top:12px;text-align:right}.footer{margin-top:30px;text-align:center;color:#999;font-size:10px}
@page{size:letter;margin:10mm}@media print{body{padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body>
<div class="header"><div><h1>${e(order.company.name)}</h1><p>NIT: ${orNA(order.company.nit)}</p><p>Teléfono: ${orNA(order.company.phone)}</p><p>Dirección: ${orNA(order.company.address)}</p></div>
<div class="doc"><b>PEDIDO DE COMPRA</b><div>#${e(order.number)}</div><div>${date}</div></div></div>
<div class="parties">${party("PROVEEDOR:", order.supplier)}${party("EMPRESA COMPRADORA:", order.company)}</div>
<table><thead><tr><th>Ítem</th><th>Producto</th><th class="n">Cantidad</th><th class="n">Precio Unit.</th><th class="n">Subtotal</th></tr></thead><tbody>
${order.lines.map((line, index) => `<tr><td>${index + 1}</td><td><strong>${e(line.name)}</strong></td><td class="n">${line.quantity.toFixed(2)}</td><td class="n">${money(line.unitCost)}</td><td class="n"><strong>${money(line.quantity * line.unitCost)}</strong></td></tr>`).join("")}
</tbody></table>
<div class="totals"><p>Subtotal: ${money(subtotal)}</p><p><strong>TOTAL PEDIDO: ${money(subtotal)}</strong></p></div>
<div class="footer">Formato: Hoja Carta · Generado por ORBIX SISTEMA DE FACTURACIÓN</div>
</body></html>`;
}
