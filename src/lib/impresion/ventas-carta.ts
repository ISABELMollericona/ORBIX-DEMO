/**
 * Comprobantes de venta (factura y nota de venta) en hoja carta, con la base compartida.
 * La factura lleva sus leyendas fiscales y las firmas; la nota de venta va como un informe más.
 * Sin QR: ORBIX todavía no guarda ni imprime el QR de verificación del SIN.
 */
import { datosHtml, esc, extraHtml, f2, fechaBo, fechaCalendario, informeCartaHtml, sonHtml, tablaHtml, totalesHtml, type EmpresaCarta } from "./informe-carta";
import { numeroEnLetras } from "./letras";

export type ComprobanteCarta = {
  id: number;
  numeroFactura: string | null;
  tipoVenta: string;
  estado: string;
  fecha: string;
  nombreCliente: string | null;
  nitCi: string | null;
  nitInvalido?: boolean;
  metodoPago: string;
  total: number;
  descuento: number;
  montoTotal: number;
  leyenda?: string | null;
  codigoEmision: number | null;
  siatFactura: { estado: string; cuf: string | null; codigoRecepcion: string | null } | null;
  detalles: Array<{ cantidad: number; precioUnitario: number; subtotal: number; esBonificacion: boolean; descuentoValor?: number | null; producto: { nombre: string; codigo: string | null }; lote: { numeroLote: string; fechaVencimiento: string | null } | null }>;
};

export const LEY = "ESTA FACTURA CONTRIBUYE AL DESARROLLO DEL PAÍS, EL USO ILÍCITO SERÁ SANCIONADO PENALMENTE DE ACUERDO A LEY";
export const LEY_OFF = "Este documento es la Representación Gráfica de un Documento Fiscal Digital emitido fuera de línea, verifique su envío con su proveedor o en la página web www.impuestos.gob.bo";
export const LEY_ON = "Este documento es la Representación Gráfica de un Documento Fiscal Digital emitido en una modalidad de facturación en línea";

const METODOS: Record<string, string> = { EFECTIVO: "Efectivo", TARJETA: "Tarjeta", TRANSFERENCIA: "Transferencia Bancaria", DEPOSITO: "Depósito", QR: "QR", MIXTO: "Mixto", CHEQUE: "Cheque" };

export function comprobanteCartaHtml(doc: ComprobanteCarta, emp: EmpresaCarta): string {
  const esNota = doc.tipoVenta === "NOTA_VENTA";
  const rechazada = !esNota && (doc.siatFactura?.estado === "RECHAZADA" || doc.estado === "RECHAZADA");
  const valida = !esNota && !rechazada;
  const dec = emp.decimales;
  const numero = (doc.numeroFactura ?? String(doc.id)).replace(/^NV-/i, "").padStart(7, "0");
  const titulo = esNota ? "NOTA DE VENTA" : "FACTURA";
  const nit = doc.nitCi || "1";
  const metodo = (METODOS[doc.metodoPago.toUpperCase()] ?? doc.metodoPago).toUpperCase();
  const filas = doc.detalles.map((d) => [
    { html: `<div class="prod-code">${esc(d.producto.codigo ?? "")}</div>` },
    { html: `${emp.nombresNegrita ? `<strong class="prod-desc">${esc(d.producto.nombre)}</strong>` : `<div class="prod-desc">${esc(d.producto.nombre)}</div>`}${d.lote ? extraHtml("Lote: " + d.lote.numeroLote) : ""}${d.lote?.fechaVencimiento ? extraHtml("Venc: " + fechaCalendario(d.lote.fechaVencimiento)) : ""}${d.esBonificacion ? '<div class="prod-extra"><strong>BONIFICACIÓN</strong></div>' : ""}` },
    f2(d.cantidad, 2), f2(d.precioUnitario, dec), d.descuentoValor && d.descuentoValor > 0 ? "-" + f2(d.descuentoValor, dec) : f2(0, dec), f2(d.subtotal, dec),
  ]);
  const cuf = doc.siatFactura?.cuf ?? "";
  const identificacion: Array<[string, string | { html: string }]> = [[`${titulo} N°:`, numero]];
  if (valida) identificacion.push(["COD. AUTORIZACIÓN:", cuf || "PENDIENTE DE SIAT"]);
  const fueraDeLinea = doc.codigoEmision === 2;
  const pieExtra = valida
    ? `<div class="legal-box"><div class="leyenda-text">${LEY}</div>${doc.leyenda && doc.leyenda.trim() !== LEY ? `<div class="leyenda-text">${esc(doc.leyenda)}</div>` : ""}<div class="modalidad-text">"${fueraDeLinea ? LEY_OFF : LEY_ON}"</div></div>
<div class="bottom-row"><div class="signatures"><div class="sig-box"><div class="sig-line"></div><div class="sig-label">Elaborado Por</div><div>Firma y Sello</div></div><div class="sig-box"><div class="sig-line"></div><div class="sig-label">Recibido Por</div><div>Firma del Cliente</div></div></div></div>`
    : "";
  return informeCartaHtml({
    emp, titulo, tituloVentana: `${esNota ? "Nota de venta" : "Factura"} ${numero}`, identificacion, pieExtra,
    pie: emp.footer || (valida ? "Este documento es válido como factura fiscal original." : ""),
    cuerpo: [
      rechazada ? '<div class="aviso-box">NO VÁLIDO<br>RECHAZADO POR IMPUESTOS (SIN)<br>NO ENTREGAR — SIN DERECHO A CRÉDITO FISCAL</div>' : valida ? '<div class="document-subtitle">(Con Derecho a Crédito Fiscal)</div>' : "",
      datosHtml({
        izq: [["NOMBRE/RAZÓN SOCIAL:", doc.nombreCliente ?? "CONSUMIDOR FINAL"], ["NIT/CI/CEX:", { html: esc(nit) + (doc.nitInvalido ? '<span class="nit-invalido">NIT NO VÁLIDO</span>' : "") }]],
        der: [["FECHA DE EMISIÓN:", fechaBo(doc.fecha)], ["MÉTODO DE PAGO:", metodo]],
      }),
      tablaHtml({
        columnas: [{ titulo: "Código", ancho: 14 }, { titulo: "Descripción", ancho: 42, align: "l" }, { titulo: "Cant.", ancho: 9, align: "c" }, { titulo: "P. Unitario", ancho: 13, align: "r" }, { titulo: "Descuento", ancho: 12, align: "r" }, { titulo: "Subtotal", ancho: 10, align: "r" }],
        filas, marcaAgua: emp.fondoCarta || emp.logo, sello: doc.estado.startsWith("ANULADA") ? "ANULADO" : undefined,
      }),
      totalesHtml([
        ["DESCUENTO", "Bs. " + f2(Math.max(0, doc.descuento), dec)],
        ["TOTAL:", "Bs. " + f2(doc.montoTotal, dec), { grande: true }],
        ...(valida ? [["IMPORTE BASE CRÉDITO FISCAL:", "Bs. " + f2(doc.montoTotal, dec)] as [string, string]] : []),
      ]),
      sonHtml(numeroEnLetras(doc.montoTotal)),
    ],
  });
}
