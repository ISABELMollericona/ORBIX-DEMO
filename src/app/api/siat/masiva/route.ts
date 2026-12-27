import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { maskCredential } from "@/lib/siat-inspector";

export async function GET() {
  const access = await requirePermission("siat", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  const branchIds = branchAccess.branchIds;
  if (!branchIds.length) {
    return NextResponse.json({
      branches,
      summary: { pending: 0, sent: 0, packages: 0, failedPackages: 0 },
      pendingInvoices: [],
      packages: [],
    });
  }

  // Las listas van recortadas; las tarjetas cuentan todo.
  const pendingWhere = {
    sucursalId: { in: branchIds },
    estado: { in: ["PENDIENTE_SIAT", "OBSERVADA"] },
    siatFactura: { isNot: { estado: { in: ["ENVIADA", "ACEPTADA"] } } },
  };
  const packageWhere = { idEvento: null, estadoPaquete: { not: "anulado" } };
  const problemStates = ["ERROR", "RECHAZADA", "FALLIDO"].flatMap((value) => [
    { estadoEnvio: { equals: value, mode: "insensitive" as const } },
    { estadoPaquete: { equals: value, mode: "insensitive" as const } },
  ]);

  const [pendingInvoices, sentCount, packages, config, pendingCount, packageCount, failedPackages] = await Promise.all([
    prisma.factura.findMany({
      where: pendingWhere,
      orderBy: { id: "asc" },
      take: 500,
      select: {
        id: true,
        numeroFactura: true,
        fecha: true,
        estado: true,
        montoTotal: true,
        nombreCliente: true,
        nitCi: true,
        sucursalId: true,
        sucursal: { select: { nombre: true } },
        siatFactura: { select: { estado: true, respuestaSiat: true, sector: true } },
      },
    }),
    prisma.factura.count({
      where: {
        sucursalId: { in: branchIds },
        estado: "EMITIDA",
        siatFactura: { is: { estado: { in: ["ENVIADA", "ACEPTADA"] } } },
      },
    }),
    prisma.siatPaquete.findMany({
      where: packageWhere,
      orderBy: { id: "desc" },
      take: 50,
      select: {
        id: true,
        codigoEmision: true,
        cantidadFacturas: true,
        cantidadProcesadas: true,
        cantidadExitosas: true,
        cantidadRechazadas: true,
        codigoRecepcion: true,
        estadoPaquete: true,
        estadoEnvio: true,
        intentosEnvio: true,
        proximoReintento: true,
        sector: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
    prisma.siatConfig.findFirst({ where: { activo: true }, orderBy: { id: "desc" }, select: { cufd: true, codigoPuntoVenta: true } }),
    prisma.factura.count({ where: pendingWhere }),
    prisma.siatPaquete.count({ where: packageWhere }),
    prisma.siatPaquete.count({ where: { ...packageWhere, OR: problemStates } }),
  ]);

  return NextResponse.json({
    branches,
    cufdActivo: maskCredential(config?.cufd),
    puntoVenta: config?.codigoPuntoVenta ?? "0",
    summary: { pending: pendingCount, sent: sentCount, packages: packageCount, failedPackages },
    pendingInvoices: pendingInvoices.map((invoice) => ({
      id: invoice.id,
      number: invoice.numeroFactura,
      date: invoice.fecha,
      state: invoice.estado,
      siatState: invoice.siatFactura?.estado ?? null,
      sector: invoice.siatFactura?.sector ?? 1,
      amount: Number(invoice.montoTotal),
      customer: invoice.nombreCliente,
      nitCi: invoice.nitCi,
      branch: invoice.sucursal?.nombre ?? "Sucursal",
    })),
    packages,
  });
}
