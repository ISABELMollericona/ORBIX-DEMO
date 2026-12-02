import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const access = await requirePermission("caja", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;

  const [user, session, branchAccess] = await Promise.all([
    prisma.usuario.findFirst({
      where: { id: userId, estado: "ACTIVO" },
      select: { id: true },
    }),
    prisma.cajaSesion.findFirst({
      where: { idUsuario: userId, estado: "ABIERTA" },
      orderBy: { fechaApertura: "desc" },
      select: {
        id: true,
        montoApertura: true,
        fechaApertura: true,
        sucursalId: true,
        sucursal: { select: { id: true, nombre: true } },
      },
    }),
    getBranchAccess(userId),
  ]);
  if (!user || !branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));

  const [saleRows, cashMovements, history] = await Promise.all([
    session
      ? prisma.factura.findMany({
          where: { idCajaSesion: session.id },
          orderBy: [{ fecha: "desc" }, { id: "desc" }],
          take: 200,
          select: {
            id: true,
            numeroFactura: true,
            fecha: true,
            montoTotal: true,
            estado: true,
            metodoPago: true,
            nombreCliente: true,
            nitCi: true,
          },
        })
      : Promise.resolve([]),
    session
      ? prisma.cobroIngreso.groupBy({
          by: ["tipo"],
          where: {
            idUsuario: userId,
            sucursalId: session.sucursalId,
            metodoPago: "EFECTIVO",
            createdAt: { gte: session.fechaApertura },
          },
          _sum: { monto: true },
        })
      : Promise.resolve([]),
    prisma.cajaSesion.findMany({
      where: { idUsuario: userId, estado: "CERRADA" },
      orderBy: [{ fechaCierre: "desc" }, { id: "desc" }],
      take: 100,
      select: {
        id: true,
        fechaApertura: true,
        fechaCierre: true,
        montoApertura: true,
        montoCierre: true,
        diferencia: true,
        totalIngresos: true,
        totalEgresos: true,
        sucursal: { select: { nombre: true } },
      },
    }),
  ]);
  const validSales = saleRows.filter(
    (invoice) => !invoice.estado.startsWith("ANULADA"),
  );
  const totalSalesCents = validSales.reduce(
    (sum, invoice) => sum + Math.round(Number(invoice.montoTotal) * 100),
    0,
  );
  const cashSalesCents = validSales
    .filter((invoice) => invoice.metodoPago === "EFECTIVO")
    .reduce((sum, invoice) => sum + Math.round(Number(invoice.montoTotal) * 100), 0);
  const transferSalesCents = validSales
    .filter((invoice) => invoice.metodoPago === "TRANSFERENCIA")
    .reduce((sum, invoice) => sum + Math.round(Number(invoice.montoTotal) * 100), 0);
  const cashIncomeCents = Math.round(
    Number(cashMovements.find((movement) => movement.tipo === "INGRESO")?._sum.monto ?? 0) * 100,
  );
  const cashExpensesCents = Math.round(
    Number(cashMovements.find((movement) => movement.tipo === "EGRESO")?._sum.monto ?? 0) * 100,
  );
  const expectedCashCents = session
    ? Math.round(Number(session.montoApertura) * 100) + cashSalesCents + cashIncomeCents - cashExpensesCents
    : 0;
  const cancelledSales = saleRows.filter((invoice) => invoice.estado.startsWith("ANULADA"));

  return NextResponse.json({
    session: session
      ? {
          ...session,
          montoApertura: Number(session.montoApertura),
        }
      : null,
    branches,
    sales: saleRows.map((invoice) => ({
      ...invoice,
      montoTotal: Number(invoice.montoTotal),
    })),
    summary: {
      saleCount: validSales.length,
      totalSales: totalSalesCents / 100,
      cashSales: cashSalesCents / 100,
      transferSales: transferSalesCents / 100,
      expectedCash: expectedCashCents / 100,
      cancelledCount: cancelledSales.length,
      cancelledTotal: cancelledSales.reduce(
        (sum, invoice) => sum + Math.round(Number(invoice.montoTotal) * 100),
        0,
      ) / 100,
      cashIncome: cashIncomeCents / 100,
      cashExpenses: cashExpensesCents / 100,
    },
    history: history.map((closedSession) => ({
      ...closedSession,
      montoApertura: Number(closedSession.montoApertura),
      montoCierre: closedSession.montoCierre === null ? null : Number(closedSession.montoCierre),
      diferencia: closedSession.diferencia === null ? null : Number(closedSession.diferencia),
      totalIngresos: Number(closedSession.totalIngresos),
      totalEgresos: Number(closedSession.totalEgresos),
    })),
  });
}

