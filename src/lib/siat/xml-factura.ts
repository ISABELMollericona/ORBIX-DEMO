import { bloqueDesdeFactura, validarBloque, type ClienteFactura } from "./reglas-cliente";
import { siatParams } from "./config";
import { fechaSiat } from "./tiempo";
import { fmt, round, num } from "./numeros";

export const RAICES: Record<number, string> = {
  1: "facturaComputarizadaCompraVenta",
  24: "notaFiscalComputarizadaCreditoDebito",
  35: "facturaComputarizadaCompraVentaBon",
  47: "notaComputarizadaCreditoDebitoDescuento",
};
export const nombreRaiz = (sector: number) => RAICES[sector] ?? RAICES[1];

const FORMA_PAGO: Record<string, number> = {
  EFECTIVO: 1, CONTADO: 1, TARJETA: 2, CHEQUE: 3, VALES: 4, OTROS: 5, CREDITO: 6, "CRÉDITO": 6, TRANSFERENCIA: 7, DEPOSITO: 8,
  QR: 32, BILLETERA: 32, CANAL_PAGO: 31, "PAGO ONLINE": 33, PAGO_ONLINE: 33, ONLINE: 33,
  EFECTIVO_TARJETA: 10, EFECTIVO_QR: 37, EFECTIVO_TRANSFERENCIA: 13, TARJETA_QR: 42, TRANSFERENCIA_DEPOSITO: 24,
  TRANSFERENCIA_BILLETERA: 66, TARJETA_TRANSFERENCIA_DEPOSITO: 157, EFECTIVO_DEPOSITO: 14,
};
const METODOS_CON_TARJETA = [2, 10, 16, 17, 18, 19, 20, 30, 40, 42, 50, 60, 70, 82, 83, 84, 85, 86, 87, 88, 89, 134, 135, 136, 137, 138, 139, 140, 141, 157];
export const mapearFormaPago = (f?: string | null) => FORMA_PAGO[String(f ?? "").trim().toUpperCase()] ?? 1;

export type ConfigXml = {
  nit: string; codigoSucursal: string | number; razonSocial?: string | null; municipio?: string | null; telefono?: string | null;
  direccion?: string | null; actividadEconomica?: string | null; leyenda?: string | null;
};
export type DetalleXml = {
  id?: number; cantidad: number; precioUnitario: number; descuentoValor: number;
  producto?: { id?: number; codigo?: string | null; nombreComercial?: string | null; codigoActividad?: string | null; codigoProductoSin?: string | number | null; unidadCodigoSiat?: string | number | null } | null;
  idProducto?: number | null; numeroLote?: string | null; fechaVencimiento?: string | null;
};
export type FacturaXml = {
  id: number; numeroSiat?: number | null; formaPago?: string | null; descuentoValor?: number; numeroTarjeta?: string | null;
  leyendaSeleccionada?: string | null; codigoMoneda?: number | null; tipoCambio?: number | null; montoTotalMoneda?: number | null;
  montoDevuelto?: number | null; montoDescuentoCd?: number | null; numeroFacturaOriginal?: number | null;
  cufOriginal?: string | null; fechaEmisionOriginal?: string | null; codigoExcepcion?: number | null;
  cliente: ClienteFactura; usuarioNombre?: string; detalles: DetalleXml[];
};
export type OpcionesXml = {
  config: ConfigXml; cuf: string; cufd: string; fechaEmision?: Date; codigoDocumentoSector?: number; pvEfectivo?: number;
  codigoEmision?: number; cafc?: string | null; numeroFacturaOverride?: number | null;
};

// ── Mini-serializador compatible con DOMDocument::saveXML (formatOutput, 2 espacios) ──
type Nodo = { n: string; t?: string; nil?: boolean; h?: Nodo[] };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r/g, "&#13;");
function ser(n: Nodo, nivel: number): string {
  const ind = "  ".repeat(nivel);
  if (n.h) return `${ind}<${n.n}>\n${n.h.map((x) => ser(x, nivel + 1)).join("")}${ind}</${n.n}>\n`;
  if (n.nil) return `${ind}<${n.n} xsi:nil="true"/>\n`;
  if (n.t === undefined || n.t === "") return `${ind}<${n.n}/>\n`;
  return `${ind}<${n.n}>${esc(n.t)}</${n.n}>\n`;
}
const el = (n: string, t: string): Nodo => ({ n, t });
const nil = (n: string): Nodo => ({ n, nil: true });

