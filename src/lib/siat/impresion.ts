/** Impresión fiscal de la factura (mismo diseño que CHAVIX): rollo térmico y hoja carta, con QR. */
import QRCode from "qrcode";
import { datosEmpresaImpresion } from "@/lib/impresion/empresa";
import { prisma } from "@/lib/prisma";
import { urlQr } from "./config";
import { cargarCredenciales } from "./credenciales-bd";
import { filaConfig } from "./credenciales";
import { cargarFactura } from "./factura-datos";
import { numeroEnLetras } from "./letras";
import { num, round } from "./numeros";
import { mapearFormaPago } from "./xml-factura";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const f2 = (n: number, d = 2) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

export type DocImpresion = Awaited<ReturnType<typeof cargarDocumento>>;

/** null si la venta no existe o todavía no tiene factura. */
export async function cargarDocumento(id: number) {
  const d = await cargarFactura(id);
  if (!d?.sf?.cuf) return null;
  await cargarCredenciales();
  const { f: venta, sf, xml, detalles: lineas } = d;
  const [empresa, fila, anulacion, ancho, pie] = await Promise.all([
    datosEmpresaImpresion(),
    filaConfig(),
    prisma.siatAnulacion.findFirst({ where: { idSiatFactura: sf.id, estado: "ACEPTADA" } }),
    prisma.configuracion.findUnique({ where: { clave: "invoice_ticket_width_mm" } }),
    prisma.configuracion.findUnique({ where: { clave: "invoice_footer_text" } }),
  ]);
  // NIT y razón social: los mismos que viajaron a Impuestos.
  const emp = {
    ...empresa,
    nit: fila?.nit || empresa.nit,
    razonSocial: fila?.razonSocial || empresa.razonSocial,
    sucursalNumero: String(fila?.codigoSucursal ?? 0),
    nombre: empresa.nombreNegocio || empresa.nombre,
    footer: pie?.valor ?? "",
    anchoMm: Number(ancho?.valor) || 80,
  };
  const motivos: Record<number, string> = { 1: "Factura mal emitida", 3: "Datos de emisión incorrectos", 4: "Factura devuelta" };
  const anulada = sf.estado === "ANULADA" || venta.estado.startsWith("ANULADA");
  const f = {
    formaPago: xml.formaPago, descuentoValor: xml.descuentoValor, leyendaSeleccionada: venta.leyenda,
    cuf: sf.cuf, estado: anulada ? "ANULADA" : venta.estado, estadoSiat: sf.estado, codigoRecepcion: sf.codigoRecepcion, codigoPuntoVenta: sf.puntoVenta,
    motivoAnulacion: anulacion ? motivos[anulacion.codigoMotivo] ?? "" : "",
    clienteNombre: xml.cliente?.nombre ?? "CONSUMIDOR FINAL", clienteNitCi: xml.cliente?.nit_ci ?? "1",
    nitInvalido: venta.nitInvalido, numeroFacturaCafc: venta.numeroFacturaCafc, fechaEmision: sf.fechaEmision, createdAt: venta.createdAt,
  };
  const detalles = lineas.map((x) => ({
    codigo: x.producto?.codigo ?? x.idProducto, nombre: x.producto?.nombreComercial ?? "Producto", unidad: x.unidad,
    lote: x.numeroLote ?? null, vencimiento: x.fechaVencimiento ? x.fechaVencimiento.split("-").reverse().join("/") : null,
    cantidad: x.cantidad, precio: x.precioUnitario, descuento: x.descuentoValor, subtotal: round(x.cantidad * x.precioUnitario - x.descuentoValor, 2),
  }));
  const total = num(venta.montoTotal);
  return {
    f, xml, emp, esFactura: true, esNotaVenta: false, rechazada: ["RECHAZADA", "ERROR", "ENVIANDO"].includes(sf.estado), detalles, total,
    letras: numeroEnLetras(total), sf: { mensaje_error: sf.mensajeError, codigo_error_siat: null as string | null },
    fueraDeLinea: sf.codigoEmision === 2, numeroImpreso: String(xml.numeroSiat).padStart(7, "0"), fecha: sf.fechaEmision ?? venta.createdAt,
  };
}

