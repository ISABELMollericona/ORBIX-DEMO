import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { decryptSiatCredential, isSiatCredentialEncrypted } from "@/lib/siat-credentials";

// Datos del Panel SIAT (Contingencias — Envío por Paquete), como /api/siat/contingencias/* de CHAVIX.
const eventNames: Record<number, string> = {
  1: "Corte del Servicio de Internet",
  2: "Inaccesibilidad al Servicio Web del SIN",
  3: "Ingreso a Zonas sin Internet (despliegue PV)",
  4: "Venta en Lugares sin Internet",
  5: "Virus Informático o Falla de Software",
  6: "Cambio de Infraestructura o Falla de Hardware",
  7: "Corte de Suministro de Energía Eléctrica",
};
const pad = (n: number) => String(n).padStart(2, "0");
const stamp = (d: Date | null) => d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}` : null;
const plain = (value: string | null | undefined) => {
  if (!value) return "";
  try { return isSiatCredentialEncrypted(value) ? decryptSiatCredential(value) : value; } catch { return ""; }
};
function errorText(value: Prisma.JsonValue | null): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  for (const key of ["mensaje", "message", "error", "descripcion"]) {
    const item = value[key];
    if (typeof item === "string" && item.trim()) return item.trim().slice(0, 300);
  }
  return null;
}
const catalogKeys = ["actividad", "actividad_doc_sector", "leyendas", "mensajes_servicios", "evento", "motivo_anulacion", "pais", "tipo_documento", "sector_documento", "tipo_emision", "tipo_habitacion", "metodo_pago", "moneda", "tipo_punto_venta", "tipo_factura", "unidad_medida"];

export async function GET() {
  const access = await requirePermission("siat", "VER");
  if ("error" in access) return NextResponse.json({ success: false, error: access.error }, { status: access.status });
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ success: false, error: "Usuario inactivo." }, { status: 401 });
  const branchIds = branchAccess.branchIds;

  const config = await prisma.siatConfig.findFirst({ where: { activo: true }, orderBy: { id: "desc" } });
  const cufd = plain(config?.cufd);
  const cuis = plain(config?.cuis);
  const pendingWhere: Prisma.FacturaWhereInput = {
    sucursalId: { in: branchIds },
    estado: { in: ["PENDIENTE_SIAT", "OBSERVADA"] },
    siatFactura: { isNot: { estado: { in: ["ENVIADA", "ACEPTADA"] } } },
  };
  const [pending, inPackage, sent, packages, events, activeEvent, catalogGroups, siatProducts, homologated, products] = await Promise.all([
    prisma.factura.findMany({
      where: pendingWhere, orderBy: { id: "desc" }, take: 500,
      select: { id: true, numeroFactura: true, fecha: true, montoTotal: true, estado: true, siatFactura: { select: { cuf: true, estado: true, xmlGenerado: true } } },
    }),
    prisma.siatFactura.count({ where: { estado: "EN_PAQUETE" } }),
    prisma.siatFactura.count({ where: { estado: "ENVIADA" } }),
    prisma.siatPaquete.findMany({ where: { estadoPaquete: { not: "anulado" } }, orderBy: { id: "desc" }, take: 100 }),
    prisma.siatEvento.findMany({ orderBy: { id: "desc" }, take: 100 }),
    cufd ? prisma.siatEvento.findFirst({
      where: { estadoEvento: { in: ["confirmado", "finalizado"] }, codigoRecepcion: { not: "" }, cufdEvento: cufd },
      orderBy: { id: "desc" },
    }) : Promise.resolve(null),
    prisma.sinCatalogo.groupBy({ by: ["tipo"], _count: { _all: true } }),
    prisma.siatProductoServicio.count(),
    prisma.producto.count({
      where: { estado: "ACTIVO", OR: [{ codigoProductoSin: { not: null } }, { homologacion: { is: { activo: true } } }] },
    }),
    prisma.producto.count({ where: { estado: "ACTIVO" } }),
  ]);
  const counts = new Map(catalogGroups.map((row) => [row.tipo, row._count._all]));
  const catalogs = catalogKeys.map((key) => ({ catalogo: key, total: counts.get(key) ?? 0, ultima_sync: null as string | null })).filter((row) => row.total > 0);

  return NextResponse.json({
    success: true,
    resumen: {
      pendientes: pending.length,
      en_paquete: inPackage,
      enviadas: sent,
      cufd_activo: cufd ? `${cufd.slice(0, 24)}...` : null,
      evento_activo: activeEvent ? {
        id: activeEvent.id,
        nombre: eventNames[activeEvent.codigoEvento] ?? activeEvent.descripcion ?? `Evento ${activeEvent.codigoEvento}`,
        estado: activeEvent.estadoEvento,
        codigo_recepcion: activeEvent.codigoRecepcion,
      } : null,
    },
    pendientes: pending.map((item) => ({
      id: item.id,
      cuf: item.siatFactura?.cuf ?? null,
      numero: item.numeroFactura,
      fecha: stamp(item.fecha),
      total: Number(item.montoTotal),
      estado: item.estado,
      estado_siat: item.siatFactura?.estado ?? null,
      listo: Boolean(item.siatFactura?.xmlGenerado),
    })),
    paquetes: packages.map((item) => ({
      id: item.id,
      cantidad_facturas: item.cantidadFacturas,
      fecha_generacion: stamp(item.createdAt),
      fecha_envio: item.codigoRecepcion ? stamp(item.updatedAt) : null,
      estado_paquete: item.estadoPaquete,
      codigo_recepcion: item.codigoRecepcion,
      mensaje_error: errorText(item.respuestaSiat),
      esReintentable: ["error", "rechazada", "fallido"].includes(item.estadoEnvio.toLowerCase()),
    })),
    eventos: events.map((item) => ({
      id: item.id,
      nombre: eventNames[item.codigoEvento] ?? item.descripcion ?? `Evento ${item.codigoEvento}`,
      estado_evento: item.estadoEvento ?? "—",
      codigo_recepcion: item.codigoRecepcion,
      cufd_evento: item.cufdEvento ? `${item.cufdEvento.slice(0, 12)}…` : null,
      fecha_inicio: stamp(item.fechaInicioEvento),
    })),
    estado: {
      catalogos_parametricos: catalogs,
      productos_homologados: homologated,
      productos_total: products,
      productos_servicios: siatProducts,
      ultima_sync: null,
    },
    config: config ? {
      nit: config.nit ?? "—", ambiente: config.codigoAmbiente, modalidad: config.codigoModalidad,
      sucursal: config.codigoSucursal, pv: config.codigoPuntoVenta,
      codigo_sistema: plain(config.codigoSistema) || "—",
      cuis: cuis ? `${cuis.slice(0, 4)}…` : null,
      cufd: cufd ? `${cufd.slice(0, 20)}…` : null,
    } : null,
  });
}

// Las acciones que hablan con el SIN (generar/enviar paquete, registrar evento, renovar CUIS/CUFD)
// requieren la integración SOAP, que ORBIX todavía no tiene (igual que Emisión Masiva).
export async function POST() {
  const access = await requirePermission("siat", "EDITAR");
  if ("error" in access) return NextResponse.json({ success: false, error: access.error }, { status: access.status });
  return NextResponse.json({ success: false, error: "Esta acción requiere la integración SOAP con el SIN, que aún no está disponible en ORBIX." }, { status: 501 });
}

export async function DELETE(request: Request) {
  const access = await requirePermission("siat", "EDITAR");
  if ("error" in access) return NextResponse.json({ success: false, error: access.error }, { status: access.status });
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ success: false, error: "Paquete inválido." }, { status: 400 });
  const found = await prisma.siatPaquete.findUnique({ where: { id }, select: { codigoRecepcion: true } });
  if (!found) return NextResponse.json({ success: false, error: "Paquete no encontrado." }, { status: 404 });
  if (found.codigoRecepcion) return NextResponse.json({ success: false, error: "Solo se anulan paquetes no recibidos por SIAT." }, { status: 409 });
  await prisma.siatPaquete.update({ where: { id }, data: { estadoPaquete: "anulado" } });
  return NextResponse.json({ success: true });
}
