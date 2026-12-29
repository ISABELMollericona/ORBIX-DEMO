/** Envío a Impuestos de una nota de crédito ya registrada en ORBIX (sectores 24 y 47). */
import { prisma } from "@/lib/prisma";
import { auditar, json } from "./auditar";
import { siatParams } from "./config";
import { faltantes } from "./credenciales-bd";
import { filaConfig, obtenerConfiguracionCompleta, renovarCufd } from "./credenciales";
import { generarCuf } from "./cuf";
import { cargarFactura } from "./factura-datos";
import { fmt, num, round } from "./numeros";
import { recepcionFactura } from "./operaciones-soap";
import { resolverCliente } from "./reglas-cliente";
import { mensajesSiat, textoMensajes } from "./soap";
import { fechaSiat } from "./tiempo";

const e = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const NS = "http://www.w3.org/2001/XMLSchema-instance";

type Det = { descripcion: string; cantidad: number; precio: number; subTotal: number; codigoSin: string; codigoProducto: string; um: string; actividad: string };
const item = (d: Det, trans: number) =>
  `  <detalle>\n    <actividadEconomica>${e(d.actividad)}</actividadEconomica>\n    <codigoProductoSin>${d.codigoSin}</codigoProductoSin>\n    <codigoProducto>${e(d.codigoProducto)}</codigoProducto>\n` +
  `    <descripcion>${e(Array.from(d.descripcion).slice(0, 500).join(""))}</descripcion>\n    <cantidad>${fmt(d.cantidad)}</cantidad>\n    <unidadMedida>${d.um}</unidadMedida>\n    <precioUnitario>${fmt(d.precio)}</precioUnitario>\n` +
  `    <montoDescuento xsi:nil="true"/>\n    <subTotal>${fmt(d.subTotal)}</subTotal>\n    <codigoDetalleTransaccion>${trans}</codigoDetalleTransaccion>\n  </detalle>\n`;

const enviando = new Set<number>();

export async function emitirNota(idNota: number, idUsuario?: number | null, reintento = false): Promise<{ success: boolean; error?: string; cuf?: string }> {
  if (enviando.has(idNota)) return { success: false, error: "La nota ya se está enviando." };
  enviando.add(idNota);
  try { return await interno(idNota, idUsuario, reintento); }
  catch (err) { return { success: false, error: (err as Error).message }; }
  finally { enviando.delete(idNota); }
}

