import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

function parseDate(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

export async function GET(request: Request) {
  const access = await requirePermission("finanzas", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const search = new URL(request.url).searchParams;
  const from = parseDate(search.get("desde"));
  const to = parseDate(search.get("hasta"));
  const requestedBranchId = search.get("sucursalId");
  if (!from || !to || to < from || to.getTime() - from.getTime() > 366 * 24 * 60 * 60 * 1000) {
    return NextResponse.json({ error: "Indica un rango de fechas válido de hasta 367 días." }, { status: 400 });
  }
  if (requestedBranchId && (!/^\d+$/.test(requestedBranchId) || Number(requestedBranchId) <= 0)) {
    return NextResponse.json({ error: "La sucursal solicitada no es válida." }, { status: 400 });
  }

  const memberships = await prisma.sucursalUsuario.findMany({
    where: { usuarioId: access.userId, sucursal: { estado: 1 } },
    orderBy: { sucursal: { nombre: "asc" } },
    select: { sucursal: { select: { id: true, nombre: true } } },
  });
  const branches = memberships.map(({ sucursal }) => sucursal);
  const branchIds = requestedBranchId
    ? branches.filter((branch) => branch.id === Number(requestedBranchId)).map((branch) => branch.id)
    : branches.map((branch) => branch.id);
  if (requestedBranchId && branchIds.length === 0) {
    return NextResponse.json({ error: "No tienes acceso a la sucursal solicitada." }, { status: 403 });
  }
  if (!branchIds.length) {
    return NextResponse.json({ branches, sessions: [], summary: { opening: 0, sales: 0, income: 0, expenses: 0, expected: 0, counted: 0, difference: 0 } });
  }

  const until = new Date(to);
  until.setUTCDate(until.getUTCDate() + 1);
  const sessions = await prisma.cajaSesion.findMany({
    where: {
      sucursalId: { in: branchIds },
      fechaApertura: { gte: from, lt: until },
      estado: "CERRADA",
    },
    orderBy: [{ fechaApertura: "desc" }, { id: "desc" }],
    take: 1_000,
    select: {
      id: true,
      idUsuario: true,
      sucursalId: true,
      montoApertura: true,
      totalVentas: true,
      totalIngresos: true,
      totalEgresos: true,
      montoCierre: true,
      diferencia: true,
      estado: true,
      fechaApertura: true,
      fechaCierre: true,
      usuario: { select: { nombre: true } },
    },
  });
  const cashSalesBySession = sessions.length
    ? await prisma.factura.groupBy({
        by: ["idCajaSesion"],
        where: {
          idCajaSesion: { in: sessions.map((session) => session.id) },
          metodoPago: "EFECTIVO",
          estado: { not: "ANULADA" },
        },
        _sum: { montoTotal: true },
      })
    : [];
  const cashSales = new Map(
    cashSalesBySession.map((item) => [item.idCajaSesion, Number(item._sum.montoTotal ?? 0)]),
  );

  const summary = sessions.reduce((result, session) => {
    const opening = Number(session.montoApertura);
    const sales = Number(session.totalVentas);
    const cashSale = cashSales.get(session.id) ?? 0;
    const income = Number(session.totalIngresos);
    const expenses = Number(session.totalEgresos);
    result.opening += opening;
    result.sales += sales;
    result.income += income;
    result.expenses += expenses;
    result.expected += opening + cashSale + income - expenses;
    result.counted += Number(session.montoCierre ?? 0);
    return result;
  }, { opening: 0, sales: 0, income: 0, expenses: 0, expected: 0, counted: 0, difference: 0 });
  summary.difference = sessions.reduce((total, session) => total + Number(session.diferencia ?? 0), 0);

  return NextResponse.json({
    branches,
    sessions: sessions.map((session) => ({
      ...session,
      sucursal: branches.find((branch) => branch.id === session.sucursalId)?.nombre ?? "Sucursal",
      montoApertura: Number(session.montoApertura),
      totalVentas: Number(session.totalVentas),
      ventasEfectivo: cashSales.get(session.id) ?? 0,
      totalIngresos: Number(session.totalIngresos),
      totalEgresos: Number(session.totalEgresos),
      montoCierre: session.montoCierre === null ? null : Number(session.montoCierre),
      diferencia: session.diferencia === null ? null : Number(session.diferencia),
      esperado: Number(session.montoApertura) + (cashSales.get(session.id) ?? 0) + Number(session.totalIngresos) - Number(session.totalEgresos),
    })),
    summary,
  });
}