const AVISO_RECHAZADA = '<div style="border:3px solid #b91c1c;color:#b91c1c;text-align:center;padding:6px;margin:6px 0;font-weight:bold;font-size:13px">NO VÁLIDO<br>RECHAZADO POR IMPUESTOS (SIN)<br>NO ENTREGAR — SIN DERECHO A CRÉDITO FISCAL</div>';

const fechaBo = (d: Date | null) => (d ? new Date(d.getTime() - 4 * 3600_000).toISOString().replace("T", " ").slice(0, 16).replace(/(\d{4})-(\d\d)-(\d\d)/, "$3/$2/$1") : "No registrada");

const fechaBo12 = (d: Date | null) => fechaBo(d).replace(/ (\d\d):(\d\d)$/, (_, h, m) => ` ${String(Number(h) % 12 || 12).padStart(2, "0")}:${m} ${Number(h) < 12 ? "AM" : "PM"}`);

async function qrDataUri(doc: NonNullable<DocImpresion>): Promise<string | null> {
  const { f, emp } = doc;
  if (!doc.esFactura || doc.rechazada || !f.cuf || !emp.nit) return null;
  const t = f.fechaEmision ? new Date(f.fechaEmision.getTime() - 4 * 3600_000).toISOString().replace(/\D/g, "").slice(0, 14) : "";
  const url = `${urlQr()}?nit=${emp.nit}&cuf=${encodeURIComponent(f.cuf)}&numero=${f.numeroFacturaCafc ?? doc.xml.numeroSiat}&t=${t}`;
  return QRCode.toDataURL(url, { margin: 0, width: 180 });
}

export function urlQrFactura(doc: NonNullable<DocImpresion>) {
  const { f, emp } = doc;
  const t = f.fechaEmision ? new Date(f.fechaEmision.getTime() - 4 * 3600_000).toISOString().replace(/\D/g, "").slice(0, 14) : "";
  return `${urlQr()}?nit=${emp.nit}&cuf=${encodeURIComponent(f.cuf ?? "")}&numero=${f.numeroFacturaCafc ?? doc.xml.numeroSiat}&t=${t}`;
}

export const LEY = "ESTA FACTURA CONTRIBUYE AL DESARROLLO DEL PAÍS, EL USO ILÍCITO SERÁ SANCIONADO PENALMENTE DE ACUERDO A LEY";
export const LEY_OFF = "Este documento es la Representación Gráfica de un Documento Fiscal Digital emitido fuera de línea, verifique su envío con su proveedor o en la página web www.impuestos.gob.bo";
export const LEY_ON = "Este documento es la Representación Gráfica de un Documento Fiscal Digital emitido en una modalidad de facturación en línea";

function bannerSiat(doc: NonNullable<DocImpresion>) {
  const { f, sf } = doc;
  if (f.estadoSiat === "VALIDADA" || f.estadoSiat === "REVERTIDA") return `<div style="background:#d1fae5;border-left:4px solid #10b981;padding:6px"><strong>ENVIADO A IMPUESTOS (SIAT)</strong><br>Estado: ${esc(f.estadoSiat)}<br>Código Recepción: ${esc(f.codigoRecepcion ?? "N/A")}</div>`;
  if (f.estadoSiat === "RECHAZADA")
    return `<div style="background:#fee2e2;border-left:4px solid #ef4444;padding:6px"><strong>RECHAZADA POR IMPUESTOS — DOCUMENTO NO VÁLIDO</strong><br>${sf?.mensaje_error ? esc(sf.mensaje_error) : ""}${sf?.codigo_error_siat ? `<br>Código error SIAT: ${esc(sf.codigo_error_siat)}` : ""}<br>No entregar al cliente; corregir los datos y emitir una nueva factura.</div>`;
  if (["PENDIENTE", "PENDIENTE_OFFLINE", "PENDIENTE_SIAT", "FUERA_DE_LINEA", "EN_PAQUETE", "ENVIADA", "ACEPTADA"].includes(f.estadoSiat ?? "") || f.estado === "PENDIENTE_SIAT")
    return `<div style="background:#ffedd5;border-left:4px solid #f97316;padding:6px"><strong>EMITIDA FUERA DE LÍNEA — PENDIENTE DE ENVÍO POR PAQUETE</strong><br>Estado: ${esc(f.estadoSiat)}<br>La factura es válida y su CUF es definitivo. Se enviará a SIAT en un paquete al cerrarse la contingencia.</div>`;
  if (f.estadoSiat)
    return `<div style="background:#fee2e2;border-left:4px solid #ef4444;padding:6px"><strong>ERROR AL ENVIAR A IMPUESTOS</strong><br>Estado: ${esc(f.estadoSiat)}<br>${sf?.mensaje_error ? `<strong>Detalle:</strong> ${esc(sf.mensaje_error)}` : ""}${sf?.codigo_error_siat ? `<br>Código error SIAT: ${esc(sf.codigo_error_siat)}` : ""}</div>`;
  return `<div style="background:#fef3c7;border-left:4px solid #f59e0b;padding:6px"><strong>PENDIENTE DE PROCESAMIENTO</strong><br>La factura aún no ha sido enviada a SIAT</div>`;
}

