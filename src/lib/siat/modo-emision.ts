/** En línea / fuera de línea (mismas claves que CHAVIX, en `configuraciones`). */
import { prisma } from "@/lib/prisma";
import { auditar } from "./auditar";
import { ambienteActivo } from "./config";
import { guardarAjuste, leerAjuste, type CfgCompleta } from "./credenciales";
import { descripcionEvento } from "./eventos";
import { verificarComunicacion } from "./operaciones-soap";

const MINUTOS_ENTRE_CHEQUEOS = 15;
export const MOTIVO_CORTE_INTERNET = 1;
export const MOTIVO_SERVICIO_CAIDO = 2;

const K = {
  modo: "siat_modo_emision", desde: "siat_modo_desde", motivo: "siat_modo_motivo", cufd: "siat_modo_cufd", control: "siat_modo_cufd_control",
  cuis: "siat_modo_cuis", chequeo: "siat_modo_proximo_chequeo", simular: "siat_simular_desconexion",
} as const;

export const estaFueraDeLinea = async () => (await leerAjuste(K.modo, "EN_LINEA")) === "FUERA_DE_LINEA";
/** El corte simulado solo existe en Pruebas. */
export const simulando = async () => ambienteActivo() === 2 && (await leerAjuste(K.simular)) === "1";
export const simular = (activo: boolean) => guardarAjuste(K.simular, activo ? "1" : "0");

export async function estado() {
  const fuera = await estaFueraDeLinea();
  return { fuera_de_linea: fuera, desde: fuera ? await leerAjuste(K.desde) : null, simulando: await simulando() };
}

export async function cufdCongelado() {
  if (!(await estaFueraDeLinea())) return null;
  const cufd = await leerAjuste(K.cufd);
  if (!cufd) return null;
  return { cufd, codigoControlCufd: await leerAjuste(K.control), cuis: await leerAjuste(K.cuis) };
}

export function motivoSegunError(mensaje: string) {
  const t = mensaje.toLowerCase();
  return ["http", "500", "503", "fault"].some((p) => t.includes(p)) ? MOTIVO_SERVICIO_CAIDO : MOTIVO_CORTE_INTERNET;
}

export async function entrarFueraDeLinea(cfg: { cufd: string; codigoControlCufd?: string; cuis?: string; codigoPuntoVenta?: number }, motivo = MOTIVO_CORTE_INTERNET) {
  if (await estaFueraDeLinea()) return;
  if (!cfg.cufd) return;
  const ahora = new Date();
  await guardarAjuste(K.desde, ahora.toISOString());
  await guardarAjuste(K.motivo, String(motivo));
  await guardarAjuste(K.cufd, cfg.cufd);
  await guardarAjuste(K.control, cfg.codigoControlCufd ?? "");
  await guardarAjuste(K.cuis, cfg.cuis ?? "");
  await guardarAjuste(K.chequeo, new Date(ahora.getTime() + MINUTOS_ENTRE_CHEQUEOS * 60_000).toISOString());
  await guardarAjuste(K.modo, "FUERA_DE_LINEA");
  await auditar("ENTRAR_FUERA_DE_LINEA", "configuraciones", null, null, { motivo });
}

export async function registrarExitoComunicacion() {
  if (await estaFueraDeLinea()) await volverEnLinea();
}

/** Cierra el corte y deja su ventana como evento «pendiente» de registrar. */
export async function volverEnLinea() {
  if (!(await estaFueraDeLinea())) return;
  const desde = await leerAjuste(K.desde), motivo = Number(await leerAjuste(K.motivo, "1")), cufd = await leerAjuste(K.cufd);
  await guardarAjuste(K.modo, "EN_LINEA");
  if (desde && cufd) {
    await prisma.siatEvento.create({
      data: {
        codigoEvento: motivo, descripcion: descripcionEvento(motivo), fechaInicioEvento: new Date(desde), fechaFinEvento: new Date(),
        cufdEvento: cufd, cuisEvento: await leerAjuste(K.cuis), estadoEvento: "pendiente",
      },
    });
  }
  await auditar("VOLVER_EN_LINEA", "siat_eventos", null, null, { desde, motivo });
}

export async function comunicacionOk() {
  if (await simulando()) return false;
  try { return (await verificarComunicacion("compra_venta")).ok; } catch { return false; }
}

/** Antes de emitir: aplica el corte simulado o intenta volver en línea cuando toca. */
export async function prepararEnvio(cfg: CfgCompleta) {
  if (await simulando()) return entrarFueraDeLinea(cfg, MOTIVO_SERVICIO_CAIDO);
  if (!(await estaFueraDeLinea())) return;
  const proximo = await leerAjuste(K.chequeo);
  if (proximo && new Date(proximo).getTime() > Date.now()) return;
  await guardarAjuste(K.chequeo, new Date(Date.now() + MINUTOS_ENTRE_CHEQUEOS * 60_000).toISOString());
  if (await comunicacionOk()) await volverEnLinea();
}
