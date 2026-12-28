// Ticket que se imprime cuando la venta todavía no llegó al servidor.
import { savedTicketPrinter } from "@/lib/desktop";
import { empresaActual } from "@/lib/impresion/empresa-cliente";
import { comprobanteTicketHtml } from "@/lib/impresion/ventas-ticket";
import type { ComprobanteCarta } from "@/lib/impresion/ventas-carta";
import { leerCatalogo } from "./ventas-catalogo";

export async function ticketProvisionalHtml(
  sale: Pick<ComprobanteCarta, "nombreCliente" | "nitCi" | "metodoPago" | "montoTotal" | "detalles" | "cliente">,
  company: { nombre: string; nit: string; direccion: string; telefono: string },
) {
  const empresa = (await leerCatalogo())?.empresa ?? { ...empresaActual(company.nombre), ...company, razonSocial: company.nombre };
  const html = comprobanteTicketHtml({
    ...sale,
    id: 0,
    numeroFactura: "PENDIENTE",
    tipoVenta: "NOTA_VENTA",
    estado: "EMITIDA",
    fecha: new Date().toISOString(),
    total: sale.montoTotal,
    descuento: 0,
    codigoEmision: null,
    siatFactura: null,
  }, empresa, { widthMm: savedTicketPrinter()?.widthMm });
  return html.replace('<div class="ticket">', '<div class="ticket"><div class="estado-anulada">PENDIENTE DE ENVÍO</div>');
}