export const ticketCss = (anchoMm: number) => `@page{margin:0}body{font-family:"Courier New",Courier,monospace;font-weight:700;font-size:10px;line-height:1.15;width:${anchoMm}mm;box-sizing:border-box;margin:0 auto;padding:3mm 4mm 4mm;color:#000}hr{border:0;border-top:1px dashed #000;margin:5px 0}table{border-collapse:collapse;width:100%}td{padding:0;vertical-align:baseline}.c{text-align:center}h2{font-family:"Times New Roman",Times,serif;font-size:16px}.h,.cli,.tot,.emp,.det{font-family:Arial,Helvetica,sans-serif}.emp{font-size:11px;margin:4px 0 0}.cli td{padding:2px 0;vertical-align:top}.cli td:first-child{width:57%;text-align:right;padding-right:5px}.cli td+td{font-weight:400}.det{font-size:11px;margin-bottom:3px}.it{border-bottom:1px dotted #000;padding-bottom:3px;margin-bottom:3px}.it td{font-weight:400}.it td strong{font-weight:700}.tot{font-size:11px}.tot td{padding:1px 0;white-space:nowrap}.tot .l{width:66%;text-align:right}.tot .chico{font-size:9px}.no-print{margin-top:12px;font-size:9px;font-weight:400;font-family:Arial,Helvetica,sans-serif}@media print{.no-print{display:none}}@media screen and (max-width:1023.98px){body{width:auto;max-width:${anchoMm}mm;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}.no-print{position:sticky;bottom:0;background:#fff;padding:6px 0}.no-print button{min-height:44px;min-width:140px;font-size:16px}}`;

/** HTML de la vista ticket (rollo térmico). */
export async function htmlTicket(doc: NonNullable<DocImpresion>, o: { paraPdf?: boolean; anchoMm?: number } = {}) {
  const { f, emp, esFactura, esNotaVenta, detalles, total } = doc;
  const dec = emp.decimales;
  const cuf = f.cuf ?? "";
  const qr = o.paraPdf || esFactura ? await qrDataUri(doc).catch(() => null) : null;
  let subtotalGeneral = 0, descGeneral = 0;
  const items = detalles.map((d) => {
    subtotalGeneral += d.subtotal + d.descuento; descGeneral += d.descuento;
    return `<div class="it"><div class="h"><strong>${esc(d.codigo)} - ${esc(d.nombre)}</strong></div><div><strong>Unidad de Medida: ${esc(d.unidad)}</strong></div>
<table style="width:100%"><tr><td>${f2(d.cantidad)} <strong>X</strong> ${f2(d.precio, dec)} - ${f2(d.descuento, dec)}</td><td style="text-align:right"><strong>${f2(d.subtotal, dec)}</strong></td></tr></table></div>`;
  }).join("");
  const descTotal = descGeneral + num(f.descuentoValor);
  const fila = (l: string, v: number, cls = "") => `<tr><td class="l ${cls}"><strong>${l}</strong></td><td><strong>Bs</strong></td><td style="text-align:right"><strong>${f2(v, dec)}</strong></td></tr>`;
  const nitImpreso = f.clienteNitCi || doc.xml.cliente?.nit_ci || "1";
  const anulada = f.estado === "ANULADA" ? `<div style="text-align:center;font-weight:bold;font-size:14px;margin:4px 0">*** ANULADA ***</div>${f.motivoAnulacion ? `<div style="text-align:center;font-size:10px">MOTIVO: ${esc(f.motivoAnulacion)}</div>` : ""}<hr>` : "";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esNotaVenta ? "Nota de venta" : "Factura"} ${doc.numeroImpreso}</title>