async function interno(idNota: number, idUsuario: number | null | undefined, reintento: boolean): Promise<{ success: boolean; error?: string; cuf?: string }> {
  const falta = await faltantes();
  if (falta.length) return { success: false, error: `No se envió nada. Falta en Configuraciones: ${falta.join(", ")}.` };
  const nota = await prisma.notaCreditoDebito.findUnique({ where: { id: idNota }, include: { detalles: true } });
  if (!nota) return { success: false, error: "Nota no encontrada." };
  if (nota.cuf && ["VALIDADA", "ANULADA"].includes(nota.estadoSiat ?? "")) return { success: false, error: "Esta nota ya fue enviada." };
  const devueltos = nota.detalles.filter((d) => d.seccion === "DEVOLUCION");
  if (!devueltos.length || !nota.idFactura) return { success: false, error: "La nota no tiene productos devueltos." };
  const doc = await cargarFactura(nota.idFactura);
  if (!doc?.sf?.cuf || !["VALIDADA", "ENVIADA", "REVERTIDA"].includes(doc.sf.estado)) return { success: false, error: "La factura original todavía no está aceptada por Impuestos." };
  const fila = await filaConfig();
  const cfg = await obtenerConfiguracionCompleta();
  if (!fila || !cfg?.cufd) return { success: false, error: "Sin CUIS/CUFD." };

  const descuento = num(nota.descuentoDevolucion);
  const sector = descuento > 0 ? 47 : 24;
  const fecha = new Date();
  fecha.setMilliseconds(0);
  const nroNota = Number(nota.nroNota) || nota.id;
  const cuf = generarCuf({
    nit: cfg.nit, fecha, sucursal: cfg.codigoSucursal, modalidad: cfg.codigoModalidad, tipoEmision: 1, tipoFactura: 3, tipoDocumentoSector: sector,
    numeroFactura: nroNota, puntoVenta: cfg.codigoPuntoVenta, codigoControlCufd: cfg.codigoControlCufd,
  });
  const cliente = doc.xml.cliente;
  const sinDocumento = String(nota.nitCiCex ?? "").trim() === "";
  const bloque = resolverCliente({
    tipoDocumento: cliente?.tipo_documento ?? "CI", numeroDocumento: sinDocumento ? "1" : nota.nitCiCex, complemento: cliente?.complemento,
    nombreRazonSocial: nota.nombreRazonSocial, codigoEmision: 1, codigoExcepcionDeclarado: doc.f.codigoExcepcion,
  });

  const lineaDe = (idProducto: number | null, nombre: string | null, cantidad: number, precio: number, subTotal: number): Det => {
    const p = doc.xml.detalles.find((d) => d.idProducto === idProducto)?.producto;
    return {
      descripcion: nombre ?? p?.nombreComercial ?? "Producto", cantidad, precio, subTotal,
      codigoSin: String(p?.codigoProductoSin || siatParams.codigoProductoSin()), codigoProducto: String(p?.codigo || idProducto || ""),
      um: String(p?.unidadCodigoSiat || siatParams.unidadMedida()), actividad: p?.codigoActividad || fila.actividadEconomica,
    };
  };
  const originales = doc.xml.detalles.map((d) => lineaDe(d.idProducto ?? null, d.producto?.nombreComercial ?? null, d.cantidad, d.precioUnitario, round(d.cantidad * d.precioUnitario - d.descuentoValor)));
  const lineas = devueltos.map((d) => lineaDe(d.idProducto, d.descripcion, Number(d.cantidad), Number(d.precioUnitario), Number(d.subtotal)));
  const devuelto = num(nota.totalDevolucion);
  const raiz = sector === 47 ? "notaComputarizadaCreditoDebitoDescuento" : "notaFiscalComputarizadaCreditoDebito";
  const nil = (n: string) => `    <${n} xsi:nil="true"/>\n`;
  const c = (n: string, v: unknown) => `    <${n}>${e(v)}</${n}>\n`;
  let x = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<${raiz} xmlns:xsi="${NS}">\n  <cabecera>\n`;
  x += c("nitEmisor", cfg.nit) + c("razonSocialEmisor", fila.razonSocial) + c("municipio", fila.municipio) + c("telefono", fila.telefono || "0") + c("numeroNotaCreditoDebito", nroNota);
  x += c("cuf", cuf) + c("cufd", cfg.cufd) + c("codigoSucursal", cfg.codigoSucursal) + c("direccion", fila.direccion || "0") + c("codigoPuntoVenta", cfg.codigoPuntoVenta);
  x += c("fechaEmision", fechaSiat(fecha)) + c("nombreRazonSocial", bloque.nombreRazonSocial) + c("codigoTipoDocumentoIdentidad", bloque.codigoTipoDocumentoIdentidad) + c("numeroDocumento", bloque.numeroDocumento);
  x += bloque.complemento !== null ? c("complemento", bloque.complemento) : nil("complemento");
  x += c("codigoCliente", bloque.codigoCliente) + c("numeroFactura", doc.sf.numeroSiat ?? doc.f.id) + c("numeroAutorizacionCuf", doc.sf.cuf) + c("fechaEmisionFactura", fechaSiat(doc.sf.fechaEmision ?? doc.f.fecha));
  x += c("montoTotalOriginal", fmt(round(originales.reduce((a, d) => a + d.subTotal, 0))));
  if (sector === 47) x += c("descuentoAdicional", fmt(descuento));
  x += c("montoTotalDevuelto", fmt(devuelto)) + c("montoDescuentoCreditoDebito", "0.00") + c("montoEfectivoCreditoDebito", fmt(round(devuelto * 0.13)));
  x += bloque.codigoExcepcion !== null ? c("codigoExcepcion", bloque.codigoExcepcion) : nil("codigoExcepcion");
  x += c("leyenda", fila.leyenda) + c("usuario", doc.xml.usuarioNombre || "SISTEMA") + c("codigoDocumentoSector", sector) + "  </cabecera>\n";
  originales.forEach((d) => (x += item(d, 1)));
  lineas.forEach((d) => (x += item(d, 2)));
  x += `</${raiz}>\n`;

  const { respuesta: data } = await recepcionFactura({
    nit: cfg.nit, cuis: cfg.cuis, cufd: cfg.cufd, codigoSucursal: cfg.codigoSucursal, codigoPuntoVenta: cfg.codigoPuntoVenta,
    codigoDocumentoSector: sector, codigoEmision: 1, tipoFacturaDocumento: 3, codigoModalidad: cfg.codigoModalidad,
  }, x);
  if (data?.transaccion !== true) {
    const m = mensajesSiat(data)[0];
    if (!reintento && ["1002", "1003"].includes(String(m?.codigo)) && (await renovarCufd(fila, idUsuario)).success) return interno(idNota, idUsuario, true);
    const error = textoMensajes(data) || "Impuestos rechazó la nota.";
    await prisma.notaCreditoDebito.update({ where: { id: idNota }, data: { estadoSiat: "RECHAZADA", respuestaSiat: JSON.stringify(json(data)), xmlGenerado: x } });
    return { success: false, error };
  }
  await prisma.notaCreditoDebito.update({
    where: { id: idNota },
    data: { cuf, cufd: cfg.cufd, estadoSiat: "VALIDADA", cufFacturaOriginal: doc.sf.cuf, xmlGenerado: x, respuestaSiat: JSON.stringify(json(data)), codigoRecepcion: data.codigoRecepcion ? String(data.codigoRecepcion) : null },
  });
  await auditar("EMISION_NOTA_SIAT", "notas_credito_debito", idNota, idUsuario, { cuf, sector });
  return { success: true, cuf };
}
