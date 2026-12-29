/** Paquetes de contingencia: las facturas hechas sin conexión viajan juntas. */
import { prisma } from "@/lib/prisma";
import { auditar, json } from "./auditar";
import { ambienteActivo, siatParams } from "./config";
import { cargarCredenciales, faltantes } from "./credenciales-bd";
import { obtenerConfiguracionCompleta } from "./credenciales";
import { resolverEstado } from "./estado-recepcion";
import { recepcionPaquete, validacionRecepcion } from "./operaciones-soap";
import { esTimeout, sha256, textoMensajes, type Respuesta } from "./soap";
import { crearTarGz } from "./tar";

const MAX_POR_PAQUETE = 500;
export type ResultadoPaquete = { success: boolean; error?: string; id_paquete?: number; cantidad?: number; pendiente?: boolean };

export async function pendientes(sector?: number) {
  await cargarCredenciales();
  return prisma.siatFactura.findMany({
    where: {
      codigoEmision: 2, estado: "PENDIENTE", paqueteId: null, ambiente: ambienteActivo(),
      factura: { is: { estado: { notIn: ["ANULADA", "ANULADA_LOCALMENTE"] } } }, ...(sector ? { sector } : {}),
    },
    orderBy: { id: "asc" },
  });
}

export async function generarPaquete(p: { idEvento: number; sector: number; idUsuario?: number | null }): Promise<ResultadoPaquete> {
  const ev = await prisma.siatEvento.findUnique({ where: { id: p.idEvento } });
  if (!ev?.codigoRecepcion) return { success: false, error: "El evento todavía no está registrado en Impuestos." };
  const items = (await pendientes(p.sector)).slice(0, MAX_POR_PAQUETE);
  if (!items.length) return { success: false, error: "No hay facturas sin conexión pendientes." };
  const cfg = await obtenerConfiguracionCompleta();
  if (!cfg) return { success: false, error: "Sin CUIS/CUFD." };
  const cafc = siatParams.cafc(p.sector) || null;
  if (!cafc && [5, 6, 7].includes(ev.codigoEvento)) return { success: false, error: "Falta el CAFC para este tipo de corte." };
  const paquete = await prisma.siatPaquete.create({
    data: {
      codigoEmision: 2, cantidadFacturas: items.length, idEvento: ev.id, sector: p.sector, cafc, cufd: ev.cufdEvento, cuis: cfg.cuis,
      puntoVenta: items[0].puntoVenta, codigoRecepcionEvento: ev.codigoRecepcion, usuarioId: p.idUsuario ?? null,
    },
  });
  await prisma.siatFactura.updateMany({ where: { id: { in: items.map((i) => i.id) } }, data: { paqueteId: paquete.id, idEvento: ev.id, cafc } });
  await auditar("GENERAR_PAQUETE", "siat_paquetes", paquete.id, p.idUsuario, { cantidad: items.length, evento: ev.id });
  return { success: true, id_paquete: paquete.id, cantidad: items.length };
}

export async function enviarPaquete(id: number, idUsuario?: number | null): Promise<ResultadoPaquete> {
  const falta = await faltantes();
  if (falta.length) return { success: false, error: `Falta en Configuraciones: ${falta.join(", ")}.` };
  const paq = await prisma.siatPaquete.findUnique({ where: { id } });
  if (!paq) return { success: false, error: "Paquete no encontrado." };
  if (paq.estadoPaquete === "anulado") return { success: false, error: "El paquete está inactivo." };
  if (paq.estadoPaquete === "validado") return { success: true, id_paquete: id };
  if (paq.codigoRecepcion && paq.estadoPaquete === "enviado") return validarPaquete(id, idUsuario);
  const items = await prisma.siatFactura.findMany({ where: { paqueteId: id }, orderBy: { id: "asc" } });
  if (!items.length) return { success: false, error: "El paquete no tiene facturas." };
  const cfg = await obtenerConfiguracionCompleta();
  if (!cfg) return { success: false, error: "Sin CUIS/CUFD." };
  // Solo un envío a la vez del mismo paquete.
  const tomado = await prisma.siatPaquete.updateMany({
    where: { id, OR: [{ estadoEnvio: { not: "enviando" } }, { updatedAt: { lt: new Date(Date.now() - 5 * 60_000) } }] },
    data: { estadoEnvio: "enviando", fechaEnvio: new Date(), intentosEnvio: { increment: 1 } },
  });
  if (!tomado.count) return { success: false, error: "El paquete ya se está enviando." };
  const tar = crearTarGz(items.map((s) => ({ nombre: `${s.cuf}.xml`, contenido: s.xmlGenerado ?? "" })));
  const base = {
    nit: cfg.nit, cuis: paq.cuis ?? cfg.cuis, cufd: paq.cufd ?? cfg.cufd, codigoSucursal: cfg.codigoSucursal, codigoPuntoVenta: paq.puntoVenta,
    codigoDocumentoSector: paq.sector ?? 1, codigoEmision: 2, tipoFacturaDocumento: 1, codigoModalidad: cfg.codigoModalidad,
  };
  try {
    const { respuesta: r } = await recepcionPaquete(base, tar, { cantidadFacturas: items.length, codigoEvento: paq.codigoRecepcionEvento, cafc: paq.cafc });
    const ok = r?.transaccion === true && !!r?.codigoRecepcion;
    const error = ok ? null : textoMensajes(r) || "Impuestos rechazó el paquete.";
    await prisma.siatPaquete.update({
      where: { id },
      data: { hashArchivo: sha256(tar), codigoRecepcion: ok ? String(r.codigoRecepcion) : null, estadoPaquete: ok ? "enviado" : "rechazado", estadoEnvio: ok ? "verificando" : "error", respuestaSiat: json(r), mensajeError: error },
    });
    await auditar("ENVIAR_PAQUETE", "siat_paquetes", id, idUsuario, { ok });
    return ok ? validarPaquete(id, idUsuario) : { success: false, error: error!, id_paquete: id };
  } catch (e) {
    await prisma.siatPaquete.update({ where: { id }, data: { estadoEnvio: esTimeout(e) ? "timeout" : "error", mensajeError: (e as Error).message } });
    return { success: false, error: (e as Error).message, id_paquete: id };
  }
}

