/** Emisión de una venta como factura ante Impuestos (misma lógica que CHAVIX). */
import { prisma } from "@/lib/prisma";
import { auditar, json } from "./auditar";
import { ambienteActivo, siatParams } from "./config";
import { faltantes } from "./credenciales-bd";
import { filaConfig, obtenerConfiguracionCompleta, renovarCufd, type CfgCompleta, type Fila } from "./credenciales";
import { generarCuf } from "./cuf";
import { resolverEstado } from "./estado-recepcion";
import { cargarFactura, configXml, sectorParaEmision, validarDetalle } from "./factura-datos";
import * as modo from "./modo-emision";
import * as numeracion from "./numeracion";
import { recepcionFactura, verificacionEstado } from "./operaciones-soap";
import { bloqueDesdeFactura, validarBloque } from "./reglas-cliente";
import { esTimeout, mensajesSiat, sha256, textoMensajes, type Respuesta } from "./soap";
import { generarXmlFactura } from "./xml-factura";

export type ResultadoEmision = { success: boolean; error?: string; cuf?: string; estado_siat?: string; offline?: boolean };

/** Estados en los que la factura ya no se puede volver a emitir. */
const CERRADOS = ["VALIDADA", "ENVIADA", "ANULADA", "PENDIENTE"];
class ForzadoOffline extends Error {}

export type OpcionesEmision = { idUsuario?: number | null; excepcion?: boolean; _reintento?: boolean };

export async function emitirFactura(idFactura: number, o: OpcionesEmision = {}): Promise<ResultadoEmision> {
  const falta = await faltantes();
  if (falta.length) return { success: false, error: `No se envió nada. Falta en Configuraciones: ${falta.join(", ")}.` };
  const datos = await cargarFactura(idFactura);
  if (!datos) return { success: false, error: "Venta no encontrada." };
  const { f, sf, xml: fx } = datos;
  if (f.estado.startsWith("ANULADA")) return { success: false, error: "La venta está anulada." };
  if (sf && CERRADOS.includes(sf.estado)) {
    return { success: false, offline: sf.estado === "PENDIENTE", error: sf.estado === "PENDIENTE" ? "Factura hecha sin conexión: se envía en paquete." : "Esta venta ya tiene factura." };
  }
  const fila = await filaConfig();
  if (!fila) return { success: false, error: "Falta la configuración de Impuestos." };
  if (f.sucursal?.codigoSin != null && f.sucursal.codigoSin !== fila.codigoSucursal) {
    return { success: false, error: `La sucursal «${f.sucursal.nombre}» tiene el código de Impuestos ${f.sucursal.codigoSin} y la configuración es de la sucursal ${fila.codigoSucursal}.` };
  }
  const errores = validarDetalle(fx);
  if (errores.length) return { success: false, error: errores.join(" ") };
  if (!siatParams.codigoProductoSin()) {
    const sinCodigo = fx.detalles.filter((d) => !d.producto?.codigoProductoSin).map((d) => d.producto?.nombreComercial ?? "Producto");
    if (sinCodigo.length) return { success: false, error: `Falta el código de Impuestos en: ${sinCodigo.slice(0, 5).join(", ")}. Asígnalo en Homologación de Productos.` };
  }
  if (!fila.actividadEconomica) return { success: false, error: "Falta la actividad económica (Configuraciones) o sincronizar los catálogos." };

  const cfg = await obtenerConfiguracionCompleta();
  if (!cfg) return { success: false, error: "Falta el CUIS. Pídelo en el Panel SIAT." };

  await modo.prepararEnvio(cfg);
  const fueraDeLinea = await modo.estaFueraDeLinea();
  if (fueraDeLinea) {
    const cg = await modo.cufdCongelado();
    if (cg) { cfg.cufd = cg.cufd; cfg.codigoControlCufd = cg.codigoControlCufd || cfg.codigoControlCufd; cfg.cuis = cg.cuis || cfg.cuis; }
  }
  if (!cfg.cufd || !cfg.codigoControlCufd) return { success: false, error: "Falta el CUFD. Revisa la conexión y vuelve a intentar." };

  const excepcion = o.excepcion ? 1 : f.codigoExcepcion;
  let bloque;
  try { bloque = bloqueDesdeFactura(fx.cliente, excepcion, 1); }
  catch (e) { return { success: false, error: (e as Error).message }; }
  const viol = validarBloque(bloque, 1);
  if (viol.length) return { success: false, error: "Datos del comprador no válidos: " + viol.join("; ") };
  fx.codigoExcepcion = excepcion;

  // Se «aparta» la venta para que dos clics no generen dos facturas.
  if (!sf) {
    try { await prisma.siatFactura.create({ data: { idFactura, estado: "ENVIANDO" } }); }
    catch { return { success: false, error: "Esta venta ya se está enviando." }; }
  } else {
    const tomada = await prisma.siatFactura.updateMany({
      where: { idFactura, OR: [{ estado: { notIn: [...CERRADOS, "ENVIANDO"] } }, { estado: "ENVIANDO", updatedAt: { lt: new Date(Date.now() - 3 * 60_000) } }] },
      data: { estado: "ENVIANDO" },
    });
    if (!tomada.count) return { success: false, error: "Esta venta ya se está enviando." };
  }

  try {
    return await enviar(datos, fila, cfg, fueraDeLinea, excepcion, o);
  } catch (e) {
    await prisma.siatFactura.updateMany({ where: { idFactura, estado: "ENVIANDO" }, data: { estado: "ERROR", mensajeError: (e as Error).message } });
    return { success: false, error: (e as Error).message };
  }
}

