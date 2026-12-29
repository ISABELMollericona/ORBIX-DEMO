/** CUIS y CUFD: se piden a Impuestos, se guardan cifrados y el CUFD se renueva solo (como CHAVIX). */
import { prisma } from "@/lib/prisma";
import { encryptSiatCredential } from "@/lib/siat-credentials";
import { auditar } from "./auditar";
import { ambienteActivo, codigoSistema, siatParams } from "./config";
import { cargarCredenciales, claro, filaSiat } from "./credenciales-bd";
import { solicitarCufd, solicitarCuis } from "./operaciones-soap";
import { esTimeout, textoMensajes } from "./soap";
import { parseFechaSiat } from "./tiempo";

const MARGEN_MIN = 30;
/** Ambiente del que salieron los códigos guardados: un CUIS de Pruebas no sirve en Producción. */
const CLAVE_AMBIENTE = "siat_codigos_ambiente";

export async function guardarAjuste(clave: string, valor: string) {
  await prisma.configuracion.upsert({ where: { clave }, update: { valor }, create: { clave, valor, grupo: "siat", tipo: "text" } });
}
export async function leerAjuste(clave: string, def = "") {
  return (await prisma.configuracion.findUnique({ where: { clave } }))?.valor ?? def;
}

export type Fila = {
  id: number; nit: string; cuis: string; cufd: string; codigoControl: string;
  fechaVigenciaCuis: Date | null; fechaVigenciaCufd: Date | null;
  codigoSucursal: number; codigoPuntoVenta: number; codigoModalidad: number;
  razonSocial: string; municipio: string; direccion: string; telefono: string; actividadEconomica: string; leyenda: string;
};

export async function filaConfig(): Promise<Fila | null> {
  await cargarCredenciales();
  const f = await filaSiat();
  if (!f) return null;
  const otroAmbiente = ![String(ambienteActivo()), ""].includes(await leerAjuste(CLAVE_AMBIENTE));
  const actividad = (await leerAjuste("actividad_economica")).trim() || (f.actividadEconomica ?? "").trim()
    || (await prisma.siatActividad.findFirst({ orderBy: { id: "asc" } }))?.codigoCaeb || "";
  return {
    id: f.id,
    nit: (f.nit ?? "").trim(),
    cuis: otroAmbiente ? "" : claro(f.cuis),
    cufd: otroAmbiente ? "" : claro(f.cufd),
    codigoControl: otroAmbiente ? "" : claro(f.codigoControl),
    fechaVigenciaCuis: otroAmbiente ? null : f.fechaVigenciaCuis,
    fechaVigenciaCufd: otroAmbiente ? null : f.fechaVigenciaCufd,
    codigoSucursal: Number(f.codigoSucursal) || 0,
    codigoPuntoVenta: Number(f.codigoPuntoVenta) || 0,
    codigoModalidad: f.codigoModalidad === 1 ? 1 : 2,
    razonSocial: (f.razonSocial ?? f.nombreEmpresa ?? "").trim(),
    municipio: (f.municipio ?? "").trim(),
    direccion: (f.direccion ?? "").trim(),
    telefono: (f.telefono ?? "").trim(),
    actividadEconomica: actividad,
    leyenda: (f.leyenda ?? "").trim() || siatParams.leyenda(),
  };
}

export type CfgCompleta = {
  cuis: string; cufd: string; codigoControlCufd: string; nit: string; codigoSucursal: number; codigoModalidad: number; codigoPuntoVenta: number;
};

const vigente = (d: Date | null) => !!d && d.getTime() + MARGEN_MIN * 60_000 > Date.now();

