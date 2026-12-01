import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const access = await requirePermission("caja", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;

  const [user, session, memberships] = await Promise.all([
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
        sucursal: { select: { id: true, nombre: true } },
      },
    }),
    prisma.sucursalUsuario.findMany({
      where: { usuarioId: userId, sucursal: { estado: 1 } },
      orderBy: { sucursal: { nombre: "asc" } },
      select: { sucursal: { select: { id: true, nombre: true } } },
    }),
  ]);
  if (!user) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  return NextResponse.json({
    session: session
      ? {
          ...session,
          montoApertura: Number(session.montoApertura),
        }
      : null,
    branches: memberships.map(({ sucursal }) => sucursal),
  });
}

export async function POST(request: Request) {
  const access = await requirePermission("caja", "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;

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
      const [user, membership, openSession] = await Promise.all([
        transaction.usuario.findFirst({
          where: { id: userId, estado: "ACTIVO" },
          select: { id: true },
        }),
        transaction.sucursalUsuario.findUnique({
          where: { sucursalId_usuarioId: { sucursalId: branchId, usuarioId: userId } },
          select: { sucursal: { select: { id: true, nombre: true, estado: true } } },
        }),
        transaction.cajaSesion.findFirst({
          where: { idUsuario: userId, estado: "ABIERTA" },
          select: { id: true },
        }),
      ]);

      if (!user) return { error: "Usuario inactivo.", status: 401 } as const;
      if (!membership || membership.sucursal.estado !== 1) {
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
