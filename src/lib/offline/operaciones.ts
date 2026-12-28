import type { Operacion } from "./tipos";

type Body = Record<string, unknown>;

const texto = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, 60) : "");
const bs = (value: unknown) =>
  `Bs ${(Number(value) || 0).toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const lineas = (value: unknown) => {
  const count = Array.isArray(value) ? value.length : 0;
  return `${count} ${count === 1 ? "producto" : "productos"}`;
};

// Las pantallas que muestran result.message reciben este aviso.
const guardado = () => ({ message: "Guardado en este equipo. Se enviará solo cuando vuelva el internet." });

const crear = (
  ruta: RegExp,
  titulo: (body: Body) => string,
  aplica?: (body: Body) => boolean,
): Operacion => ({ metodo: "POST", ruta, titulo, aplica, respuesta: guardado });

/**
 * Operaciones del resto del sistema que funcionan sin internet (las ventas van aparte).
 * Solo registros nuevos: ni ediciones, ni anulaciones, ni aprobaciones.
 */
export const operaciones: Operacion[] = [
  // El alta desde el cobro de una venta y la importación de archivos mandan otros campos: no entran aquí.
  crear(/^\/api\/clientes$/, (body) => `Cliente ${texto(body.nombre)}`, (body) => "estado" in body && "telefono" in body),
  crear(/^\/api\/proveedores$/, (body) => `Proveedor ${texto(body.nombreFiscal)}`),
  // El alta rápida dentro de un producto necesita el número que da el servidor: solo la del catálogo.
  crear(/^\/api\/catalogos$/, (body) => `${texto(body.entity).replace(/^./, (letra) => letra.toUpperCase())} ${texto(body.nombre)}`, (body) => "descripcion" in body),
  crear(/^\/api\/productos$/, (body) => `Producto ${texto(body.nombre)}`),

  crear(/^\/api\/caja\/movimientos$/, (body) => `${body.tipo === "EGRESO" ? "Egreso" : "Ingreso"} de caja ${bs(body.monto)} (${texto(body.concepto)})`),
  crear(
    /^\/api\/finanzas\/caja-chica$/,
    (body) => body.accion === "GASTO" ? `Gasto de caja chica ${bs(body.montoGasto)}` : `Caja chica ${bs(body.montoFondo)} para ${texto(body.beneficiario)}`,
    (body) => body.accion === "SOLICITAR" || body.accion === "GASTO",
  ),
  crear(/^\/api\/finanzas$/, (body) => `Pago a proveedor ${bs(body.amount)}`),
  crear(/^\/api\/finanzas\/cobros$/, (body) => `Cobro a cliente ${bs(body.amount)}`),
  crear(/^\/api\/finanzas\/cobros\/ingresos$/, (body) => `Cobro de ${texto(body.cliente)} ${bs(body.monto)}`),
  crear(
    /^\/api\/finanzas\/pagos\/compras$/,
    (body) => `Pago a ${texto(body.pagarA)} ${bs((Number(body.efectivoBs) || 0) + (Number(body.tarjetaBs) || 0))}`,
  ),
  crear(/^\/api\/finanzas\/flujo-caja$/, (body) => `${body.tipo === "SALIDA" ? "Salida" : "Ingreso"} de dinero ${bs(body.monto)} (${texto(body.deudorAcreedor)})`),
  crear(/^\/api\/contabilidad\/asientos$/, (body) => `Asiento contable ${texto(body.glosa)}`, (body) => !body.id),

  crear(/^\/api\/compras$/, (body) => `Compra a ${texto(body.supplierName) || "proveedor"} (${lineas(body.items)})`),
  crear(/^\/api\/pedidos$/, (body) => `Pedido a ${texto(body.supplierName) || "proveedor"} (${lineas(body.items)})`),
  crear(/^\/api\/cotizaciones$/, (body) => `Cotización para ${texto(body.customerName) || "consumidor final"} (${lineas(body.items)})`),
  crear(/^\/api\/devoluciones$/, (body) => `Solicitud de devolución (${Number(body.quantity) || 0} u.)`),

  crear(/^\/api\/inventario$/, (body) => `Conteo de inventario: hay ${Number(body.countedQuantity) || 0}`),
  crear(
    /^\/api\/inventario\/movimientos$/,
    (body) => `${body.tipo === "INGRESO" ? "Ingreso" : "Salida"} de inventario (${lineas(body.lineas)})`,
    // Ni descartes de lote ni cambios sobre una salida que ya existe.
    (body) =>
      body.tipo === "INGRESO" ||
      (body.tipo === "SALIDA" && Array.isArray(body.lineas) && body.lineas.every((line: Body) => !line.movimientoId)),
  ),
  crear(/^\/api\/traspasos$/, (body) => `Traspaso entre sucursales (${lineas(body.items)})`),
];
