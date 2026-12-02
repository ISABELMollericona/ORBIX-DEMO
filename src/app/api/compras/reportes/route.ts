import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export async function GET(request: Request) {
  const access = await requirePermission("compras", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { searchParams } = new URL(request.url);
  const requestedDays = Number(searchParams.get("days"));
  const periodDays = [30, 90, 180].includes(requestedDays) ? requestedDays : 90;
  const branchFilter = Number(searchParams.get("branch"));

  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  if (!branches.length) {
    return NextResponse.json({
      periodDays,
      branches,
      summary: { count: 0, total: 0, paid: 0, balance: 0 },
      purchases: [],
      payablesSummary: { count: 0, debt: 0, paid: 0, balance: 0 },
      payables: [],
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
  const [summary, purchases, payableSummary, payablePurchases] = await Promise.all([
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
    prisma.compra.aggregate({
      where: {
        sucursalId: { in: selectedBranchIds },
        totalSaldo: { gt: 0 },
        estado: { not: "ANULADA" },
      },
      _count: { _all: true },
      _sum: { totalPagar: true, totalPagado: true, totalSaldo: true },
    }),
    prisma.compra.findMany({
      where: {
        sucursalId: { in: selectedBranchIds },
        totalSaldo: { gt: 0 },
        estado: { not: "ANULADA" },
      },
      orderBy: { createdAt: "asc" },
      take: 300,
      select: {
        id: true,
        nroFactura: true,
        estado: true,
        createdAt: true,
        fechaVencimiento: true,
        totalPagar: true,
        totalPagado: true,
        totalSaldo: true,
        proveedor: { select: { nombreFiscal: true } },
        sucursal: { select: { nombre: true } },
      },
    }),
  ]);
  const payableAccounts = payablePurchases.length
    ? await prisma.cuentasPorPagar.findMany({
        where: {
          idCompra: { in: payablePurchases.map((purchase) => purchase.id) },
          estado: { in: ["PENDIENTE", "PARCIAL"] },
          saldo: { gt: 0 },
        },
        orderBy: { createdAt: "desc" },
        select: {
          idCompra: true,
          monto: true,
          montoPagado: true,
          saldo: true,
          fechaVencimiento: true,
          estado: true,
        },
      })
    : [];
  const payableAccountByPurchase = new Map<number, (typeof payableAccounts)[number]>();
  for (const account of payableAccounts) {
    if (account.idCompra !== null && !payableAccountByPurchase.has(account.idCompra)) {
      payableAccountByPurchase.set(account.idCompra, account);
    }
  }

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
    payablesSummary: {
      count: payableSummary._count._all,
      debt: Number(payableSummary._sum.totalPagar ?? 0),
      paid: Number(payableSummary._sum.totalPagado ?? 0),
      balance: Number(payableSummary._sum.totalSaldo ?? 0),
    },
    payables: payablePurchases.map((purchase) => ({
      id: purchase.id,
      purchase: purchase.nroFactura ?? `#${purchase.id}`,
      supplier: purchase.proveedor?.nombreFiscal ?? "Proveedor no disponible",
      sucursal: purchase.sucursal?.nombre ?? "Sucursal no disponible",
      date: purchase.createdAt,
      dueDate: payableAccountByPurchase.get(purchase.id)?.fechaVencimiento ?? purchase.fechaVencimiento,
      debt: Number(payableAccountByPurchase.get(purchase.id)?.monto ?? purchase.totalPagar),
      paid: Number(payableAccountByPurchase.get(purchase.id)?.montoPagado ?? purchase.totalPagado),
      balance: Number(payableAccountByPurchase.get(purchase.id)?.saldo ?? purchase.totalSaldo),
      status: payableAccountByPurchase.get(purchase.id)?.estado ?? purchase.estado,
    })),
  });
}