/** Port de App\Helpers\SiatXml::factura() (sectores 1, 24, 35, 47). */
export function generarXmlFactura(f: FacturaXml, o: OpcionesXml): string {
  const c = o.config;
  const sector = o.codigoDocumentoSector ?? 1;
  const pv = o.pvEfectivo ?? 0;
  const codigoEmision = o.codigoEmision ?? 2;
  const ajuste = sector === 24 || sector === 47;
  const fechaStr = fechaSiat(o.fechaEmision);

  const nitEmisor = String(c.nit ?? "");
  const razonSocial = String(c.razonSocial ?? "").trim();
  const municipio = String(c.municipio ?? "").trim();
  const telefono = c.telefono ? c.telefono : "0";
  const direccion = c.direccion ? c.direccion : "0";
  const actividad = String(c.actividadEconomica ?? "").trim();
  const leyenda = String(f.leyendaSeleccionada ? f.leyendaSeleccionada : c.leyenda ?? "").trim();

  const falt: string[] = [];
  if (!nitEmisor) falt.push("nitEmisor");
  if (!razonSocial) falt.push("razonSocialEmisor");
  if (!municipio) falt.push("municipio");
  if (!leyenda) falt.push("leyenda");
  if (!actividad) falt.push("actividadEconomica");
  if (falt.length) throw new Error(`Configuracion SIAT incompleta: faltan ${falt.join(", ")}. Los XSD oficiales exigen estos campos con al menos un caracter.`);

  const cab: Nodo[] = [];
  cab.push(el("nitEmisor", nitEmisor), el("razonSocialEmisor", razonSocial), el("municipio", municipio), el("telefono", String(telefono)));
  const numero = o.numeroFacturaOverride != null ? o.numeroFacturaOverride : f.numeroSiat ?? f.id;
  if (ajuste) cab.push(el("numeroNotaCreditoDebito", String(o.numeroFacturaOverride != null ? o.numeroFacturaOverride : f.id)));
  else cab.push(el("numeroFactura", String(numero)));
  cab.push(el("cuf", o.cuf), el("cufd", o.cufd), el("codigoSucursal", String(c.codigoSucursal ?? 0)), el("direccion", String(direccion)),
    el("codigoPuntoVenta", String(pv)), el("fechaEmision", fechaStr));

  const bloque = bloqueDesdeFactura(f.cliente, f.codigoExcepcion ?? null, codigoEmision);
  // validarBloque solo registra incumplimientos (en el original es un log de advertencia)
  void validarBloque(bloque, codigoEmision);
  cab.push(el("nombreRazonSocial", bloque.nombreRazonSocial), el("codigoTipoDocumentoIdentidad", String(bloque.codigoTipoDocumentoIdentidad)),
    el("numeroDocumento", bloque.numeroDocumento));
  cab.push(bloque.complemento !== null ? el("complemento", bloque.complemento) : nil("complemento"));
  cab.push(el("codigoCliente", bloque.codigoCliente));

  if (sector === 1 || sector === 35) {
    const metodo = mapearFormaPago(f.formaPago);
    cab.push(el("codigoMetodoPago", String(metodo)));
    const tarj = f.numeroTarjeta ? String(f.numeroTarjeta).trim() : "";
    cab.push(tarj && METODOS_CON_TARJETA.includes(metodo) ? el("numeroTarjeta", tarj) : nil("numeroTarjeta"));
  }
  if (ajuste) {
    cab.push(el("numeroFactura", String(num(f.numeroFacturaOriginal ?? f.id))),
      el("numeroAutorizacionCuf", f.cufOriginal ?? o.cuf), el("fechaEmisionFactura", f.fechaEmisionOriginal ?? fechaStr));
  }

  const dets = f.detalles ?? [];
  let totalCalc = 0;
  for (const d of dets) totalCalc += round((d.cantidad ?? 1) * (d.precioUnitario ?? 0) - (d.descuentoValor ?? 0), 2);
  const descAdic = num(f.descuentoValor);
  const total = round(totalCalc - descAdic, 2);
  if (total <= 0 && !ajuste) {
    throw new Error(`montoTotal invalido (${fmt(total)}): el XSD de los sectores 1 y 35 exige que sea mayor que 0. Suma de subtotales: ${fmt(totalCalc)}, descuento adicional: ${fmt(descAdic)}.`);
  }
  const totalStr = fmt(total);
  const montoDevuelto = num(f.montoDevuelto);
  let montoOriginal = total - montoDevuelto;
  if (montoOriginal <= 0) montoOriginal = total;

  if (ajuste) {
    const descCD = num(f.montoDescuentoCd);
    const montoEfectivo = montoDevuelto > 0 ? round(montoDevuelto * 0.13, 2) : 0;
    cab.push(el("montoTotalOriginal", fmt(montoOriginal)));
    if (sector === 47) cab.push(el("descuentoAdicional", "0"));
    cab.push(el("montoTotalDevuelto", fmt(montoDevuelto)), el("montoDescuentoCreditoDebito", descCD > 0 ? fmt(descCD) : "0.00"),
      el("montoEfectivoCreditoDebito", fmt(montoEfectivo)));
  } else {
    cab.push(el("montoTotal", totalStr), el("montoTotalSujetoIva", totalStr));
    const moneda = num(f.codigoMoneda, 1), tc = num(f.tipoCambio, 1);
    let mtm: number;
    if (moneda !== 2) mtm = round(total, 2);
    else if (f.montoTotalMoneda != null) mtm = round(num(f.montoTotalMoneda), 2);
    else mtm = tc > 0 ? round(total / tc, 2) : round(total, 2);
    cab.push(el("codigoMoneda", String(moneda)), el("tipoCambio", fmt(tc)), el("montoTotalMoneda", fmt(mtm)), nil("montoGiftCard"));
    cab.push(el("descuentoAdicional", fmt(descAdic)));
  }
  cab.push(bloque.codigoExcepcion !== null ? el("codigoExcepcion", String(bloque.codigoExcepcion)) : nil("codigoExcepcion"));

  if (sector === 1 || sector === 35) {
    const cafc = o.cafc === undefined ? siatParams.cafc(sector) : o.cafc;
    cab.push(codigoEmision === 2 && cafc ? el("cafc", cafc) : nil("cafc"));
  }
  cab.push(el("leyenda", leyenda), el("usuario", f.usuarioNombre?.trim() || "SISTEMA"), el("codigoDocumentoSector", String(sector)));

  const detNodos: Nodo[] = [];
  if (dets.length === 0) {
    const h: Nodo[] = [el("actividadEconomica", actividad), el("codigoProductoSin", String(siatParams.codigoProductoSin())), el("codigoProducto", "1"),
      el("descripcion", "Producto"), el("cantidad", "1.00"), el("unidadMedida", String(siatParams.unidadMedida())), el("precioUnitario", totalStr)];
    h.push(ajuste ? nil("montoDescuento") : el("montoDescuento", "0.00"), el("subTotal", totalStr));
    if (!ajuste) h.push(nil("numeroSerie"), nil("numeroImei"));
    else h.push(el("codigoDetalleTransaccion", "1"));
    detNodos.push({ n: "detalle", h });
  } else {
    let acum = 0;
    dets.forEach((d, i) => {
      const p = d.producto;
      const h: Nodo[] = [];
      if (sector === 47) h.push(el("nroItem", String(i + 1)));
      const cant = d.cantidad ?? 1, precio = d.precioUnitario ?? 0, desc = d.descuentoValor ?? 0;
      const sub = round(cant * precio - desc, 2);
      h.push(el("actividadEconomica", p?.codigoActividad || actividad),
        el("codigoProductoSin", String(p?.codigoProductoSin || siatParams.codigoProductoSin())),
        el("codigoProducto", String(p?.codigo || p?.id || d.idProducto || "")),
        el("descripcion", Array.from(p?.nombreComercial || "Producto").slice(0, 500).join("")),
        el("cantidad", fmt(cant, round(cant, 2) === cant ? 2 : 3)), el("unidadMedida", String(p?.unidadCodigoSiat || siatParams.unidadMedida())), el("precioUnitario", fmt(precio)));
      h.push(ajuste ? nil("montoDescuento") : el("montoDescuento", fmt(desc)), el("subTotal", fmt(sub)));
      if (!ajuste) h.push(nil("numeroSerie"), nil("numeroImei"));
      else {
        acum += sub;
        h.push(el("codigoDetalleTransaccion", montoDevuelto > 0 && acum > montoOriginal ? "2" : "1"));
      }
      detNodos.push({ n: "detalle", h });
    });
    if (ajuste && dets.length === 1) {
      const copia = structuredClone(detNodos[0]);
      if (montoDevuelto > 0) copia.h!.find((x) => x.n === "codigoDetalleTransaccion")!.t = "2";
      detNodos.push(copia);
    }
  }

  const raiz = nombreRaiz(sector);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<${raiz} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n` +
    ser({ n: "cabecera", h: cab }, 1) + detNodos.map((d) => ser(d, 1)).join("") + `</${raiz}>\n`;
}
