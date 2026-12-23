import { datosHtml, f2, fechaBo, fechaCalendario, informeCartaHtml, seccionHtml, sonHtml, tablaHtml, totalesHtml, type EmpresaCarta } from "@/lib/impresion/informe-carta";
import { numeroEnLetras } from "@/lib/impresion/letras";

export type NoteLine = { nombre: string; marca: string; unidad: string; cantidad: number; precio: number; descuento: number; subtotal: number; vencimiento: string | null };

export type PrintNote = {
  notaNo: string; facturaNo: string; nit: string; nombre: string; fechaFactura: string; fechaNota: string; glosa: string;
  original: NoteLine[]; originalTotals: { importe: number; descuento: number; total: number };
  devolucion: NoteLine[]; devolucionImporte: number; devolucionDescuento: number; devolucionTotal: number;
};

const dia = (iso: string) => (iso ? fechaBo(iso.length === 10 ? `${iso}T12:00:00-04:00` : iso, { soloFecha: true }) : "—");

/** Nota de crédito/débito (documento interno, sin QR ni firmas) con la base carta. */
export function notePrintHtml(note: PrintNote, emp: EmpresaCarta) {
  const columnas = [{ titulo: "Producto", ancho: 30, align: "l" as const }, { titulo: "Marca", ancho: 13, align: "l" as const }, { titulo: "Cant.", ancho: 9, align: "c" as const }, { titulo: "Unidad", ancho: 10, align: "l" as const }, { titulo: "P. Unit.", ancho: 11, align: "r" as const }, { titulo: "Dto.", ancho: 9, align: "r" as const }, { titulo: "Subtotal", ancho: 10, align: "r" as const }, { titulo: "Venc.", ancho: 8, align: "c" as const }];
  const filas = (lines: NoteLine[]) => lines.map((l) => [l.nombre, l.marca, f2(l.cantidad), l.unidad, f2(l.precio, emp.decimales), f2(l.descuento, emp.decimales), f2(l.subtotal, emp.decimales), fechaCalendario(l.vencimiento)]);
  return informeCartaHtml({
    emp, titulo: "NOTA DE CRÉDITO / DÉBITO", tituloVentana: `Nota ${note.notaNo || "borrador"}`, horizontal: true,
    identificacion: [["NOTA N°:", note.notaNo || "Borrador"], ["FACTURA N°:", note.facturaNo || "—"]],
    cuerpo: [
      datosHtml({
        izq: [["NOMBRE/RAZÓN SOCIAL:", note.nombre || "—"], ["NIT/CI/CEX:", note.nit || "—"], ["GLOSA / OBSERVACIÓN:", note.glosa || "—"]],
        der: [["FECHA FACTURA:", dia(note.fechaFactura)], ["FECHA NOTA:", dia(note.fechaNota)]],
      }),
      seccionHtml("Datos factura original"),
      tablaHtml({ columnas, filas: filas(note.original), vacio: "Sin productos", marcaAgua: emp.fondoCarta || emp.logo }),
      totalesHtml([["IMPORTE", "Bs. " + f2(note.originalTotals.importe, emp.decimales)], ["DESCUENTO GENERAL", "Bs. " + f2(note.originalTotals.descuento, emp.decimales)], ["TOTAL FACTURA:", "Bs. " + f2(note.originalTotals.total, emp.decimales), { grande: true }]]),
      seccionHtml("Datos de la devolución o rescisión"),
      tablaHtml({ columnas, filas: filas(note.devolucion), vacio: "Sin productos devueltos" }),
      totalesHtml([["IMPORTE", "Bs. " + f2(note.devolucionImporte, emp.decimales)], ["DESCUENTO", "Bs. " + f2(note.devolucionDescuento, emp.decimales)], ["TOTAL DEVOLUCIÓN:", "Bs. " + f2(note.devolucionTotal, emp.decimales), { grande: true }]]),
      sonHtml(numeroEnLetras(note.devolucionTotal)),
    ],
  });
}
