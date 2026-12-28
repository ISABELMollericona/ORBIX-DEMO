/**
 * Comprobantes de venta en ticket térmico: mismo diseño que facturas/ticket.blade.php de CHAVIX.
 * Sin QR: ORBIX todavía no guarda ni imprime el QR de verificación del SIN.
 */
import { esc, f2, imgSrc, type EmpresaCarta } from "./informe-carta";
import { numeroEnLetras } from "./letras";
import { descuentosComprobante, LEY, LEY_OFF, LEY_ON, type ComprobanteCarta } from "./ventas-carta";

/** dd/mm/aaaa hh:mm AM/PM en hora de Bolivia. */
export function fechaTicket(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No registrada";
  const local = new Date(date.getTime() - 4 * 3600_000);
  const two = (n: number) => String(n).padStart(2, "0");
  const hour = local.getUTCHours();
  return `${two(local.getUTCDate())}/${two(local.getUTCMonth() + 1)}/${local.getUTCFullYear()} ${two(hour % 12 || 12)}:${two(local.getUTCMinutes())} ${hour < 12 ? "AM" : "PM"}`;
}

export const ticketCss = (width: number) => `*{margin:0;padding:0;box-sizing:border-box;color:#000}
html{background:#fff}body{font-family:'Courier New',Courier,monospace;font-size:12px;font-weight:bold;width:${width}mm;margin:0 auto;padding:10px 5mm;background:#fff}
.ticket-header{text-align:center;margin-bottom:4px}.ticket-header h2{font-family:Arial,Helvetica,sans-serif;font-weight:900;font-size:16px;margin-bottom:1px}.ticket-header p{font-size:10px;line-height:1.2}.ticket-header img{max-width:100px;max-height:100px;margin-bottom:4px}
.ticket-header .business-name{font-family:Arial,Helvetica,sans-serif;font-size:11px;margin-bottom:2px}.ticket-header .branch{font-size:11px}
.sep{border:0;border-top:1px dashed #000;margin:4px 0}
table{width:100%;table-layout:fixed;border-collapse:collapse}td{vertical-align:top}
.fiscal-info{font-size:11px;line-height:1.35}.fiscal-info td{padding:1px 0}.fiscal-info .center-line{text-align:center}.fiscal-info .label{width:40%;text-align:right;padding-right:5px;white-space:nowrap}.fiscal-info .auth{font-size:8px;word-break:break-all}
.client-info{font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:1.45}.client-info td{padding:1px 0}.client-info .lbl{width:52%;text-align:right;padding-right:6px}.client-info .val{width:48%;word-break:break-word}
.estado-anulada{text-align:center;font-size:14px;border:2px solid #000;padding:4px;margin:4px 0}
.nit-invalido,.rechazada{text-align:center;font-size:11px;border:1px solid #000;padding:2px;margin:2px 0}
.detail-heading{text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:11px;margin-bottom:4px}
.item{font-size:10px;margin-bottom:4px;border-bottom:1px dotted #000;padding-bottom:3px}.product-name{font-family:Arial,Helvetica,sans-serif;text-transform:uppercase;overflow-wrap:anywhere}.item table{font-size:10px;line-height:1.2}.item .quantity{width:70%}.item .subtotal{width:30%;text-align:right;white-space:nowrap}
.total-row{font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.15}.total-row td{padding:1px 0;white-space:nowrap}.total-row .lbl{width:64%;text-align:right;padding-right:6px}.total-row .currency{width:10%}.total-row .val{width:26%;text-align:right}.total-row .base{font-size:9px}
.text{text-align:center;font-size:10px;margin:4px 0;overflow-wrap:anywhere}.small{font-size:9px}.modalidad{font-size:9px;font-style:italic}
@page{size:${width}mm auto;margin:0}
@media print{body{margin:0;padding:5mm}}`;

