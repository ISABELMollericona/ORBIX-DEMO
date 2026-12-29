/** Arma el documento fiscal a partir de una venta de ORBIX. */
import { prisma } from "@/lib/prisma";
import type { Fila } from "./credenciales";
import { num, round } from "./numeros";
import type { ConfigXml, DetalleXml, FacturaXml } from "./xml-factura";

const PAGO: Record<string, string> = { QR: "QR", EFECTIVO: "EFECTIVO", TARJETA: "TARJETA", TRANSFERENCIA: "TRANSFERENCIA", DEPOSITO: "DEPOSITO", CREDITO: "CREDITO" };
function formaPago(metodo: string, efectivo: number, qr: number) {
  if (metodo === "MIXTO" || (efectivo > 0 && qr > 0)) return "EFECTIVO_QR";
  return PAGO[metodo] ?? "OTROS";
}

export async function cargarFactura(id: number) {
  const f = await prisma.factura.findUnique({
    where: { id },
    include: {
      cliente: true,
      usuario: { select: { nombre: true, apellidos: true } },
      sucursal: { select: { codigoSin: true, nombre: true } },
      siatFactura: true,
      detalles: { orderBy: { id: "asc" }, include: { lote: true, producto: { include: { unidadMedida: true, homologacion: true } } } },
    },
  });
  if (!f) return null;
  const sf = f.siatFactura;
  const nombre = (f.nombreCliente ?? f.cliente?.nombre ?? "Consumidor final").trim();
  const documento = (f.nitCi ?? f.cliente?.nitCi ?? "").trim();
  const sinDatos = !documento && /^consumidor final$/i.test(nombre);
  const detalles: (DetalleXml & { unidad: string })[] = f.detalles.map((d) => {
    const cantidad = Number(d.cantidad), precio = Number(d.precioUnitario), subtotal = Number(d.subtotal);
    // descuentoValor de ORBIX puede ser un porcentaje: el descuento en Bs sale de la diferencia.
    const descuento = Math.max(0, round(round(cantidad * precio) - subtotal));
    const h = d.producto.homologacion?.activo ? d.producto.homologacion : null;
    return {
      id: d.id, cantidad, precioUnitario: precio, descuentoValor: descuento, idProducto: d.idProducto,
      numeroLote: d.lote?.numeroLote ?? null, fechaVencimiento: d.lote?.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
      unidad: d.producto.unidadMedida?.nombre ?? "Unidad",
      producto: {
        id: d.idProducto, codigo: d.producto.codigo, nombreComercial: d.producto.nombre,
        codigoActividad: h?.codigoActividad ?? d.producto.codigoActividadSin,
        codigoProductoSin: h?.codigoProductoSin ?? d.producto.codigoProductoSin,
        unidadCodigoSiat: d.producto.unidadMedida?.codigoSiat,
      },
    };
  });
  const xml: FacturaXml = {
    id: f.id, numeroSiat: sf?.numeroSiat ?? f.id,
    formaPago: formaPago(f.metodoPago, num(f.montoEfectivo), num(f.montoTransferencia)),
    descuentoValor: num(f.descuento), leyendaSeleccionada: f.leyenda, codigoMoneda: 1, tipoCambio: 1,
    codigoExcepcion: f.codigoExcepcion,
    cliente: sinDatos
      ? { nombre: "CONSUMIDOR FINAL", nit_ci: "1", tipo_documento: "CI" }
      : { nombre, nit_ci: documento, tipo_documento: f.tipoDocumento ?? f.cliente?.tipoDocumento ?? "CI", complemento: f.cliente?.complemento },
    usuarioNombre: `${f.usuario.nombre} ${f.usuario.apellidos ?? ""}`.trim(),
    detalles,
  };
  return { f, sf, xml, detalles };
}

export const configXml = (c: Fila): ConfigXml => ({
  nit: c.nit, codigoSucursal: c.codigoSucursal, razonSocial: c.razonSocial, municipio: c.municipio, telefono: c.telefono,
  direccion: c.direccion, actividadEconomica: c.actividadEconomica, leyenda: c.leyenda,
});

const sub = (d: DetalleXml) => round(d.cantidad * d.precioUnitario - d.descuentoValor, 2);
/** 35 si algún ítem queda en 0 (bonificación), 1 en otro caso. */
export const sectorParaEmision = (x: FacturaXml) => (x.detalles.some((d) => sub(d) <= 0) ? 35 : 1);

export function validarDetalle(x: FacturaXml): string[] {
  const e: string[] = [];
  if (!x.detalles.length) e.push("La venta no tiene productos.");
  if (x.detalles.length > 500) e.push("Impuestos admite como máximo 500 productos por factura.");
  x.detalles.forEach((d, i) => {
    if (d.cantidad <= 0 || d.precioUnitario <= 0) e.push(`Producto ${i + 1}: cantidad y precio deben ser mayores que 0.`);
  });
  if (round(x.detalles.reduce((a, d) => a + sub(d), 0) - (x.descuentoValor ?? 0), 2) <= 0) e.push("El total debe ser mayor que 0.");
  return e;
}
