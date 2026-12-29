import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { formatDateTime } from "@/lib/siat-inspector";
import { urlQr } from "@/lib/siat/config";
import { cargarCredenciales, faltantes } from "@/lib/siat/credenciales-bd";
import { filaConfig, guardarAjuste, leerAjuste, obtenerConfiguracionCompleta, renovarCufd, renovarCuis } from "@/lib/siat/credenciales";
import { emitirFactura } from "@/lib/siat/emision";
import { descripcionEvento, iniciarEvento, registrarVentana } from "@/lib/siat/eventos";
import * as modo from "@/lib/siat/modo-emision";
import { emitirNota } from "@/lib/siat/notas";
import { verificarComunicacion } from "@/lib/siat/operaciones-soap";
import { enviarPaquete, generarPaquete, inactivarPaquete } from "@/lib/siat/paquetes";
import { procesarPendientes, reenviarRechazadas } from "@/lib/siat/pendientes";
import { sincronizarTodo } from "@/lib/siat/sincronizacion";

// Panel SIAT: GET solo lee la base; POST son las acciones que hablan con Impuestos.
export const maxDuration = 60;

const hora = (d: Date | null) => formatDateTime(d)?.slice(0, 16) ?? null;
const RECHAZADAS = ["RECHAZADA", "OBSERVADA", "ERROR"];

async function sesion(accion: "VER" | "EDITAR") {
  const access = await requirePermission("siat", accion);
  if ("error" in access) return { error: String(access.error), status: access.status };
  const branches = await getBranchAccess(access.userId);
  if (!branches) return { error: "Usuario inactivo.", status: 401 };
  return { userId: access.userId, branchIds: branches.branchIds };
}

export async function GET() {
  const s = await sesion("VER");
  if ("error" in s) return NextResponse.json({ success: false, error: s.error }, { status: s.status });
  await cargarCredenciales(true);
  const enSucursal = { sucursalId: { in: s.branchIds } };
  const deVenta = { factura: { is: enSucursal } };
  const [fila, falta, fuera, sinFactura, facturas, pendientes, rechazadas, paquetes, eventos, notas, catalogos, productosSin, sincronizado, cafc1, cafc35, productoDefecto] = await Promise.all([
    filaConfig(),
    faltantes(),
    modo.estado(),
    prisma.factura.findMany({
      where: { ...enSucursal, estado: "EMITIDA", siatFactura: { is: null } }, orderBy: { id: "desc" }, take: 50,
      select: { id: true, numeroFactura: true, fecha: true, montoTotal: true, nombreCliente: true, nitCi: true, tipoDocumento: true },
    }),
    prisma.siatFactura.findMany({
      where: deVenta, orderBy: { updatedAt: "desc" }, take: 100,
      include: { factura: { select: { numeroFactura: true, fecha: true, montoTotal: true, nombreCliente: true, nitCi: true, tipoDocumento: true, estado: true } } },
    }),
    prisma.siatFactura.count({ where: { ...deVenta, estado: "PENDIENTE" } }),
    prisma.siatFactura.count({ where: { estado: { in: RECHAZADAS }, factura: { is: { ...enSucursal, estado: "EMITIDA" } } } }),
    prisma.siatPaquete.findMany({ where: { estadoPaquete: { not: "anulado" } }, orderBy: { id: "desc" }, take: 50 }),
    prisma.siatEvento.findMany({ orderBy: { id: "desc" }, take: 50 }),
    prisma.notaCreditoDebito.findMany({
      where: { ...enSucursal, estado: { not: "ANULADA" }, factura: { is: { siatFactura: { isNot: null } } } }, orderBy: { id: "desc" }, take: 50,
      select: { id: true, nroNota: true, nombreRazonSocial: true, totalDevolucion: true, estadoSiat: true, facturaNo: true, createdAt: true },
    }),
    prisma.sinCatalogo.count({ where: { activo: true } }),
    prisma.siatProductoServicio.count(),
    leerAjuste("siat_catalogos_sync"),
    leerAjuste("siat_cafc_1"),
    leerAjuste("siat_cafc_35"),
    leerAjuste("siat_producto_sin_defecto"),
  ]);
  const config = await prisma.siatConfig.findFirst({ orderBy: { id: "asc" }, select: { codigoAmbiente: true } });
  return NextResponse.json({
    success: true,
    ambiente: config?.codigoAmbiente === 1 ? 1 : 2,
    faltan: falta,
    conexion: {
      cuis: Boolean(fila?.cuis), cuis_hasta: hora(fila?.fechaVigenciaCuis ?? null),
      cufd: Boolean(fila?.cufd), cufd_hasta: hora(fila?.fechaVigenciaCufd ?? null),
      fuera_de_linea: fuera.fuera_de_linea, simulando: fuera.simulando,
    },
    resumen: { sin_factura: sinFactura.length, pendientes, rechazadas },
    ventas: sinFactura.map((v) => ({
      id: v.id, numero: v.numeroFactura ?? `#${v.id}`, fecha: hora(v.fecha), total: Number(v.montoTotal),
      nombre: v.nombreCliente ?? "", documento: v.nitCi ?? "", tipo: v.tipoDocumento ?? "CI",
    })),
    facturas: facturas.map((x) => ({
      id: x.idFactura, numero: x.factura.numeroFactura ?? `#${x.idFactura}`, fecha: hora(x.fechaEmision ?? x.factura.fecha), total: Number(x.factura.montoTotal),
      nombre: x.factura.nombreCliente ?? "", documento: x.factura.nitCi ?? "", tipo: x.factura.tipoDocumento ?? "CI",
      estado: x.estado, anulada: x.factura.estado.startsWith("ANULADA"), mensaje: x.mensajeError, impresion: Boolean(x.cuf),
    })),
    paquetes: paquetes.map((p) => ({
      id: p.id, cantidad: p.cantidadFacturas, fecha: hora(p.createdAt), estado: p.estadoPaquete, codigo: p.codigoRecepcion, mensaje: p.mensajeError,
    })),
    eventos: eventos.map((e) => ({
      id: e.id, nombre: e.descripcion ?? descripcionEvento(e.codigoEvento), desde: hora(e.fechaInicioEvento), hasta: hora(e.fechaFinEvento),
      estado: e.estadoEvento ?? "", codigo: e.codigoRecepcion, mensaje: e.mensajeError,
    })),
    notas: notas.map((n) => ({
      id: n.id, numero: n.nroNota, factura: n.facturaNo, nombre: n.nombreRazonSocial, total: Number(n.totalDevolucion ?? 0), fecha: hora(n.createdAt), estado: n.estadoSiat,
    })),
    catalogos: { total: catalogos, productos: productosSin, sincronizado: sincronizado ? hora(new Date(sincronizado)) : null },
    ajustes: { cafc1, cafc35, productoDefecto },
    qr: urlQr(),
  });
}

