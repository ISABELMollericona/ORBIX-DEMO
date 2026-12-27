import { escapeHtml } from "@/components/print-preview";
import { datosHtml, f2, informeCartaHtml, tablaHtml, totalesHtml, type EmpresaCarta } from "@/lib/impresion/informe-carta";
import { empresaActual } from "@/lib/impresion/empresa-cliente";

export type PrintOrder = {
  number: string;
  date: string;
  company: { name: string; nit: string; phone: string; address: string };
  supplier: { name: string; nit: string; phone: string; address: string };
  lines: Array<{ name: string; quantity: number; unitCost: number }>;
  discount: number;
};

const money = (value: number) => `Bs. ${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Formatos «Hoja Carta» y «Ticket» del pedido de compra, con la estructura de CHAVIX.
export function orderPrintHtml(order: PrintOrder, format: "letter" | "thermal") {
  const e = escapeHtml;
  const subtotal = order.lines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0);
  const total = Math.max(0, subtotal - order.discount);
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
<div class="sep"></div><div class="row"><span>Subtotal:</span><span>${money(subtotal)}</span></div>${order.discount > 0 ? `<div class="row"><span>Descuento:</span><span>${money(order.discount)}</span></div>` : ""}<div class="row"><strong>TOTAL:</strong><strong>${money(total)}</strong></div>
<div class="sep"></div><div class="c">Formato: Papel Térmico (80mm)<br>Generado por ORBIX</div>
<div class="c" style="margin-top:35px"><span style="border-top:1px solid #000;padding-top:3px">Firma / Sello</span></div>
</body></html>`;
  }
  const base = empresaActual(order.company.name);
  const emp: EmpresaCarta = {
    ...base,
    razonSocial: order.company.name || base.razonSocial, nombre: order.company.name || base.nombre,
    nit: order.company.nit || base.nit, direccion: order.company.address || base.direccion, telefono: order.company.phone || base.telefono,
  };
  return informeCartaHtml({
    emp, titulo: "PEDIDO DE COMPRA", identificacion: [["PEDIDO N°:", order.number]],
    cuerpo: [
      datosHtml({
        izq: [["PROVEEDOR:", order.supplier.name || "N/A"], ["NIT:", order.supplier.nit || "N/A"]],
        der: [["FECHA:", date], ["TELÉFONO:", order.supplier.phone || "N/A"], ["DIRECCIÓN:", order.supplier.address || "N/A"]],
      }),
      tablaHtml({
        columnas: [{ titulo: "Ítem", ancho: 8, align: "c" }, { titulo: "Producto", ancho: 44, align: "l" }, { titulo: "Cantidad", ancho: 12, align: "c" }, { titulo: "Precio unit.", ancho: 17, align: "r" }, { titulo: "Subtotal", ancho: 19, align: "r" }],
        filas: order.lines.map((line, index) => [index + 1, line.name, f2(line.quantity), f2(line.unitCost), f2(line.quantity * line.unitCost)]),
        marcaAgua: emp.fondoCarta || emp.logo,
      }),
      totalesHtml([
        ...(order.discount > 0 ? [["SUBTOTAL:", money(subtotal)] as [string, string], ["DESCUENTO:", money(order.discount)] as [string, string]] : []),
        ["TOTAL PEDIDO:", money(total), { grande: true }],
      ]),
    ],
  });
}
