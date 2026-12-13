import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { getCurrentUserId } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { decryptSiatCredential, isSiatCredentialEncrypted } from "@/lib/siat-credentials";

// Cabecera: estado «Impuestos» y campanita «Notificaciones SIAT» de CHAVIX.
// Solo lee la base de datos; nunca llama a Impuestos.
const offline = ["PENDIENTE_SIAT", "SOAP_ERROR", "ERROR_CONEXION", "OBSERVADA"];
const rejected = ["RECHAZADA", "ERROR", "ERROR_CONEXION", "VALIDACION_FALLIDA", "OBSERVADA"];

function plain(value: string | null | undefined) {
  if (!value) return "";
  try { return isSiatCredentialEncrypted(value) ? decryptSiatCredential(value) : value; } catch { return ""; }
}

export async function GET() {
  const userId = await getCurrentUserId();
  const access = userId ? await getBranchAccess(userId) : null;
  if (!access) return NextResponse.json({ success: false }, { status: 401 });
  const sale = { sucursalId: { in: access.branchIds }, estado: { in: offline } };

  const config = await prisma.siatConfig.findFirst({ where: { activo: true }, orderBy: { id: "desc" } });
  const cufd = plain(config?.cufd);
  // Igual que CHAVIX: «conectado» significa CUIS y CUFD presentes y CUFD sin vencer.
  const connected = Boolean(plain(config?.cuis) && cufd &&
    (!config?.fechaVigenciaCufd || config.fechaVigenciaCufd > new Date()));

  const [pending, rejectedSales, ready, packages, failedPackages, event] = await Promise.all([
    prisma.factura.count({ where: { ...sale, siatFactura: { is: null } } }),
    prisma.factura.count({ where: { ...sale, siatFactura: { is: { estado: { in: rejected } } } } }),
    prisma.siatFactura.count({ where: { estado: "PENDIENTE", factura: { is: { sucursalId: { in: access.branchIds } } } } }),
    prisma.siatPaquete.count({ where: { estadoPaquete: "pendiente" } }),
    prisma.siatPaquete.count({ where: { estadoPaquete: { in: ["error", "rechazado"] }, intentosEnvio: { lt: 3 } } }),
    cufd ? prisma.siatEvento.findFirst({
      where: { estadoEvento: { in: ["confirmado", "finalizado"] }, codigoRecepcion: { not: "" }, cufdEvento: cufd },
      orderBy: { id: "desc" },
      select: { descripcion: true, codigoEvento: true, estadoEvento: true },
    }) : Promise.resolve(null),
  ]);

  return NextResponse.json({
    success: true,
    connected,
    counts: {
      facturas_pendientes: pending,
      facturas_rechazadas: rejectedSales,
      en_siat_pendiente: ready,
      paquetes_pendientes: packages,
      paquetes_error: failedPackages,
    },
    evento: event ? { nombre: event.descripcion ?? `Evento ${event.codigoEvento}`, estado: event.estadoEvento } : null,
    requiereEvento: pending + ready + rejectedSales > 0 && !event,
  });
}
