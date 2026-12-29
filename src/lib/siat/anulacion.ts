/** Anulación de una factura ante Impuestos. La anulación en el sistema (stock, caja) la hace la ruta de anular. */
import { prisma } from "@/lib/prisma";
import { auditar, json } from "./auditar";
import { ambienteActivo } from "./config";
import { cargarCredenciales, faltantes } from "./credenciales-bd";
import { obtenerConfiguracionCompleta } from "./credenciales";
import { anulacion, reversionAnulacion } from "./operaciones-soap";
import { textoMensajes, type Respuesta } from "./soap";

function confirmada(d: Respuesta) {
  if (d?.transaccion !== true) return false;
  const c = d.codigoEstado ?? d.codigoRecepcionEstado;
  return c == null || c === "" || ![902, 904].includes(Number(c));
}

export async function anularEnImpuestos(idFactura: number, motivo: number, idUsuario?: number | null): Promise<{ success: boolean; error?: string }> {
  const falta = await faltantes();
  if (falta.length) return { success: false, error: `Falta en Configuraciones: ${falta.join(", ")}.` };
  await cargarCredenciales();
  const sf = await prisma.siatFactura.findUnique({ where: { idFactura } });
  if (!sf?.cuf) return { success: false, error: "La factura no tiene código de Impuestos." };
  if (sf.ambiente != null && sf.ambiente !== ambienteActivo()) return { success: false, error: "La factura es del otro ambiente (Pruebas/Producción)." };
  if (sf.fechaEmision && (Date.now() - sf.fechaEmision.getTime()) / 86_400_000 > 60) return { success: false, error: "Pasaron más de 60 días: Impuestos ya no permite anularla." };
  const cfg = await obtenerConfiguracionCompleta();
  if (!cfg?.cufd) return { success: false, error: "No hay CUIS/CUFD para anular." };
  const registro = await prisma.siatAnulacion.create({ data: { idSiatFactura: sf.id, cuf: sf.cuf, codigoMotivo: motivo, idUsuario: idUsuario ?? null } });
  let data: Respuesta;
  try {
    data = await anulacion({
      nit: cfg.nit, cuis: cfg.cuis, cufd: cfg.cufd, codigoSucursal: cfg.codigoSucursal, codigoPuntoVenta: sf.puntoVenta,
      codigoDocumentoSector: sf.sector ?? 1, codigoEmision: 1, tipoFacturaDocumento: sf.tipoFactura ?? 1, codigoModalidad: cfg.codigoModalidad,
    }, sf.cuf, motivo);
  } catch (e) {
    await prisma.siatAnulacion.update({ where: { id: registro.id }, data: { estado: "ERROR", mensajeError: (e as Error).message } });
    return { success: false, error: "Impuestos no respondió: " + (e as Error).message };
  }
  const ok = confirmada(data);
  const error = ok ? null : textoMensajes(data) || "Impuestos no confirmó la anulación.";
  await prisma.siatAnulacion.update({ where: { id: registro.id }, data: { estado: ok ? "ACEPTADA" : "RECHAZADA", respuestaSiat: json(data), mensajeError: error } });
  if (!ok) return { success: false, error: error! };
  await prisma.siatFactura.update({ where: { id: sf.id }, data: { estado: "ANULADA" } });
  await auditar("ANULACION_SIAT", "facturas", idFactura, idUsuario, { cuf: sf.cuf, motivo });
  return { success: true };
}

/** Reversión de una anulación aceptada: Impuestos vuelve a dar la factura por vigente. Solo se permite una vez. */
export async function revertirEnImpuestos(idFactura: number, idUsuario?: number | null): Promise<{ success: boolean; error?: string }> {
  const falta = await faltantes();
  if (falta.length) return { success: false, error: `Falta en Configuraciones: ${falta.join(", ")}.` };
  await cargarCredenciales();
  const sf = await prisma.siatFactura.findUnique({ where: { idFactura } });
  if (sf?.estado === "REVERTIDA") return { success: false, error: "Esta factura ya fue revertida. La reversión solo se permite una vez." };
  if (!sf?.cuf || sf.estado !== "ANULADA") return { success: false, error: "Solo se puede revertir una factura anulada en Impuestos." };
  if (sf.ambiente != null && sf.ambiente !== ambienteActivo()) return { success: false, error: "La factura es del otro ambiente (Pruebas/Producción)." };
  const cfg = await obtenerConfiguracionCompleta();
  if (!cfg?.cufd) return { success: false, error: "No hay CUIS/CUFD para revertir." };
  const registro = await prisma.siatReversion.create({ data: { cuf: sf.cuf } });
  let data: Respuesta;
  try {
    data = await reversionAnulacion({
      nit: cfg.nit, cuis: cfg.cuis, cufd: cfg.cufd, codigoSucursal: cfg.codigoSucursal, codigoPuntoVenta: sf.puntoVenta,
      codigoDocumentoSector: sf.sector ?? 1, codigoEmision: 1, tipoFacturaDocumento: sf.tipoFactura ?? 1, codigoModalidad: cfg.codigoModalidad,
    }, sf.cuf);
  } catch (e) {
    await prisma.siatReversion.update({ where: { id: registro.id }, data: { estado: "ERROR" } });
    return { success: false, error: "Impuestos no respondió: " + (e as Error).message };
  }
  const ok = confirmada(data);
  await prisma.siatReversion.update({ where: { id: registro.id }, data: { estado: ok ? "ACEPTADA" : "RECHAZADA", respuestaSiat: json(data) } });
  if (!ok) return { success: false, error: textoMensajes(data) || "Impuestos no confirmó la reversión." };
  await prisma.siatFactura.update({ where: { id: sf.id }, data: { estado: "REVERTIDA" } });
  await auditar("REVERSION_SIAT", "facturas", idFactura, idUsuario, { cuf: sf.cuf });
  return { success: true };
}