export async function POST(request: Request) {
  const access = await requirePermission("caja", "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;
  const branchAccess = await getBranchAccess(userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  if (!body || typeof body !== "object" || !("branchId" in body) || !("openingAmount" in body)) {
    return NextResponse.json({ error: "Selecciona la sucursal y el fondo de caja." }, { status: 400 });
  }

  const { branchId, openingAmount } = body;
  const amount = openingAmount;
  if (
    typeof branchId !== "number" ||
    !Number.isSafeInteger(branchId) ||
    branchId <= 0 ||
    typeof amount !== "number" ||
    !Number.isFinite(amount) ||
    amount < 0 ||
    amount > 1_000_000 ||
    Math.round(amount * 100) / 100 !== amount
  ) {
    return NextResponse.json({ error: "Sucursal o monto de apertura inválidos." }, { status: 400 });
  }

  const session = await prisma.$transaction(
    async (transaction) => {
      const [user, branch, openSession] = await Promise.all([
        transaction.usuario.findFirst({
          where: { id: userId, estado: "ACTIVO" },
          select: { id: true },
        }),
        transaction.sucursal.findFirst({
          where: { id: branchId, estado: 1 },
          select: { id: true, nombre: true, estado: true },
        }),
        transaction.cajaSesion.findFirst({
          where: { idUsuario: userId, estado: "ABIERTA" },
          select: { id: true },
        }),
      ]);

      if (!user) return { error: "Usuario inactivo.", status: 401 } as const;
      if (!branchAccess.branchIds.includes(branchId) || !branch || branch.estado !== 1) {
        return { error: "No tienes acceso a esta sucursal.", status: 403 } as const;
      }
      if (openSession) {
        return { error: "Ya tienes una caja abierta.", status: 409 } as const;
      }

      const opening = new Prisma.Decimal(amount.toFixed(2));
      const created = await transaction.cajaSesion.create({
        data: {
          idUsuario: userId,
          sucursalId: branchId,
          montoApertura: opening,
          efectivoApertura: opening,
        },
        select: {
          id: true,
          montoApertura: true,
          fechaApertura: true,
          sucursal: { select: { id: true, nombre: true } },
        },
      });

      return {
        session: { ...created, montoApertura: Number(created.montoApertura) },
      } as const;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );

  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }
  return NextResponse.json(session, { status: 201 });
}

export async function PATCH(request: Request) {
  const access = await requirePermission("caja", "CERRAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("closingAmount" in body)) {
    return NextResponse.json({ error: "Ingresa el efectivo contado al cierre." }, { status: 400 });
  }
  const amount = body.closingAmount;
  if (
    typeof amount !== "number" ||
    !Number.isFinite(amount) ||
    amount < 0 ||
    amount > 1_000_000 ||
    Math.round(amount * 100) / 100 !== amount
  ) {
    return NextResponse.json({ error: "El monto contado no es válido." }, { status: 400 });
  }

  const result = await prisma.$transaction(
    async (transaction) => {
      const [user, cashier] = await Promise.all([
        transaction.usuario.findFirst({
          where: { id: userId, estado: "ACTIVO" },
          select: { id: true },
        }),
        transaction.cajaSesion.findFirst({
          where: { idUsuario: userId, estado: "ABIERTA" },
          orderBy: { fechaApertura: "desc" },
          select: { id: true, sucursalId: true, montoApertura: true, fechaApertura: true },
        }),
      ]);
      if (!user) return { error: "Usuario inactivo.", status: 401 } as const;
      if (!cashier) return { error: "No hay una caja abierta para cerrar.", status: 409 } as const;

      const [cashSales, cashMovements] = await Promise.all([
        transaction.factura.aggregate({
          where: {
            idCajaSesion: cashier.id,
            metodoPago: "EFECTIVO",
            estado: { not: "ANULADA" },
          },
          _sum: { montoTotal: true },
        }),
        transaction.cobroIngreso.groupBy({
          by: ["tipo"],
          where: {
            idUsuario: userId,
            sucursalId: cashier.sucursalId,
            metodoPago: "EFECTIVO",
            createdAt: { gte: cashier.fechaApertura },
          },
          _sum: { monto: true },
        }),
      ]);

      const income = cashMovements.find((movement) => movement.tipo === "INGRESO");
      const expenses = cashMovements.find((movement) => movement.tipo === "EGRESO");
      const openingCents = Math.round(Number(cashier.montoApertura) * 100);
      const salesCents = Math.round(Number(cashSales._sum.montoTotal ?? 0) * 100);
      const incomeCents = Math.round(Number(income?._sum.monto ?? 0) * 100);
      const expensesCents = Math.round(Number(expenses?._sum.monto ?? 0) * 100);
      const expectedCents = openingCents + salesCents + incomeCents - expensesCents;
      const countedCents = Math.round(amount * 100);
      const difference = new Prisma.Decimal(((countedCents - expectedCents) / 100).toFixed(2));

      const closed = await transaction.cajaSesion.updateMany({
        where: { id: cashier.id, estado: "ABIERTA" },
        data: {
          estado: "CERRADA",
          fechaCierre: new Date(),
          montoCierre: new Prisma.Decimal(amount.toFixed(2)),
          efectivoCierre: new Prisma.Decimal(amount.toFixed(2)),
          diferencia: difference,
          totalIngresos: new Prisma.Decimal((incomeCents / 100).toFixed(2)),
          totalEgresos: new Prisma.Decimal((expensesCents / 100).toFixed(2)),
          observacionCierre:
            countedCents === expectedCents
              ? "Arqueo de caja cuadrado."
              : `Diferencia de arqueo: ${difference.toFixed(2)} BOB.`,
        },
      });
      if (closed.count !== 1) {
        return { error: "La caja ya fue cerrada.", status: 409 } as const;
      }

      return {
        expected: expectedCents / 100,
        counted: countedCents / 100,
        difference: Number(difference),
      } as const;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ closing: result });
}
