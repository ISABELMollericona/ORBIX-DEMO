import { datosHtml, f2, fechaBo, informeCartaHtml, notaHtml, sonHtml, tablaHtml, totalesHtml, type EmpresaCarta } from "@/lib/impresion/informe-carta";
import { numeroEnLetras } from "@/lib/impresion/letras";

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