/** CUIS + CUFD utilizables (renueva el CUFD si venció). null si no hay CUIS. */
export async function obtenerConfiguracionCompleta(): Promise<CfgCompleta | null> {
  const fila = await filaConfig();
  if (!fila || !fila.cuis) return null;
  if (fila.fechaVigenciaCuis && fila.fechaVigenciaCuis.getTime() < Date.now()) return null;
  let cufd = "", control = "";
  if (fila.cufd && vigente(fila.fechaVigenciaCufd)) { cufd = fila.cufd; control = fila.codigoControl; }
  if (!cufd) {
    const r = await renovarCufd(fila);
    if (r.success) { cufd = r.cufd!; control = r.codigoControl!; }
    // Sin conexión se sigue con el último CUFD (o el escrito a mano) para poder facturar fuera de línea.
    else if (fila.cufd && (!fila.fechaVigenciaCufd || (r.sinConexion && Date.now() - fila.fechaVigenciaCufd.getTime() < 72 * 3600_000))) {
      cufd = fila.cufd; control = fila.codigoControl;
    }
  }
  return {
    cuis: fila.cuis, cufd, codigoControlCufd: control, nit: fila.nit, codigoSucursal: fila.codigoSucursal,
    codigoModalidad: fila.codigoModalidad, codigoPuntoVenta: fila.codigoPuntoVenta,
  };
}

export async function renovarCufd(fila: Fila, idUsuario?: number | null): Promise<{ success: boolean; cufd?: string; codigoControl?: string; vigencia?: Date; mensaje: string; sinConexion?: boolean }> {
  if (!fila.cuis) return { success: false, mensaje: "Primero hay que obtener el CUIS." };
  let r;
  try {
    r = await solicitarCufd({ nit: fila.nit, cuis: fila.cuis, codigoSucursal: fila.codigoSucursal, codigoPuntoVenta: fila.codigoPuntoVenta, codigoModalidad: fila.codigoModalidad });
  } catch (e) {
    return { success: false, mensaje: (e as Error).message, sinConexion: esTimeout(e) };
  }
  if (!r?.codigo) return { success: false, mensaje: textoMensajes(r) || "Impuestos no devolvió el CUFD." };
  const codigo = String(r.codigo), control = String(r.codigoControl ?? "");
  const vigencia = parseFechaSiat(r.fechaVigencia) ?? new Date(Date.now() + 24 * 3600_000);
  await prisma.siatConfig.update({
    where: { id: fila.id },
    data: { cufdAnterior: fila.cufd || null, cufd: encryptSiatCredential(codigo), codigoControl: control ? encryptSiatCredential(control) : null, fechaVigenciaCufd: vigencia },
  });
  await prisma.siatCufdRenovacion.create({
    data: { cufd: codigo, codigoControl: control, fechaVigencia: vigencia, codigoSucursal: String(fila.codigoSucursal), codigoPuntoVenta: String(fila.codigoPuntoVenta) },
  });
  await guardarAjuste(CLAVE_AMBIENTE, String(ambienteActivo()));
  await auditar("RENOVAR_CUFD", "siat_config", fila.id, idUsuario, { vigencia });
  return { success: true, cufd: codigo, codigoControl: control, vigencia, mensaje: "CUFD renovado." };
}

export async function renovarCuis(fila: Fila, idUsuario?: number | null) {
  let r;
  try {
    r = await solicitarCuis({ nit: fila.nit, codigoSucursal: fila.codigoSucursal, codigoPuntoVenta: fila.codigoPuntoVenta, codigoModalidad: fila.codigoModalidad });
  } catch (e) {
    return { success: false as const, error: (e as Error).message };
  }
  // Si ya hay uno vigente, Impuestos responde transaccion=false pero manda el código.
  if (!r?.codigo) return { success: false as const, error: textoMensajes(r) || "Impuestos no devolvió el CUIS." };
  const vigencia = parseFechaSiat(r.fechaVigencia);
  const cambioAmbiente = !fila.cuis;
  await prisma.siatConfig.update({
    where: { id: fila.id },
    data: {
      cuis: encryptSiatCredential(String(r.codigo)), fechaVigenciaCuis: vigencia,
      codigoSistema: encryptSiatCredential(codigoSistema()),
      ...(cambioAmbiente ? { cufd: null, codigoControl: null, fechaVigenciaCufd: null } : {}),
    },
  });
  await guardarAjuste(CLAVE_AMBIENTE, String(ambienteActivo()));
  await auditar("RENOVAR_CUIS", "siat_config", fila.id, idUsuario, { vigencia });
  return { success: true as const, vigencia };
}