type Cuerpo = Record<string, unknown>;
const entero = (v: unknown) => (Number.isSafeInteger(v) && (v as number) > 0 ? (v as number) : 0);
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const SIN_PUNTO = "Falta la configuración de Impuestos.";

async function ejecutar(accion: string, b: Cuerpo, userId: number, branchIds: number[]): Promise<{ success: boolean; error?: string; mensaje?: string }> {
  const id = entero(b.id);
  // Solo ventas de las sucursales del usuario.
  const ventaVisible = async () => Boolean(await prisma.factura.findFirst({ where: { id, sucursalId: { in: branchIds } }, select: { id: true } }));
  const necesitaDatos = async () => {
    const falta = await faltantes();
    return falta.length ? { success: false, error: `No se envió nada. Falta en Configuraciones: ${falta.join(", ")}.` } : null;
  };

  switch (accion) {
    case "probar": {
      const falta = await necesitaDatos();
      if (falta) return falta;
      await cargarCredenciales(true);
      const r = await verificarComunicacion("codigos");
      return { success: r.ok, mensaje: "Impuestos responde y acepta el token.", error: r.ok ? undefined : r.mensajes || "Impuestos no confirmó la conexión." };
    }
    case "cuis":
    case "cufd": {
      const falta = await necesitaDatos();
      if (falta) return falta;
      const fila = await filaConfig();
      if (!fila) return { success: false, error: SIN_PUNTO };
      const r = accion === "cuis" ? await renovarCuis(fila, userId) : await renovarCufd(fila, userId);
      if (!r.success) return { success: false, error: "error" in r ? r.error : r.mensaje };
      if (accion === "cuis") await obtenerConfiguracionCompleta();
      return { success: true, mensaje: accion === "cuis" ? "CUIS obtenido." : "CUFD renovado." };
    }
    case "catalogos": {
      const r = await sincronizarTodo(userId);
      return { ...r, mensaje: "Catálogos actualizados." };
    }
    case "emitir": {
      if (!(await ventaVisible())) return { success: false, error: "Venta no encontrada." };
      const nombre = texto(b.nombre, 200), documento = texto(b.documento, 40), tipo = texto(b.tipo, 10);
      if (nombre || documento) {
        const sf = await prisma.siatFactura.findUnique({ where: { idFactura: id }, select: { estado: true } });
        if (!sf || RECHAZADAS.includes(sf.estado)) {
          await prisma.factura.update({ where: { id }, data: { nombreCliente: nombre || "Consumidor final", nitCi: documento || null, tipoDocumento: ["CI", "NIT", "CEX", "PAS", "OD"].includes(tipo) ? tipo : "CI" } });
        }
      }
      const r = await emitirFactura(id, { idUsuario: userId, excepcion: b.excepcion === true });
      return { success: r.success, error: r.error, mensaje: r.offline ? "Sin conexión: la factura quedó lista para enviar después." : "Factura aceptada por Impuestos." };
    }
    case "reenviar": {
      const r = await reenviarRechazadas(userId, branchIds);
      return { ...r, mensaje: `${r.enviados} factura(s) enviada(s).` };
    }
    case "pendientes": {
      const r = await procesarPendientes(userId);
      return { ...r, mensaje: r.enviados ? `${r.enviados} factura(s) enviada(s).` : "No había facturas pendientes." };
    }
    case "evento": {
      const codigo = entero(b.codigo);
      const inicio = new Date(`${texto(b.inicio, 16)}:00-04:00`), fin = new Date(`${texto(b.fin, 16)}:00-04:00`);
      if (codigo < 1 || codigo > 7 || Number.isNaN(inicio.getTime()) || Number.isNaN(fin.getTime()) || fin <= inicio || fin.getTime() > Date.now() + 60_000) {
        return { success: false, error: "Revisa el motivo y las horas: el corte debe haber terminado." };
      }
      return { ...(await iniciarEvento({ codigoEvento: codigo, inicio, fin, idUsuario: userId })), mensaje: "Corte registrado en Impuestos." };
    }
    case "registrar": {
      const ev = await prisma.siatEvento.findUnique({ where: { id } });
      if (!ev || ev.codigoRecepcion) return { success: false, error: "Ese corte ya está registrado o no existe." };
      return { ...(await registrarVentana(ev, userId)), mensaje: "Corte registrado en Impuestos." };
    }
    case "paquete": {
      const r = await generarPaquete({ idEvento: entero(b.idEvento), sector: b.sector === 35 ? 35 : 1, idUsuario: userId });
      return { ...r, mensaje: `Paquete armado con ${r.cantidad} factura(s).` };
    }
    case "enviar": {
      const r = await enviarPaquete(id, userId);
      return { ...r, mensaje: r.pendiente ? "Paquete recibido; Impuestos aún lo revisa. Vuelve a consultarlo en unos minutos." : "Paquete aceptado." };
    }
    case "inactivar":
      return { ...(await inactivarPaquete(id, userId)), mensaje: "Paquete inactivado." };
    case "nota": {
      const nota = await prisma.notaCreditoDebito.findFirst({ where: { id, sucursalId: { in: branchIds } }, select: { id: true } });
      if (!nota) return { success: false, error: "Nota no encontrada." };
      return { ...(await emitirNota(id, userId)), mensaje: "Nota aceptada por Impuestos." };
    }
    case "ajustes": {
      const cafc1 = texto(b.cafc1, 100), cafc35 = texto(b.cafc35, 100), producto = texto(b.productoDefecto, 10);
      if (producto && !/^\d+$/.test(producto)) return { success: false, error: "El código de producto es solo números." };
      await guardarAjuste("siat_cafc_1", cafc1);
      await guardarAjuste("siat_cafc_35", cafc35);
      await guardarAjuste("siat_producto_sin_defecto", producto);
      return { success: true, mensaje: "Ajustes guardados." };
    }
    case "simular": {
      await cargarCredenciales(true);
      const config = await prisma.siatConfig.findFirst({ orderBy: { id: "asc" }, select: { codigoAmbiente: true } });
      if (config?.codigoAmbiente === 1) return { success: false, error: "El corte simulado solo existe en Pruebas." };
      await modo.simular(b.activo === true);
      if (b.activo !== true) await modo.volverEnLinea();
      return { success: true, mensaje: b.activo === true ? "Corte simulado: las facturas quedarán pendientes." : "Corte simulado apagado." };
    }
    default:
      return { success: false, error: "Acción no reconocida." };
  }
}

export async function POST(request: Request) {
  const s = await sesion("EDITAR");
  if ("error" in s) return NextResponse.json({ success: false, error: s.error }, { status: s.status });
  const body = (await request.json().catch(() => null)) as Cuerpo | null;
  if (!body) return NextResponse.json({ success: false, error: "Solicitud inválida." }, { status: 400 });
  try {
    return NextResponse.json(await ejecutar(String(body.accion), body, s.userId, s.branchIds));
  } catch (error) {
    console.error("Acción SIAT fallida.", error instanceof Error ? error.message : error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "No se pudo completar." });
  }
}
