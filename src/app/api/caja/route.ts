import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";

const cents = (value: unknown) => Math.round(Number(value ?? 0) * 100);
const isCancelled = (invoice: { estado: string }) => invoice.estado.startsWith("ANULADA");

type SaleAmounts = { montoTotal: unknown; metodoPago: string; montoTransferencia: unknown };

// Parte de una venta cobrada por banco/QR; el resto es efectivo (las ventas a crédito no ingresan dinero).
function splitSale(invoice: SaleAmounts) {
  const total = cents(invoice.montoTotal);
  if (invoice.metodoPago === "CREDITO") return { total, cash: 0, bank: 0 };
  const bank =
    invoice.metodoPago === "EFECTIVO"
      ? 0
      : invoice.metodoPago === "MIXTO"
        ? Math.min(total, cents(invoice.montoTransferencia))
        : total;
  return { total, cash: total - bank, bank };
}

function totalsOf(invoices: (SaleAmounts & { estado: string })[]) {
  return invoices
    .filter((invoice) => !isCancelled(invoice))
    .map(splitSale)
    .reduce<{ count: number; total: number; cash: number; bank: number }>(
      (sum, sale) => ({
        count: sum.count + 1,
        total: sum.total + sale.total,
        cash: sum.cash + sale.cash,
        bank: sum.bank + sale.bank,
      }),
      { count: 0, total: 0, cash: 0, bank: 0 },
    );
}

function openingOf(session: { montoApertura: unknown; bancoQrApertura: unknown }) {
  const total = cents(session.montoApertura);
  const bank = cents(session.bancoQrApertura);
  return { total, cash: total - bank, bank };
}

const saleSelect = {
  id: true,
  numeroFactura: true,
  fecha: true,
  montoTotal: true,
  montoTransferencia: true,
  estado: true,
  metodoPago: true,
  nombreCliente: true,
  nitCi: true,
} as const;

const isAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1_000_000 && Math.round(value * 100) / 100 === value;

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const access = await requirePermission("caja", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;
  const params = new URL(request.url).searchParams;

  if (params.has("detalle")) {
    const detailId = Number(params.get("detalle"));
    const branches = await getBranchAccess(userId);
    if (!branches) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
    const detail = Number.isSafeInteger(detailId) && detailId > 0
      ? await prisma.cajaSesion.findFirst({
          where: { id: detailId, OR: [{ idUsuario: userId }, { sucursalId: { in: branches.branchIds } }] },
          include: {
            usuario: { select: { nombre: true, apellidos: true } },
            facturas: { orderBy: [{ fecha: "desc" }, { id: "desc" }], select: saleSelect },
          },
        })
      : null;
    if (!detail) return NextResponse.json({ error: "Sesión de caja no encontrada." }, { status: 404 });
    const totals = totalsOf(detail.facturas);
    return NextResponse.json({
      detail: {
        id: detail.id,
        usuario: `${detail.usuario.nombre} ${detail.usuario.apellidos ?? ""}`.trim(),
        estado: detail.estado,
        fechaApertura: detail.fechaApertura,
        fechaCierre: detail.fechaCierre,
        montoApertura: Number(detail.montoApertura),
        efectivoApertura: openingOf(detail).cash / 100,
        bancoQrApertura: openingOf(detail).bank / 100,
        totalVentas: totals.total / 100,
        ventasEfectivo: totals.cash / 100,
        ventasQr: totals.bank / 100,
        montoCierre: Number(detail.montoCierre ?? 0),
        efectivoCierre: Number(detail.efectivoCierre ?? 0),
        bancoQrCierre: Number(detail.bancoQrCierre ?? 0),
        diferencia: Number(detail.diferencia ?? 0),
        ventas: detail.facturas.map((invoice) => ({
          id: invoice.id,
          numeroFactura: invoice.numeroFactura,
          fecha: invoice.fecha,
          montoTotal: Number(invoice.montoTotal),
          estado: invoice.estado,
        })),
      },
    });
  }

  const estado = params.get("estado");
  const desde = params.get("desde") ?? "";
  const hasta = params.get("hasta") ?? "";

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
        bancoQrApertura: true,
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
          select: saleSelect,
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
      where: {
        OR: [{ idUsuario: userId }, { sucursalId: { in: branchAccess.branchIds } }],
        ...(estado === "ABIERTA" || estado === "CERRADA" ? { estado } : {}),
        fechaApertura: {
          ...(dayPattern.test(desde) ? { gte: new Date(`${desde}T00:00:00-04:00`) } : {}),
          ...(dayPattern.test(hasta) ? { lte: new Date(`${hasta}T23:59:59.999-04:00`) } : {}),
        },
      },
      orderBy: [{ fechaApertura: "desc" }, { id: "desc" }],
      take: 200,
      select: {
        id: true,
        estado: true,
        fechaApertura: true,
        fechaCierre: true,
        montoApertura: true,
        efectivoCierre: true,
        bancoQrCierre: true,
        usuario: { select: { nombre: true, apellidos: true } },
        sucursal: { select: { nombre: true } },
        facturas: { select: { montoTotal: true, estado: true, metodoPago: true, montoTransferencia: true } },
      },
    }),
  ]);
  const totals = totalsOf(saleRows);
  const cashIncomeCents = cents(cashMovements.find((movement) => movement.tipo === "INGRESO")?._sum.monto);
  const cashExpensesCents = cents(cashMovements.find((movement) => movement.tipo === "EGRESO")?._sum.monto);
  const opening = session ? openingOf(session) : { total: 0, cash: 0, bank: 0 };
  const expectedCashCents = session ? opening.cash + totals.cash + cashIncomeCents - cashExpensesCents : 0;
  const expectedBankCents = session ? opening.bank + totals.bank : 0;
  const cancelledSales = saleRows.filter(isCancelled);

  return NextResponse.json({
    session: session
      ? {
          id: session.id,
          fechaApertura: session.fechaApertura,
          sucursalId: session.sucursalId,
          sucursal: session.sucursal,
          montoApertura: opening.total / 100,
          efectivoApertura: opening.cash / 100,
          bancoQrApertura: opening.bank / 100,
        }
      : null,
    branches,
    sales: saleRows.map((invoice) => ({
      ...invoice,
      montoTotal: Number(invoice.montoTotal),
    })),
    summary: {
      saleCount: totals.count,
      totalSales: totals.total / 100,
      cashSales: totals.cash / 100,
      transferSales: totals.bank / 100,
      expectedCash: expectedCashCents / 100,
      expectedBank: expectedBankCents / 100,
      expectedTotal: (expectedCashCents + expectedBankCents) / 100,
      cancelledCount: cancelledSales.length,
      cancelledTotal: cancelledSales.reduce((sum, invoice) => sum + cents(invoice.montoTotal), 0) / 100,
      cashIncome: cashIncomeCents / 100,
      cashExpenses: cashExpensesCents / 100,
    },
    history: history.map((item) => ({
      id: item.id,
      usuario: `${item.usuario.nombre} ${item.usuario.apellidos ?? ""}`.trim(),
      sucursal: item.sucursal?.nombre ?? null,
      estado: item.estado,
      fechaApertura: item.fechaApertura,
      fechaCierre: item.fechaCierre,
      montoApertura: Number(item.montoApertura),
      totalVentas: totalsOf(item.facturas).total / 100,
      efectivoCierre: Number(item.efectivoCierre ?? 0),
      bancoQrCierre: Number(item.bancoQrCierre ?? 0),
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

  if (!body || typeof body !== "object" || !("branchId" in body) || !("openingCash" in body) || !("openingBank" in body)) {
    return NextResponse.json({ error: "Selecciona la sucursal y el fondo de caja." }, { status: 400 });
  }

  const { branchId, openingCash, openingBank } = body;
  if (typeof branchId !== "number" || !Number.isSafeInteger(branchId) || branchId <= 0 || !isAmount(openingCash) || !isAmount(openingBank)) {
    return NextResponse.json({ error: "Sucursal o monto de apertura inválidos." }, { status: 400 });
  }
  const amount = (cents(openingCash) + cents(openingBank)) / 100;
  if (amount <= 0) {
    return NextResponse.json({ error: "Debe ingresar al menos un monto." }, { status: 400 });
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
          efectivoApertura: new Prisma.Decimal(openingCash.toFixed(2)),
          bancoQrApertura: new Prisma.Decimal(openingBank.toFixed(2)),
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
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10_000, timeout: 30_000 },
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
  if (!body || typeof body !== "object" || !("closingCash" in body) || !("closingBank" in body)) {
    return NextResponse.json({ error: "Ingresa el monto contado al cierre." }, { status: 400 });
  }
  const { closingCash, closingBank } = body;
  if (!isAmount(closingCash) || !isAmount(closingBank)) {
    return NextResponse.json({ error: "Los montos no pueden ser negativos." }, { status: 400 });
  }
  const observation = "observation" in body && typeof body.observation === "string" ? body.observation.trim().slice(0, 500) : "";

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
          select: { id: true, sucursalId: true, montoApertura: true, bancoQrApertura: true, fechaApertura: true },
        }),
      ]);
      if (!user) return { error: "Usuario inactivo.", status: 401 } as const;
      if (!cashier) return { error: "No hay una caja abierta para cerrar.", status: 409 } as const;

      const [sales, cashMovements] = await Promise.all([
        transaction.factura.findMany({
          where: { idCajaSesion: cashier.id },
          select: { montoTotal: true, estado: true, metodoPago: true, montoTransferencia: true },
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
      const totals = totalsOf(sales);
      const incomeCents = cents(income?._sum.monto);
      const expensesCents = cents(expenses?._sum.monto);
      const opening = openingOf(cashier);
      const expectedCents = opening.total + totals.cash + totals.bank + incomeCents - expensesCents;
      const countedCents = cents(closingCash) + cents(closingBank);
      const difference = new Prisma.Decimal(((countedCents - expectedCents) / 100).toFixed(2));

      const closed = await transaction.cajaSesion.updateMany({
        where: { id: cashier.id, estado: "ABIERTA" },
        data: {
          estado: "CERRADA",
          fechaCierre: new Date(),
          montoCierre: new Prisma.Decimal((countedCents / 100).toFixed(2)),
          efectivoCierre: new Prisma.Decimal(closingCash.toFixed(2)),
          bancoQrCierre: new Prisma.Decimal(closingBank.toFixed(2)),
          diferencia: difference,
          totalVentas: new Prisma.Decimal((totals.total / 100).toFixed(2)),
          cantidadVentas: totals.count,
          totalIngresos: new Prisma.Decimal((incomeCents / 100).toFixed(2)),
          totalEgresos: new Prisma.Decimal((expensesCents / 100).toFixed(2)),
          observacionCierre: observation,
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
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10_000, timeout: 30_000 },
  );

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ closing: result });
}
