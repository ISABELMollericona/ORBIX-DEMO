/** Eventos significativos (cortes) que Impuestos pide registrar antes de enviar paquetes. */
import type { SiatEvento } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { auditar, json } from "./auditar";
import { faltantes } from "./credenciales-bd";
import { filaConfig, obtenerConfiguracionCompleta, renovarCufd } from "./credenciales";
import { registrarEventoSignificativo } from "./operaciones-soap";
import { textoMensajes } from "./soap";

export const DESCRIPCION_EVENTO: Record<number, string> = {
  1: "CORTE DEL SERVICIO DE INTERNET", 2: "INACCESIBILIDAD AL SERVICIO WEB DE LA ADMINISTRACIÓN TRIBUTARIA",
  3: "INGRESO A ZONAS SIN INTERNET POR DESPLIEGUE DE PUNTO DE VENTA EN VEHICULOS AUTOMOTORES",
  4: "VENTA EN LUGARES SIN INTERNET", 5: "VIRUS INFORMÁTICO O FALLA DE SOFTWARE",
  6: "CAMBIO DE INFRAESTRUCTURA DEL SISTEMA INFORMÁTICO DE FACTURACIÓN O FALLA DE HARDWARE",
  7: "CORTE DE SUMINISTRO DE ENERGÍA ELÉCTRICA",
};
export const descripcionEvento = (c: number) => DESCRIPCION_EVENTO[c] ?? "EVENTO SIGNIFICATIVO";
const horaBolivia = (d: Date) => new Date(d.getTime() - 4 * 3600_000).toISOString().slice(0, 19);

export type ResultadoEvento = { success: boolean; error?: string; id_evento?: number };

export async function iniciarEvento(p: { codigoEvento: number; inicio: Date; fin: Date; cufdEvento?: string; idUsuario?: number | null }): Promise<ResultadoEvento> {
  const fila = await filaConfig();
  if (!fila) return { success: false, error: "Falta la configuración de Impuestos." };
  const cufdEvento = (p.cufdEvento ?? fila.cufd).trim();
  if (!cufdEvento) return { success: false, error: "No hay CUFD del momento del corte." };
  const ev = await prisma.siatEvento.create({
    data: {
      codigoEvento: p.codigoEvento, codigoPuntoVenta: fila.codigoPuntoVenta, descripcion: descripcionEvento(p.codigoEvento),
      fechaInicioEvento: p.inicio, fechaFinEvento: p.fin, cufdEvento, cuisEvento: fila.cuis, estadoEvento: "pendiente", usuarioId: p.idUsuario ?? null,
    },
  });
  return registrarVentana(ev, p.idUsuario);
}

/** Registra ante Impuestos una ventana ya cerrada, con un CUFD nuevo en el sobre. */
export async function registrarVentana(ev: SiatEvento, idUsuario?: number | null): Promise<ResultadoEvento> {
  const falta = await faltantes();
  if (falta.length) return { success: false, error: `Falta en Configuraciones: ${falta.join(", ")}.`, id_evento: ev.id };
  const fila = await filaConfig();
  if (!fila) return { success: false, error: "Falta la configuración de Impuestos.", id_evento: ev.id };
  const ren = await renovarCufd(fila, idUsuario);
  const cfg = await obtenerConfiguracionCompleta();
  if (!cfg?.cufd) return { success: false, error: ren.mensaje, id_evento: ev.id };
  await prisma.siatEvento.update({ where: { id: ev.id }, data: { intentos: { increment: 1 } } });
  try {
    const r = await registrarEventoSignificativo({
      nit: cfg.nit, cuis: cfg.cuis, cufd: cfg.cufd, codigoSucursal: cfg.codigoSucursal, codigoPuntoVenta: ev.codigoPuntoVenta ?? cfg.codigoPuntoVenta,
      cufdEvento: ev.cufdEvento ?? "", codigoMotivoEvento: ev.codigoEvento, descripcion: ev.descripcion ?? descripcionEvento(ev.codigoEvento),
      inicio: horaBolivia(ev.fechaInicioEvento ?? new Date()), fin: horaBolivia(ev.fechaFinEvento ?? new Date()),
    });
    const ok = r?.transaccion === true && !!r?.codigoRecepcionEventoSignificativo;
    await prisma.siatEvento.update({
      where: { id: ev.id },
      data: {
        estadoEvento: ok ? "registrado" : "error", codigoRecepcion: ok ? String(r.codigoRecepcionEventoSignificativo) : null,
        respuestaSiat: json(r), mensajeError: ok ? null : textoMensajes(r), fechaRegistroSiat: ok ? new Date() : null,
      },
    });
    await auditar("REGISTRAR_EVENTO", "siat_eventos", ev.id, idUsuario, { ok });
    return ok ? { success: true, id_evento: ev.id } : { success: false, error: textoMensajes(r) || "Impuestos rechazó el evento.", id_evento: ev.id };
  } catch (e) {
    await prisma.siatEvento.update({ where: { id: ev.id }, data: { estadoEvento: "error", mensajeError: (e as Error).message } });
    return { success: false, error: (e as Error).message, id_evento: ev.id };
  }
}
