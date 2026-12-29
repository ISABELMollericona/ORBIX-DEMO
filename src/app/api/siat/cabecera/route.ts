import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { getCurrentUserId } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { filaSiat, claro } from "@/lib/siat/credenciales-bd";

// Cabecera: estado «Impuestos» y campanita «Notificaciones SIAT». Solo lee la base; nunca llama a Impuestos.
export async function GET() {
  const userId = await getCurrentUserId();
  const access = userId ? await getBranchAccess(userId) : null;
  if (!access) return NextResponse.json({ success: false }, { status: 401 });
  const enSucursal = { sucursalId: { in: access.branchIds } };

  const config = await filaSiat();
  // «Conectado» = CUIS y CUFD presentes y CUFD sin vencer.
  const connected = Boolean(claro(config?.cuis) && claro(config?.cufd) && (!config?.fechaVigenciaCufd || config.fechaVigenciaCufd > new Date()));

  const [pending, rejected, packages, failed] = await Promise.all([
    prisma.siatFactura.count({ where: { estado: "PENDIENTE", factura: { is: enSucursal } } }),
    prisma.siatFactura.count({ where: { estado: { in: ["RECHAZADA", "OBSERVADA", "ERROR"] }, factura: { is: { ...enSucursal, estado: "EMITIDA" } } } }),
    prisma.siatPaquete.count({ where: { estadoPaquete: { in: ["pendiente", "enviado"] } } }),
    prisma.siatPaquete.count({ where: { estadoPaquete: { in: ["rechazado", "observado"] } } }),
  ]);

  return NextResponse.json({
    success: true,
    connected,
    counts: { facturas_pendientes: pending, facturas_rechazadas: rejected, en_siat_pendiente: 0, paquetes_pendientes: packages, paquetes_error: failed },
    evento: null,
    requiereEvento: false,
  });
}