export function comprobanteTicketHtml(doc: ComprobanteCarta, emp: EmpresaCarta, { widthMm = 80 }: { widthMm?: number } = {}): string {
  const esNota = doc.tipoVenta === "NOTA_VENTA";
  const rechazada = !esNota && (doc.siatFactura?.estado === "RECHAZADA" || doc.estado === "RECHAZADA");
  const valida = !esNota && !rechazada;
  const dec = emp.decimales;
  const titulo = esNota ? "NOTA DE VENTA" : "FACTURA";
  const numero = (doc.numeroFactura ?? String(doc.id)).replace(/^NV-/i, "").padStart(7, "0");
  const logo = emp.incluirLogo ? imgSrc(emp.logo) : "";
  const cuf = doc.siatFactura?.cuf ?? "";
  const nit = doc.nitCi || "1";
  const { lineas, subtotal, descuento } = descuentosComprobante(doc);
  const nombreImpreso = emp.nombreNegocio || emp.razonSocial;

  const dato = (label: string, value: string) => `<tr><td class="lbl">${label}</td><td class="val">${esc(value)}</td></tr>`;
  const total = (label: string, value: number, base = false) =>
    `<tr><td class="lbl${base ? " base" : ""}">${label}</td><td class="currency">Bs</td><td class="val">${f2(value, dec)}</td></tr>`;

  const items = doc.detalles.map((d, index) => `<div class="item">
<div class="product-name">${d.producto.codigo ? `${esc(d.producto.codigo)} - ` : ""}${esc(d.producto.nombre)}</div>
<div>Unidad de Medida: ${esc(d.producto.unidadMedida?.nombre ?? "Unidad")}</div>${d.esBonificacion ? "<div>BONIFICACIÓN</div>" : ""}
<table><tr><td class="quantity">${f2(d.cantidad, 2)} X ${f2(d.precioUnitario, dec)} - ${f2(lineas[index], dec)}</td><td class="subtotal">${f2(d.subtotal, dec)}</td></tr></table></div>`).join("");

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(`${esNota ? "Nota de venta" : "Factura"} ${numero}`)}</title><style>${ticketCss(widthMm)}</style></head><body><div class="ticket">
<div class="ticket-header">
${logo ? `<div><img src="${esc(logo)}" alt="Logo" onerror="this.parentNode.remove()"></div>` : ""}
<h2>${titulo}</h2>
${valida ? "<p>(Con Derecho a Crédito Fiscal)</p>" : ""}
<p class="business-name">${esc(nombreImpreso)}</p>
${emp.razonSocial !== nombreImpreso ? `<p>${esc(emp.razonSocial)}</p>` : ""}
<p class="branch">Sucursal No. ${esc(emp.sucursalNumero)}</p>
<p class="branch">No. Punto de Venta ${esc(emp.puntoVenta ?? "0")}</p>
${emp.direccion ? `<p>${esc(emp.direccion)}</p>` : ""}
${emp.telefono ? `<p>Tel. ${esc(emp.telefono)}</p>` : ""}
${emp.ciudad ? `<p>${esc(emp.ciudad)} - Bolivia</p>` : ""}
</div>
<hr class="sep">
<table class="fiscal-info">
<tr><td colspan="2" class="center-line">NIT: ${esc(emp.nit)}</td></tr>
<tr><td colspan="2" class="center-line">${titulo} N°: ${esc(numero)}</td></tr>
${valida ? (cuf ? `<tr><td class="label auth">CÓD. AUTORIZACIÓN:</td><td class="auth">${esc(cuf)}</td></tr>` : `<tr><td class="label">SIAT:</td><td>PENDIENTE DE AUTORIZACIÓN</td></tr>`) : ""}
</table>
<hr class="sep">
<table class="client-info">${dato("NOMBRE/RAZÓN SOCIAL:", doc.nombreCliente ?? "CONSUMIDOR FINAL")}${dato("NIT/CI/CEX:", nit)}</table>
${doc.nitInvalido ? '<div class="nit-invalido">NIT NO VÁLIDO</div>' : ""}
<table class="client-info">${doc.cliente?.complemento ? dato("COMPLEMENTO:", doc.cliente.complemento) : ""}${dato("COD. CLIENTE:", nit)}${dato("FECHA DE EMISIÓN:", fechaTicket(doc.fecha))}</table>
<hr class="sep">
${rechazada ? '<div class="rechazada">NO VÁLIDO<br>RECHAZADO POR IMPUESTOS (SIN)<br>NO ENTREGAR — SIN DERECHO A CRÉDITO FISCAL</div><hr class="sep">' : ""}
${doc.estado.startsWith("ANULADA") ? '<div class="estado-anulada">*** ANULADA ***</div><hr class="sep">' : ""}
<div class="detail-heading">DETALLE</div>
${items}
<hr class="sep">
<table class="total-row">
${total("SUBTOTAL", subtotal)}${total("DESCUENTO", descuento)}${total("TOTAL", doc.montoTotal)}${total("MONTO A PAGAR", doc.montoTotal)}${valida ? total("IMPORTE BASE CRÉDITO FISCAL", doc.montoTotal, true) : ""}
</table>
<hr class="sep">
<div class="text">Son: ${esc(numeroEnLetras(doc.montoTotal))}</div>
<hr class="sep">
${valida ? `<div class="text">${LEY}</div>${doc.leyenda && doc.leyenda.trim() !== LEY ? `<div class="text small">${esc(doc.leyenda)}</div>` : ""}<div class="text modalidad">"${doc.codigoEmision === 2 ? LEY_OFF : LEY_ON}"</div>` : ""}
${emp.footer ? `<div class="text">${esc(emp.footer)}</div>` : ""}
</div></body></html>`;
}
