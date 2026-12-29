/** «Enviar pendientes» y «Reenviar rechazadas». */
import { prisma } from "@/lib/prisma";
import { guardarAjuste } from "./credenciales";
import { faltantes } from "./credenciales-bd";
import { emitirFactura } from "./emision";
import { iniciarEvento, registrarVentana } from "./eventos";
import * as modo from "./modo-emision";
import { enviarPaquete, generarPaquete, pendientes } from "./paquetes";

export type ResultadoEnvio = { success: boolean; enviados: number; error?: string };
const CANDADO = "siat_envio_auto_hasta";

async function tomarCandado() {
  const ahora = new Date().toISOString();
  const hasta = new Date(Date.now() + 5 * 60_000).toISOString();
  const r = await prisma.$queryRaw<unknown[]>`INSERT INTO configuraciones (clave, valor, tipo, grupo) VALUES (${CANDADO}, ${hasta}, 'text', 'siat')
    ON CONFLICT (clave) DO UPDATE SET valor = ${hasta} WHERE configuraciones.valor < ${ahora} RETURNING id`;
  return r.length > 0;
}

export async function procesarPendientes(idUsuario?: number | null): Promise<ResultadoEnvio> {
  const falta = await faltantes();
  if (falta.length) return { success: false, enviados: 0, error: `No se envió nada. Falta en Configuraciones: ${falta.join(", ")}.` };
  if (await modo.simulando()) return { success: false, enviados: 0, error: "Hay un corte simulado activo: apágalo para enviar." };
  if (!(await tomarCandado())) return { success: false, enviados: 0, error: "Ya hay un envío en curso." };
  try {
    if (await modo.estaFueraDeLinea()) {
      if (!(await modo.comunicacionOk())) return { success: false, enviados: 0, error: "Impuestos sigue sin responder." };
      await modo.volverEnLinea();
    }
    const todas = await pendientes();
    let enviados = 0;
    const errores: string[] = [];
    for (const sector of new Set(todas.map((f) => f.sector ?? 1))) {
      const filas = todas.filter((f) => (f.sector ?? 1) === sector).slice(0, 500);
      const tiempos = filas.map((f) => (f.fechaEmision ?? f.createdAt).getTime());
      const desde = Math.min(...tiempos), hasta = Math.max(...tiempos);
      // Un paquete pertenece a un solo corte: todas sus facturas caen dentro de su ventana.
      const eventos = await prisma.siatEvento.findMany({
        where: { fechaInicioEvento: { lte: new Date(desde + 60_000) }, fechaFinEvento: { gte: new Date(hasta - 60_000) } }, orderBy: { id: "desc" },
      });
      let idEvento = eventos.find((e) => e.codigoRecepcion)?.id;
      if (!idEvento) {
        const r = eventos[0]
          ? await registrarVentana(eventos[0], idUsuario)
          : await iniciarEvento({ codigoEvento: modo.MOTIVO_CORTE_INTERNET, inicio: new Date(desde - 30_000), fin: new Date(Math.min(hasta + 30_000, Date.now())), cufdEvento: filas[0].cufd ?? undefined, idUsuario });
        if (!r.success) { errores.push(`Impuestos no registró el corte: ${r.error}`); continue; }
        idEvento = r.id_evento!;
      }
      const gen = await generarPaquete({ idEvento, sector, idUsuario });
      if (!gen.success) { errores.push(gen.error!); continue; }
      const env = await enviarPaquete(gen.id_paquete!, idUsuario);
      if (env.success) enviados += gen.cantidad!; else errores.push(env.error ?? "No se pudo enviar el paquete.");
    }
    return { success: !errores.length, enviados, error: errores.join(" | ") || undefined };
  } finally {
    await guardarAjuste(CANDADO, "");
  }
}

export async function reenviarRechazadas(idUsuario?: number | null, sucursales?: number[]): Promise<ResultadoEnvio> {
  const falta = await faltantes();
  if (falta.length) return { success: false, enviados: 0, error: `No se envió nada. Falta en Configuraciones: ${falta.join(", ")}.` };
  if (await modo.simulando()) return { success: false, enviados: 0, error: "Hay un corte simulado activo: apágalo para enviar." };
  const filas = await prisma.siatFactura.findMany({
    where: { estado: { in: ["RECHAZADA", "OBSERVADA", "ERROR"] }, factura: { is: { estado: { notIn: ["ANULADA", "ANULADA_LOCALMENTE"] }, ...(sucursales ? { sucursalId: { in: sucursales } } : {}) } } },
    orderBy: { id: "asc" }, take: 20,
  });
  let enviados = 0;
  let porPaquete = false;
  const errores: string[] = [];
  for (const f of filas) {
    if (f.codigoEmision === 2) {
      await prisma.siatFactura.update({ where: { id: f.id }, data: { estado: "PENDIENTE", paqueteId: null, idEvento: null } });
      porPaquete = true;
      continue;
    }
    const r = await emitirFactura(f.idFactura, { idUsuario });
    if (r.success) enviados++; else errores.push(r.error ?? "Impuestos volvió a rechazar la factura.");
  }
  if (porPaquete || !filas.length) {
    const p = await procesarPendientes(idUsuario);
    enviados += p.enviados;
    if (p.error) errores.push(p.error);
  }
  return { success: !errores.length, enviados, error: [...new Set(errores)].join(" | ") || undefined };
}