export async function validarPaquete(id: number, idUsuario?: number | null): Promise<ResultadoPaquete> {
  const paq = await prisma.siatPaquete.findUnique({ where: { id } });
  if (!paq?.codigoRecepcion) return { success: false, error: "El paquete todavía no fue recibido." };
  const cfg = await obtenerConfiguracionCompleta();
  if (!cfg) return { success: false, error: "Sin CUIS/CUFD." };
  let r: Respuesta;
  try {
    r = await validacionRecepcion({
      nit: cfg.nit, cuis: paq.cuis ?? cfg.cuis, cufd: paq.cufd ?? cfg.cufd, codigoSucursal: cfg.codigoSucursal, codigoPuntoVenta: paq.puntoVenta,
      codigoDocumentoSector: paq.sector ?? 1, codigoEmision: 2, tipoFacturaDocumento: 1, codigoModalidad: cfg.codigoModalidad,
    }, paq.codigoRecepcion);
  } catch (e) {
    return { success: false, error: (e as Error).message, pendiente: true };
  }
  const est = resolverEstado(r);
  if (est === "pendiente" || est === "desconocido") {
    await prisma.siatPaquete.update({ where: { id }, data: { estadoPaquete: "enviado", estadoEnvio: "verificando", respuestaSiat: json(r), numeroIntento: { increment: 1 } } });
    return { success: true, pendiente: true, id_paquete: id };
  }
  const bien = est === "validado";
  const total = await prisma.siatFactura.count({ where: { paqueteId: id } });
  const error = bien ? null : textoMensajes(r) || `Paquete ${est}.`;
  await prisma.siatPaquete.update({
    where: { id },
    data: {
      estadoPaquete: bien ? "validado" : est, estadoEnvio: bien ? "completado" : "error", respuestaSiat: json(r), mensajeError: error,
      cantidadProcesadas: total, cantidadExitosas: bien ? total : 0, cantidadRechazadas: bien ? 0 : total,
    },
  });
  await prisma.siatFactura.updateMany({
    where: { paqueteId: id, estado: "PENDIENTE" },
    data: bien ? { estado: "VALIDADA", codigoRecepcion: paq.codigoRecepcion, mensajeError: null, fechaEnvio: new Date() }
      : { estado: est === "observado" ? "OBSERVADA" : "RECHAZADA", mensajeError: error, paqueteId: null },
  });
  await auditar("VALIDAR_PAQUETE", "siat_paquetes", id, idUsuario, { estado: est });
  return { success: bien, id_paquete: id, error: error ?? undefined };
}

/** No se borra: queda «anulado» (inactivo) y sus facturas vuelven a estar pendientes. */
export async function inactivarPaquete(id: number, idUsuario?: number | null): Promise<ResultadoPaquete> {
  const paq = await prisma.siatPaquete.findUnique({ where: { id } });
  if (!paq) return { success: false, error: "Paquete no encontrado." };
  if (paq.estadoPaquete === "validado" || paq.estadoPaquete === "enviado") return { success: false, error: "Impuestos ya recibió este paquete." };
  await prisma.siatFactura.updateMany({ where: { paqueteId: id, estado: "PENDIENTE" }, data: { paqueteId: null } });
  await prisma.siatPaquete.update({ where: { id }, data: { estadoPaquete: "anulado", estadoEnvio: "anulado" } });
  await auditar("INACTIVAR_PAQUETE", "siat_paquetes", id, idUsuario);
  return { success: true };
}
