import { datosHtml, esc, f2, imgSrc, fechaBo, informeCartaHtml, notaHtml, sonHtml, tablaHtml, totalesHtml, type EmpresaCarta } from "@/lib/impresion/informe-carta";
import { numeroEnLetras } from "@/lib/impresion/letras";
import { fechaTicket, ticketCss } from "@/lib/impresion/ventas-ticket";

export type PrintQuote = {
  id: number; nroCotizacion: string | null; nitCi: string | null; nombreCliente: string | null; glosa: string | null;
  importe: number; descuento: number; total: number; createdAt: string; estado: string;
  formaPago: string | null; ofertaValida: string | null; disposicionEntrega: string | null; lugarEntrega: string | null;
  sucursal: { nombre: string };
  detalles: Array<{ cantidad: number; precioUnitario: number; subtotal: number; producto: { nombre: string } }>;
};

/** Cotización en hoja carta con el diseño de la factura (no fiscal: sin QR ni firmas). */
export function quotePrintHtml(quote: PrintQuote, emp: EmpresaCarta) {
  const numero = quote.nroCotizacion ?? `COT-${quote.id}`;
  return informeCartaHtml({
    emp, titulo: "COTIZACIÓN", tituloVentana: `Cotización ${numero}`,
    identificacion: [["COTIZACIÓN N°:", numero]],
    pie: "Cotización sujeta a disponibilidad de stock. Precios en Bolivianos (Bs). No constituye factura.",
    cuerpo: [
      datosHtml({
        izq: [["CLIENTE:", quote.nombreCliente ?? "CONSUMIDOR FINAL"], ["NIT/CI/CEX:", quote.nitCi ?? "—"], ["FORMA DE PAGO:", quote.formaPago ?? "—"]],
        der: [["FECHA:", fechaBo(quote.createdAt)], ["SUCURSAL:", quote.sucursal.nombre], ["OFERTA VÁLIDA:", quote.ofertaValida ?? "—"], ["DISPOSICIÓN DE ENTREGA:", quote.disposicionEntrega ?? "—"], ["LUGAR DE ENTREGA:", quote.lugarEntrega ?? "—"]],
      }),
      tablaHtml({
        columnas: [{ titulo: "Producto", ancho: 52, align: "l" }, { titulo: "Cantidad", ancho: 12, align: "c" }, { titulo: "P. Unitario", ancho: 18, align: "r" }, { titulo: "Subtotal", ancho: 18, align: "r" }],
        filas: quote.detalles.map((d) => [d.producto.nombre, f2(d.cantidad), f2(d.precioUnitario, emp.decimales), f2(d.subtotal, emp.decimales)]),
        marcaAgua: emp.fondoCarta || emp.logo,
      }),
      totalesHtml([["IMPORTE", "Bs. " + f2(quote.importe, emp.decimales)], ["DESCUENTO", "Bs. " + f2(quote.descuento, emp.decimales)], ["TOTAL:", "Bs. " + f2(quote.total, emp.decimales), { grande: true }]]),
      sonHtml(numeroEnLetras(quote.total)),
      quote.glosa ? notaHtml(quote.glosa, "Observaciones:") : "",
    ],
  });
}

/** Cotización en ticket, con el mismo diseño que el ticket de la factura (sin datos fiscales). */
export function quoteTicketHtml(quote: PrintQuote, emp: EmpresaCarta, { widthMm = 80, offsetMm = 0 }: { widthMm?: number; offsetMm?: number } = {}) {
  const numero = quote.nroCotizacion ?? `COT-${quote.id}`;
  const dec = emp.decimales;
  const nombre = emp.nombreNegocio || emp.razonSocial;
  const logo = emp.incluirLogo ? imgSrc(emp.logo) : "";
  const dato = (label: string, value: string) => `<tr><td class="lbl">${label}</td><td class="val">${esc(value)}</td></tr>`;
  const total = (label: string, value: number) => `<tr><td class="lbl">${label}</td><td class="currency">Bs</td><td class="val">${f2(value, dec)}</td></tr>`;
  const items = quote.detalles.map((d) => `<div class="item"><div class="product-name">${esc(d.producto.nombre)}</div>
<table><tr><td class="quantity">${f2(d.cantidad, 2)} X ${f2(d.precioUnitario, dec)}</td><td class="subtotal">${f2(d.subtotal, dec)}</td></tr></table></div>`).join("");
  const ajuste = offsetMm ? `@media print{body{position:relative;left:${offsetMm}mm}}` : "";
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(`Cotización ${numero}`)}</title><style>${ticketCss(widthMm)}${ajuste}</style></head><body><div class="ticket">
<div class="ticket-header">
${logo ? `<div><img src="${esc(logo)}" alt="Logo" onerror="this.parentNode.remove()"></div>` : ""}
<h2>COTIZACIÓN</h2>
<p class="business-name">${esc(nombre)}</p>
${emp.razonSocial !== nombre ? `<p>${esc(emp.razonSocial)}</p>` : ""}
<p class="branch">${esc(quote.sucursal.nombre)}</p>
${emp.direccion ? `<p>${esc(emp.direccion)}</p>` : ""}
${emp.telefono ? `<p>Tel. ${esc(emp.telefono)}</p>` : ""}
${emp.ciudad ? `<p>${esc(emp.ciudad)} - Bolivia</p>` : ""}
</div>
<hr class="sep">
<table class="fiscal-info"><tr><td colspan="2" class="center-line">NIT: ${esc(emp.nit)}</td></tr><tr><td colspan="2" class="center-line">COTIZACIÓN N°: ${esc(numero)}</td></tr></table>
<hr class="sep">
<table class="client-info">${dato("NOMBRE/RAZÓN SOCIAL:", quote.nombreCliente ?? "CONSUMIDOR FINAL")}${dato("NIT/CI/CEX:", quote.nitCi ?? "—")}${dato("FECHA:", fechaTicket(quote.createdAt))}${quote.formaPago ? dato("FORMA DE PAGO:", quote.formaPago) : ""}${quote.ofertaValida ? dato("OFERTA VÁLIDA:", quote.ofertaValida) : ""}${quote.disposicionEntrega ? dato("DISPOSICIÓN ENTREGA:", quote.disposicionEntrega) : ""}${quote.lugarEntrega ? dato("LUGAR DE ENTREGA:", quote.lugarEntrega) : ""}</table>
<hr class="sep">
<div class="detail-heading">DETALLE</div>
${items}
<hr class="sep">
<table class="total-row">${total("SUBTOTAL", quote.importe)}${total("DESCUENTO", quote.descuento)}${total("TOTAL", quote.total)}</table>
<hr class="sep">
<div class="text">Son: ${esc(numeroEnLetras(quote.total))}</div>
<hr class="sep">
${quote.glosa ? `<div class="text">Observaciones: ${esc(quote.glosa)}</div>` : ""}
<div class="text">Cotización sujeta a disponibilidad de stock. No constituye factura.</div>
</div></body></html>`;
}
