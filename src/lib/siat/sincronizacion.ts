/** Catálogos de Impuestos → tablas de ORBIX. */
import { prisma } from "@/lib/prisma";
import { auditar } from "./auditar";
import { faltantes } from "./credenciales-bd";
import { guardarAjuste, obtenerConfiguracionCompleta } from "./credenciales";
import { sincronizar } from "./operaciones-soap";
import { lista, textoMensajes, type Respuesta } from "./soap";

export const CATALOGOS: Record<string, string> = {
  tipo_documento: "sincronizarParametricaTipoDocumentoIdentidad",
  sector_documento: "sincronizarParametricaTipoDocumentoSector",
  tipo_factura: "sincronizarParametricaTiposFactura",
  metodo_pago: "sincronizarParametricaTipoMetodoPago",
  moneda: "sincronizarParametricaTipoMoneda",
  unidad_medida: "sincronizarParametricaUnidadMedida",
  motivo_anulacion: "sincronizarParametricaMotivoAnulacion",
  evento: "sincronizarParametricaEventosSignificativos",
  pais: "sincronizarParametricaPaisOrigen",
  tipo_emision: "sincronizarParametricaTipoEmision",
  tipo_punto_venta: "sincronizarParametricaTipoPuntoVenta",
  tipo_habitacion: "sincronizarParametricaTipoHabitacion",
  mensajes_servicios: "sincronizarListaMensajesServicios",
};

async function pedir(metodo: string) {
  const c = await obtenerConfiguracionCompleta();
  if (!c) throw new Error("Falta el CUIS.");
  const r = await sincronizar(metodo, { nit: c.nit, cuis: c.cuis, codigoSucursal: c.codigoSucursal, codigoPuntoVenta: c.codigoPuntoVenta });
  if (r?.transaccion !== true) throw new Error(textoMensajes(r) || "Impuestos no entregó el catálogo.");
  return r;
}

/** Los códigos que ya no vienen quedan inactivos (nunca se borran). */
async function guardar(tipo: string, filas: { codigo: number; descripcion: string }[]) {
  const actuales = await prisma.sinCatalogo.findMany({ where: { tipo } });
  const porCodigo = new Map(actuales.map((a) => [a.codigo, a]));
  const vistos = new Set<number>();
  const nuevas: { tipo: string; codigo: number; descripcion: string }[] = [];
  for (const f of filas) {
    if (!Number.isInteger(f.codigo) || vistos.has(f.codigo)) continue;
    vistos.add(f.codigo);
    const a = porCodigo.get(f.codigo);
    if (!a) nuevas.push({ tipo, ...f });
    else if (a.descripcion !== f.descripcion || !a.activo) await prisma.sinCatalogo.update({ where: { id: a.id }, data: { descripcion: f.descripcion, activo: true } });
  }
  if (nuevas.length) await prisma.sinCatalogo.createMany({ data: nuevas });
  const sobran = actuales.filter((a) => !vistos.has(a.codigo)).map((a) => a.id);
  if (sobran.length) await prisma.sinCatalogo.updateMany({ where: { id: { in: sobran } }, data: { activo: false } });
  return vistos.size;
}

const codigos = (r: Respuesta) => lista(r.listaCodigos).map((x) => ({ codigo: Number((x as Respuesta).codigoClasificador), descripcion: String((x as Respuesta).descripcion ?? "") }));

async function actividades() {
  const r = await pedir("sincronizarActividades");
  const filas = lista(r.listaActividades) as Respuesta[];
  const hay = new Set((await prisma.siatActividad.findMany()).map((a) => a.codigoCaeb));
  const nuevas = filas.filter((a) => a.codigoCaeb && !hay.has(String(a.codigoCaeb)))
    .map((a) => ({ codigoCaeb: String(a.codigoCaeb), descripcion: String(a.descripcion ?? ""), tipoActividad: String(a.tipoActividad ?? "P") }));
  if (nuevas.length) await prisma.siatActividad.createMany({ data: nuevas });
  return guardar("actividad", filas.map((a) => ({ codigo: Number(a.codigoCaeb), descripcion: String(a.descripcion ?? "") })));
}
async function leyendas() {
  const r = await pedir("sincronizarListaLeyendasFactura");
  return guardar("leyendas", (lista(r.listaLeyendas) as Respuesta[]).map((l, i) => ({ codigo: i + 1, descripcion: String(l.descripcionLeyenda ?? "") })));
}
async function actividadesSector() {
  const r = await pedir("sincronizarListaActividadesDocumentoSector");
  return guardar("actividad_doc_sector", (lista(r.listaActividadesDocumentoSector) as Respuesta[]).map((a, i) => ({ codigo: i + 1, descripcion: `${a.codigoActividad} · sector ${a.codigoDocumentoSector} · ${a.tipoDocumentoSector ?? ""}` })));
}
async function productosServicios() {
  const r = await pedir("sincronizarListaProductosServicios");
  const hay = new Set((await prisma.siatProductoServicio.findMany({ select: { codigoActividad: true, codigoProducto: true } })).map((p) => `${p.codigoActividad}|${p.codigoProducto}`));
  const nuevas: { codigoActividad: string; codigoProducto: number; descripcion: string }[] = [];
  const filas = lista(r.listaCodigos) as Respuesta[];
  for (const p of filas) {
    const clave = `${p.codigoActividad}|${p.codigoProducto}`;
    if (!Number(p.codigoProducto) || hay.has(clave)) continue;
    hay.add(clave);
    nuevas.push({ codigoActividad: String(p.codigoActividad ?? ""), codigoProducto: Number(p.codigoProducto), descripcion: String(p.descripcionProducto ?? "") });
  }
  if (nuevas.length) await prisma.siatProductoServicio.createMany({ data: nuevas });
  return filas.length;
}

export async function sincronizarTodo(idUsuario?: number | null) {
  const falta = await faltantes();
  if (falta.length) return { success: false, error: `No se envió nada. Falta en Configuraciones: ${falta.join(", ")}.` };
  const tareas: [string, () => Promise<number>][] = [
    ["actividad", actividades], ["actividad_doc_sector", actividadesSector], ["leyendas", leyendas], ["productos_servicios", productosServicios],
    ...Object.entries(CATALOGOS).map(([k, metodo]): [string, () => Promise<number>] => [k, async () => guardar(k, codigos(await pedir(metodo)))]),
  ];
  let total = 0;
  const errores: string[] = [];
  // De a cuatro para no tardar más de lo que permite el servidor publicado.
  for (let i = 0; i < tareas.length; i += 4) {
    await Promise.all(tareas.slice(i, i + 4).map(async ([nombre, tarea]) => {
      try { total += await tarea(); } catch (e) { errores.push(`${nombre}: ${(e as Error).message}`); }
    }));
  }
  if (total) await guardarAjuste("siat_catalogos_sync", new Date().toISOString());
  await auditar("SINCRONIZAR", "sin_catalogos", null, idUsuario, { total, errores });
  return { success: !errores.length, total, error: errores.slice(0, 3).join(" | ") || undefined };
}
