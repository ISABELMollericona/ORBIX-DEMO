import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export async function GET(request: Request) {
  const access = await requirePermission("compras", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { searchParams } = new URL(request.url);
  const requestedDays = Number(searchParams.get("days"));
  const periodDays = [30, 90, 180].includes(requestedDays) ? requestedDays : 90;
  const branchFilter = Number(searchParams.get("branch"));

  const memberships = await prisma.sucursalUsuario.findMany({
    where: { usuarioId: access.userId, sucursal: { estado: 1 } },
    select: { sucursal: { select: { id: true, nombre: true } } },
    orderBy: { sucursal: { nombre: "asc" } },
  });
  const branches = memberships.map(({ sucursal }) => sucursal);
  if (!branches.length) {
    return NextResponse.json({
      periodDays,
      branches,
      summary: { count: 0, total: 0, paid: 0, balance: 0 },
      purchases: [],
    });
  }

  const since = new Date();
  since.setDate(since.getDate() - periodDays);
  const availableBranchIds = branches.map((branch) => branch.id);
  const selectedBranchIds =
    Number.isSafeInteger(branchFilter) && branchFilter > 0 && availableBranchIds.includes(branchFilter)
      ? [branchFilter]
      : availableBranchIds;
  const where = {
    sucursalId: { in: selectedBranchIds },
    createdAt: { gte: since },
  };
  const [summary, purchases] = await Promise.all([
    prisma.compra.aggregate({
      where,
      _count: { _all: true },
      _sum: { totalPagar: true, totalPagado: true, totalSaldo: true },
    }),
    prisma.compra.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        nroFactura: true,
        estado: true,
        createdAt: true,
        totalPagar: true,
        totalPagado: true,
        totalSaldo: true,
        proveedor: { select: { nombreFiscal: true } },
        sucursal: { select: { nombre: true } },
      },
    }),
  ]);

  return NextResponse.json({
    periodDays,
    branches,
    summary: {
      count: summary._count._all,
      total: Number(summary._sum.totalPagar ?? 0),
      paid: Number(summary._sum.totalPagado ?? 0),
      balance: Number(summary._sum.totalSaldo ?? 0),
    },
    purchases: purchases.map((purchase) => ({
      ...purchase,
      totalPagar: Number(purchase.totalPagar),
      totalPagado: Number(purchase.totalPagado),
      totalSaldo: Number(purchase.totalSaldo),
      proveedor: purchase.proveedor?.nombreFiscal ?? "Proveedor no disponible",
      sucursal: purchase.sucursal?.nombre ?? "Sucursal no disponible",
    })),
  });
}