async function enviar(
  { f, sf, xml: fx }: NonNullable<Awaited<ReturnType<typeof cargarFactura>>>,
  fila: Fila, cfg: CfgCompleta, fueraDeLinea: boolean, excepcion: number | null | undefined, o: OpcionesEmision,
): Promise<ResultadoEmision> {
  const ambiente = ambienteActivo();
  // El número se asigna una sola vez por ambiente.
  const numero = sf?.numeroSiat && sf.ambiente === ambiente ? sf.numeroSiat : await numeracion.siguiente(ambiente);
  fx.numeroSiat = numero;
  const anterior = f.numeroFactura?.startsWith("NV-") ? f.numeroFactura : sf?.numeroAnterior ?? null;
  await prisma.siatFactura.update({ where: { idFactura: f.id }, data: { numeroSiat: numero, ambiente, numeroAnterior: anterior } });

  const sector = sectorParaEmision(fx);
  const pv = cfg.codigoPuntoVenta;
  const fecha = new Date();
  fecha.setMilliseconds(0);
  const construir = (emision: number) => {
    const cuf = generarCuf({
      nit: cfg.nit, fecha, sucursal: cfg.codigoSucursal, modalidad: cfg.codigoModalidad, tipoEmision: emision, tipoFactura: 1,
      tipoDocumentoSector: sector, numeroFactura: numero, puntoVenta: pv, codigoControlCufd: cfg.codigoControlCufd,
    });
    return { cuf, xml: generarXmlFactura(fx, { config: configXml(fila), cuf, cufd: cfg.cufd, fechaEmision: fecha, codigoDocumentoSector: sector, pvEfectivo: pv, codigoEmision: emision }) };
  };
  let { cuf, xml } = construir(1);
  const venta = (codigoEmisionSiat: number) => prisma.factura.update({
    where: { id: f.id },
    data: { numeroFactura: numeracion.formatear(numero), tipoVenta: "FACTURA", codigoEmisionSiat, codigoExcepcion: excepcion ?? null, leyenda: fila.leyenda, cafc: codigoEmisionSiat === 2 ? siatParams.cafc(sector) || null : null },
  });
  const comun = () => ({ cuf, cufd: cfg.cufd, cuis: cfg.cuis, codigoControl: cfg.codigoControlCufd, xmlGenerado: xml, hashArchivo: sha256(xml), sector, tipoFactura: 1, puntoVenta: pv, fechaEmision: fecha, idEvento: null, paqueteId: null });
  const base = { nit: cfg.nit, cuis: cfg.cuis, cufd: cfg.cufd, codigoSucursal: cfg.codigoSucursal, codigoPuntoVenta: pv, codigoDocumentoSector: sector, codigoEmision: 1, tipoFacturaDocumento: 1, codigoModalidad: cfg.codigoModalidad };

  let resp;
  try {
    if (fueraDeLinea) throw new ForzadoOffline("Sin conexión con Impuestos.");
    resp = await recepcionFactura(base, xml);
    await modo.registrarExitoComunicacion();
  } catch (e) {
    if (!esTimeout(e) && !(e instanceof ForzadoOffline)) throw e;
    const motivo = (e as Error).message;
    if (!(e instanceof ForzadoOffline)) {
      await modo.entrarFueraDeLinea({ cufd: cfg.cufd, codigoControlCufd: cfg.codigoControlCufd, cuis: cfg.cuis, codigoPuntoVenta: pv }, modo.motivoSegunError(motivo));
      // Puede que Impuestos sí la haya recibido y solo se perdiera la respuesta.
      const ver = await verificacionEstado(base, cuf).catch(() => null);
      if (ver?.transaccion === true && String(ver.codigoDescripcion ?? "").toUpperCase().includes("VALID")) {
        await venta(1);
        return cerrar(f.id, ver, comun(), o);
      }
    }
    // Fuera de línea: el código cambia (tipo de emisión 2) y la factura viaja después en un paquete.
    ({ cuf, xml } = construir(2));
    await venta(2);
    await prisma.siatFactura.update({
      where: { idFactura: f.id },
      data: { ...comun(), estado: "PENDIENTE", codigoEmision: 2, codigoRecepcion: null, cafc: siatParams.cafc(sector) || null, mensajeError: motivo, fechaEnvio: null },
    });
    await auditar("EMISION_OFFLINE", "facturas", f.id, o.idUsuario, { cuf, motivo });
    return { success: true, offline: true, cuf, estado_siat: "PENDIENTE" };
  }

  await venta(1);
  const data = resp.respuesta;
  if (data?.transaccion !== true) {
    const msgs = mensajesSiat(data);
    const error = textoMensajes(data) || "Impuestos rechazó la factura.";
    const codigo = String(msgs[0]?.codigo ?? "");
    await prisma.siatFactura.update({
      where: { idFactura: f.id },
      data: { ...comun(), estado: "RECHAZADA", codigoEmision: 1, mensajeError: error, respuestaSiat: json(data), codigoRecepcion: null, fechaEnvio: new Date() },
    });
    // CUFD vencido o no válido: se renueva y se intenta una vez más.
    if (!o._reintento && (["1002", "1003", "1005"].includes(codigo) || /CUFD/i.test(error))) {
      if ((await renovarCufd(fila, o.idUsuario)).success) return emitirFactura(f.id, { ...o, _reintento: true });
    }
    await auditar("EMISION_RECHAZADA", "facturas", f.id, o.idUsuario, { error });
    return { success: false, error, cuf, estado_siat: "RECHAZADA" };
  }
  return cerrar(f.id, data, comun(), o);
}

async function cerrar(idFactura: number, data: Respuesta, comun: Record<string, unknown> & { cuf: string }, o: OpcionesEmision): Promise<ResultadoEmision> {
  const codigoRecepcion = data.codigoRecepcion ? String(data.codigoRecepcion) : null;
  const est = resolverEstado(data);
  const estado = est === "validado" ? "VALIDADA" : est === "observado" ? "OBSERVADA" : est === "rechazado" ? "RECHAZADA" : "ENVIADA";
  const mal = estado === "OBSERVADA" || estado === "RECHAZADA";
  const error = mal ? textoMensajes(data) || "Impuestos observó la factura." : null;
  await prisma.siatFactura.update({
    where: { idFactura },
    data: { ...comun, estado, codigoEmision: 1, codigoRecepcion, respuestaSiat: json(data), mensajeError: error, fechaEnvio: new Date() },
  });
  await auditar("EMISION", "facturas", idFactura, o.idUsuario, { cuf: comun.cuf, estado, codigoRecepcion });
  return mal ? { success: false, error: error!, cuf: comun.cuf, estado_siat: estado } : { success: true, cuf: comun.cuf, estado_siat: estado };
}