<style>${ticketCss(o.anchoMm ?? 80)}</style></head><body>
<div class="c"><h2 style="margin:0"><strong>${esNotaVenta ? "NOTA DE VENTA" : "FACTURA"}</strong></h2>${doc.rechazada ? AVISO_RECHAZADA : esFactura ? '<p style="font-size:10px;margin:0 0 4px"><strong>(Con Derecho a Crédito Fiscal)</strong></p>' : ""}
<p class="emp">${esc(emp.nombre)}</p>${emp.razonSocial && emp.razonSocial !== emp.nombre ? `<p style="margin:0">${esc(emp.razonSocial)}</p>` : ""}<p style="margin:0"><strong>Sucursal No. ${esc(emp.sucursalNumero)}</strong></p><p style="margin:0"><strong>No. Punto de Venta ${f.codigoPuntoVenta ?? 0}</strong></p>
${emp.direccion ? `<p style="font-size:10px;margin:2px 0 0"><strong>${esc(emp.direccion)}</strong></p>` : ""}${emp.telefono ? `<p style="font-size:10px;margin:0"><strong>Tel. ${esc(emp.telefono)}</strong></p>` : ""}${emp.ciudad ? `<p style="font-size:10px;margin:0"><strong>${esc(emp.ciudad)} - Bolivia</strong></p>` : ""}</div><hr>
<div class="c"><strong>NIT: ${esc(emp.nit)}</strong><br><strong>${esNotaVenta ? "NOTA DE VENTA N°:" : "FACTURA N°:"} ${doc.numeroImpreso}</strong></div>
${doc.rechazada ? "" : esFactura ? (cuf ? `<div class="c" style="overflow-wrap:anywhere"><span style="font-size:8px">CÓD. AUTORIZACIÓN: ${esc(cuf.slice(0, Math.max(0, cuf.length - 40)))}</span><br>${esc(cuf.slice(-40))}</div>` : `<div class="c"><strong>SIAT: PENDIENTE DE AUTORIZACIÓN</strong></div>`) : ""}<hr>
<table class="cli"><tr><td>NOMBRE/RAZÓN SOCIAL:</td><td>${esc(f.clienteNombre ?? doc.xml.cliente?.nombre ?? "CONSUMIDOR FINAL")}</td></tr><tr><td>NIT:</td><td>${esc(nitImpreso)}</td></tr>${doc.xml.cliente?.complemento ? `<tr><td>COMPLEMENTO:</td><td>${esc(doc.xml.cliente.complemento)}</td></tr>` : ""}<tr><td>COD. CLIENTE:</td><td>${esc(nitImpreso)}</td></tr><tr><td>FECHA DE EMISIÓN:</td><td>${fechaBo12(doc.fecha)}</td></tr></table>
${f.nitInvalido ? '<div class="c"><strong>NIT NO VÁLIDO</strong></div>' : ""}<hr>${anulada}
<div class="c det">DETALLE</div>${items}<hr>
<table class="tot">${fila("SUBTOTAL", subtotalGeneral)}${fila("DESCUENTO", descTotal)}${fila("TOTAL", total)}${fila("MONTO A PAGAR", total)}${esFactura && !doc.rechazada ? fila("IMPORTE BASE CRÉDITO FISCAL", total, "chico") : ""}</table><hr>
<div class="c" style="font-size:10px"><strong>Son: ${esc(doc.letras)}</strong></div><hr>
${esFactura && !doc.rechazada ? `<div class="c" style="font-size:10px"><strong>${LEY}</strong></div>${f.leyendaSeleccionada ? `<div class="c" style="font-size:9px;margin:6px 0"><strong>${esc(f.leyendaSeleccionada)}</strong></div>` : ""}
<div class="c" style="font-size:9px;font-style:italic;margin:6px 0"><strong>"${doc.fueraDeLinea ? LEY_OFF : LEY_ON}"</strong></div>${qr ? `<div class="c"><img src="${qr}" alt="QR SIAT" style="width:80px;height:80px;display:block;margin:0 auto"></div>` : ""}` : ""}
${esFactura && !o.paraPdf ? `<div class="no-print">${bannerSiat(doc)}</div>` : ""}${emp.footer ? `<div class="c" style="margin:6px 0 0"><strong>${esc(emp.footer)}</strong></div>` : ""}
${o.paraPdf ? "" : `<div class="no-print c" id="btn-imprimir"><button onclick="window.print()">Imprimir</button></div><script>if(window.self!==window.top)document.getElementById('btn-imprimir')?.remove();addEventListener('beforeprint',function(){var n=[].slice.call(document.querySelectorAll('.no-print'));n.forEach(function(e){e.style.display='none'});var h=Math.ceil(document.body.getBoundingClientRect().height*25.4/96)+2;n.forEach(function(e){e.style.display=''});var s=document.getElementById('hoja')||document.head.appendChild(document.createElement('style'));s.id='hoja';s.textContent='@page{size:${o.anchoMm ?? 80}mm '+h+'mm;margin:0}'});if(new URLSearchParams(location.search).get('autoprint')==='1')setTimeout(()=>window.print(),400)</script>`}
</body></html>`;
}

/** HTML tamaño carta: mismo diseño que letter.blade.php (cabecera con logo, bloque fiscal, cliente, tabla azul, totales, firmas + QR, pie). */
export async function htmlCarta(doc: NonNullable<DocImpresion>) {
  const { f, emp, esFactura, esNotaVenta, detalles, total } = doc;
  const dec = emp.decimales;
  const valida = esFactura && !doc.rechazada;
  const qr = await qrDataUri(doc).catch(() => null);
  const bo = (d: Date | null) => (d ? new Date(d.getTime() - 4 * 3600_000) : null);
  const fmt = (d: Date | null, seg = true) => { const b = bo(d); if (!b) return "No registrada"; const p = (n: number) => String(n).padStart(2, "0"); return `${p(b.getUTCDate())}/${p(b.getUTCMonth() + 1)}/${b.getUTCFullYear()} ${p(b.getUTCHours())}:${p(b.getUTCMinutes())}${seg ? ":" + p(b.getUTCSeconds()) : ""}`; };
  const img = (s: string) => (!s ? "" : /^(data:|https?:)/i.test(s) ? s : "/" + s.replace(/^public\//, "").replace(/^\/+/, ""));
  const logo = emp.incluirLogo ? img(emp.logo) : "";
  const marca = img(emp.fondoCarta || emp.logo);
  const sucursal = emp.sucursalNumero === "0" ? "Casa Matriz" : "Sucursal " + emp.sucursalNumero;
  const nit = f.clienteNitCi || doc.xml.cliente?.nit_ci || "1";
  const metodos: Record<number, string> = { 1: "Efectivo", 2: "Tarjeta Débito", 3: "Tarjeta Crédito", 4: "Cheque", 5: "Transferencia Bancaria", 6: "QR", 7: "Otro" };
  const metodo = (metodos[mapearFormaPago(f.formaPago)] ?? "Efectivo").toUpperCase();
  const filas = detalles.map((d) => `<tr><td><div class="prod-code">${esc(d.codigo)}</div></td><td>${emp.nombresNegrita ? `<strong class="prod-desc">${esc(d.nombre)}</strong>` : `<div class="prod-desc">${esc(d.nombre)}</div>`}<div class="prod-extra">Unidad de medida: ${esc(d.unidad)}</div>${d.lote ? `<div class="prod-extra">Lote: ${esc(d.lote)}</div>` : ""}${d.vencimiento ? `<div class="prod-extra">Venc: ${esc(d.vencimiento)}</div>` : ""}${d.subtotal <= 0 && d.descuento > 0 ? '<div class="prod-extra"><strong>BONIFICACIÓN</strong></div>' : ""}</td><td class="c">${f2(d.cantidad)}</td><td class="r">${f2(d.precio, dec)}</td><td class="r">${d.descuento > 0 ? "-" + f2(d.descuento, dec) : f2(0, dec)}</td><td class="r">${f2(d.subtotal, dec)}</td></tr>`).join("");
  const desc = detalles.reduce((s, d) => s + d.descuento, 0) + num(f.descuentoValor);
  const cod = valida ? `<div><strong>COD. AUTORIZACIÓN:</strong><span class="authorization-value">${esc(f.cuf ?? "PENDIENTE DE SIAT")}</span></div>` : "";
  const css = `*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;font-size:10px;background:#d6d6d6;color:#111}
@page{size:8.5in 11in;margin:12mm 15mm 10mm}
.page{background:#fff;width:215.9mm;min-height:279.4mm;margin:16px auto;padding:12mm 15mm 10mm;box-shadow:0 2px 16px rgba(0,0,0,.25);position:relative;display:flex;flex-direction:column}
.page>.body{flex:1}
.products-watermark{position:absolute;z-index:0;left:50%;top:0;width:145mm;max-height:82mm;object-fit:contain;opacity:.24;transform:translateX(-50%);pointer-events:none}
.document-title{margin:8px 0 10px;font-size:16px;font-weight:700;text-align:center;text-transform:uppercase}
.doc-header{display:flex;justify-content:space-between;align-items:flex-start;gap:22px;margin-bottom:12px}
.header-left{flex:1;display:flex;gap:12px;align-items:flex-start}.header-logo img{max-height:62px;max-width:72px;object-fit:contain}
.company-name{font-size:10px;font-weight:700;text-transform:uppercase;margin-bottom:1px}.company-meta{font-size:8px;line-height:1.35}.company-meta strong{font-weight:400}
.header-right{width:205px;padding-top:1px;flex-shrink:0}.header-right>div{display:grid;grid-template-columns:90px 1fr;gap:5px;margin-bottom:4px;font-size:8px;line-height:1.25}.header-right strong{font-weight:700}.authorization-value{overflow-wrap:anywhere}
.stamp-anulada{position:absolute;z-index:2;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-28deg);color:rgba(192,57,43,.38);font-size:20mm;font-weight:900;letter-spacing:2mm;white-space:nowrap;pointer-events:none}
.products-table-wrap{position:relative}
.buyer-row{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:10px 0 24px;font-size:8px;line-height:1.65}
.nit-invalido{display:inline-block;margin-left:4px;padding:0 3px;border:1px solid #000;font-size:7.5px;font-weight:700;text-transform:uppercase;white-space:nowrap}
.products-table{position:relative;z-index:1;width:100%;border-collapse:collapse;margin-bottom:8px;font-size:8px;table-layout:fixed}
.products-table thead th{background:#355a93!important;color:#fff!important;padding:4px 5px;text-align:center;font-weight:700;font-size:7.5px;text-transform:uppercase;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.products-table thead th.r{text-align:right}.products-table tbody td{padding:2px 4px;border-bottom:1px dotted #222;vertical-align:top;overflow-wrap:anywhere}.products-table tbody tr{page-break-inside:avoid}.r{text-align:right}.c{text-align:center}
.prod-code{font-size:7.5px}.prod-extra{font-size:7px;color:#555;margin-top:1px}
.totals-wrap{position:relative;z-index:1;display:flex;justify-content:flex-end;margin-bottom:8px;page-break-inside:avoid}.totals-box{min-width:165px}
.t-row{display:flex;justify-content:space-between;gap:12px;padding:4px 8px;font-size:8px;margin-bottom:3px;background:#355a93;color:#fff;font-weight:700;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.t-row.total{font-size:9px;padding:5px 8px}.letras-row{font-size:8px;color:#444;font-style:italic}.letras-row strong{color:#355a93;font-style:normal}
.footer-block{margin-top:24px;page-break-inside:avoid}
.legal-box{margin-bottom:10px}.leyenda-text{font-size:7px;font-style:italic;text-align:center;margin-bottom:3px}.modalidad-text{font-size:6.5px;font-style:italic;text-align:center}
.bottom-row{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;margin-bottom:8px}.signatures{display:flex;gap:30px;flex:1}.sig-box{flex:1;text-align:center;font-size:7px;color:#555}.sig-line{border-top:1px solid #999;margin-top:22px;margin-bottom:3px}.sig-label{font-weight:700;color:#355a93}
.qr-section{text-align:center;flex-shrink:0}.qr-section img{display:block;margin:0 auto 2px}.qr-note{font-size:6px;color:#777}
.page-footer{border-top:1px solid #dee2e6;padding-top:3px;display:flex;justify-content:space-between;font-size:6px;color:#777}
.no-print{padding:10px 16px;display:flex;gap:8px;justify-content:center;align-items:center;flex-wrap:wrap;background:#355a93}.no-print button{padding:7px 20px;border:0;border-radius:4px;cursor:pointer;font-weight:700;font-size:12px;background:#27ae60;color:#fff}
@media print{body{background:#fff}.no-print{display:none!important}.page{box-shadow:none;width:auto;min-height:257mm;margin:0;padding:0}}
.in-frame .no-print{display:none!important}.in-frame body{padding:0}`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esNotaVenta ? "Nota de venta" : "Factura"} ${doc.numeroImpreso}</title><style>${css}</style></head><body>
<div class="page"><div class="body">
<div class="doc-header"><div class="header-left">${logo ? `<div class="header-logo"><img src="${esc(logo)}" alt="Logo" onerror="this.parentNode.remove()"></div>` : ""}<div class="company-meta"><div class="company-name">${esc(emp.razonSocial)}</div>${emp.nombreNegocio && emp.nombreNegocio !== emp.razonSocial ? `<div class="company-name">${esc(emp.nombreNegocio)}</div>` : ""}<div><strong>${esc(sucursal)}</strong></div><div>Sucursal No. ${esc(emp.sucursalNumero)} · Punto de Venta ${f.codigoPuntoVenta ?? 0}</div>${emp.direccion ? `<div>${esc(emp.direccion)}</div>` : ""}${emp.ciudad ? `<div>${esc(emp.ciudad)}, Bolivia</div>` : ""}${emp.telefono ? `<div>Celular: ${esc(emp.telefono)}</div>` : ""}</div></div>
<div class="header-right"><div><strong>NIT:</strong><span>${esc(emp.nit)}</span></div><div><strong>${esNotaVenta ? "NOTA DE VENTA N°:" : "FACTURA N°:"}</strong><span>${doc.numeroImpreso}</span></div>${cod}</div></div>
<div class="document-title">${esNotaVenta ? "NOTA DE VENTA" : "FACTURA"}</div>${doc.rechazada ? AVISO_RECHAZADA : valida ? '<div style="text-align:center;font-size:9px;margin:-6px 0 8px">(Con Derecho a Crédito Fiscal)</div>' : ""}
<div class="buyer-row"><div><div><strong>NOMBRE/RAZÓN SOCIAL:</strong> ${esc(f.clienteNombre ?? doc.xml.cliente?.nombre ?? "CONSUMIDOR FINAL")}</div><div><strong>NIT/CI/CEX:</strong> ${esc(nit)}${f.nitInvalido ? '<span class="nit-invalido">NIT NO VÁLIDO</span>' : ""}</div><div><strong>COMPLEMENTO:</strong> ${esc(doc.xml.cliente?.complemento ?? "")}</div></div>
<div><div><strong>FECHA DE EMISIÓN:</strong> ${fmt(doc.fecha)}</div><div><strong>MÉTODO DE PAGO:</strong> ${esc(metodo)}</div></div></div>
<div class="products-table-wrap">${marca ? `<img class="products-watermark" src="${esc(marca)}" alt="" aria-hidden="true">` : ""}${f.estado === "ANULADA" ? '<div class="stamp-anulada">ANULADO</div>' : ""}
<table class="products-table"><thead><tr><th style="width:14%">Código</th><th style="width:42%">Descripción</th><th style="width:9%">Cant.</th><th class="r" style="width:13%">P. Unitario</th><th class="r" style="width:12%">Descuento</th><th class="r" style="width:10%">Subtotal</th></tr></thead><tbody>${filas}</tbody></table></div>
<div class="totals-wrap"><div class="totals-box"><div class="t-row"><span>DESCUENTO</span><span>Bs. ${f2(Math.max(0, desc), dec)}</span></div><div class="t-row total"><span>TOTAL:</span><span>Bs. ${f2(total, dec)}</span></div>${valida ? `<div class="t-row"><span>IMPORTE BASE CRÉDITO FISCAL:</span><span>Bs. ${f2(total, dec)}</span></div>` : ""}</div></div>
<div class="letras-row"><strong>Son:</strong> ${esc(doc.letras)}</div></div>
<div class="footer-block"><div class="legal-box">${valida ? `<div class="leyenda-text">${LEY}</div>${f.leyendaSeleccionada && f.leyendaSeleccionada.trim() !== LEY ? `<div class="leyenda-text">${esc(f.leyendaSeleccionada)}</div>` : ""}<div class="modalidad-text">"${doc.fueraDeLinea ? LEY_OFF : LEY_ON}"</div>` : ""}</div>
<div class="bottom-row"><div class="signatures"><div class="sig-box"><div class="sig-line"></div><div class="sig-label">Elaborado Por</div><div>Firma y Sello</div></div><div class="sig-box"><div class="sig-line"></div><div class="sig-label">Recibido Por</div><div>Firma del Cliente</div></div></div>${valida && qr ? `<div class="qr-section"><img src="${qr}" alt="QR SIAT" style="width:28mm;height:28mm"><div class="qr-note">Escanea para verificar</div></div>` : ""}</div>
<div class="page-footer"><span>${emp.footer ? esc(emp.footer).replace(/\n/g, "<br>") : "Este documento es válido como factura fiscal original."}</span><span>Impreso: ${fmt(new Date())}</span></div></div></div>
<div class="no-print">${esFactura ? `<div style="flex-basis:100%">${bannerSiat(doc)}</div>` : ""}<button onclick="window.print()">Imprimir</button></div><script>if(window.self!==window.top)document.documentElement.classList.add('in-frame');
function aj(){var d=document.documentElement;d.style.zoom='';if(document.visibilityState==='hidden')return;var c=d.clientWidth-18,w=Math.max(d.scrollWidth,document.body.scrollWidth);if(w>c)d.style.zoom=(c/w).toFixed(4);for(var i=0;i<5;i++){var z=parseFloat(d.style.zoom)||1;if(d.scrollWidth<=d.clientWidth+1)break;d.style.zoom=(z*(d.clientWidth-2)/d.scrollWidth).toFixed(4)}}
addEventListener('load',function(){aj();setTimeout(aj,400)});addEventListener('resize',aj);addEventListener('beforeprint',function(){document.documentElement.style.zoom=''});addEventListener('afterprint',aj);
if(new URLSearchParams(location.search).get('autoprint')==='1')setTimeout(()=>window.print(),600)</script></body></html>`;
}

/** Texto plano de 40 columnas (FacturasController::imprimirPlano). */
export function textoPlano(doc: NonNullable<DocImpresion>) {
  const { f, emp, esFactura, esNotaVenta } = doc;
  const L: string[] = [];
  L.push(esNotaVenta ? "              NOTA DE VENTA" : "              Factura");
  if (doc.rechazada) L.push("*** NO VALIDO - RECHAZADO POR EL SIN ***", "   NO ENTREGAR AL CLIENTE");
  else if (esFactura) L.push("    (Con Derecho a Credito Fiscal)");
  L.push("     " + emp.nombre, "     " + (emp.sucursalNumero === "0" ? "CASA MATRIZ" : "SUCURSAL " + emp.sucursalNumero), "   " + emp.direccion, "   NIT: " + emp.nit);
  L.push("Fecha Emision: " + fechaBo(doc.fecha), "Factura N: " + doc.numeroImpreso, doc.rechazada ? "Cod. Autorizacion: NO AUTORIZADO" : "Cod. Autorizacion: " + (f.cuf ?? ""));
  const cn = f.clienteNombre ?? doc.xml.cliente?.nombre ?? "S/N", cd = f.clienteNitCi ?? doc.xml.cliente?.nit_ci ?? "S/N";
  L.push("Cliente: " + cn, "NIT: " + cd, "Cod. Cliente: " + cd, "-".repeat(40), "Descripcion           Cant P.Unit  Subt", "-".repeat(40));
  for (const d of doc.detalles) L.push(d.nombre.slice(0, 18).padEnd(20) + " " + String(d.cantidad).padStart(4) + " " + f2(d.precio).padStart(7) + " " + f2(d.subtotal).padStart(7));
  L.push("-".repeat(40), "TOTAL: " + ("Bs " + f2(doc.total)).padStart(30), "-".repeat(40));
  // Leyenda fiscal en línea / fuera de línea, partida a 40 columnas
  if (esFactura && !doc.rechazada) L.push(...((doc.fueraDeLinea ? LEY_OFF : LEY_ON).match(/.{1,40}(\s|$)/g) ?? []).map((x) => x.trim()));
  L.push("         Gracias por su compra!");
  return L.join("\n");
}
