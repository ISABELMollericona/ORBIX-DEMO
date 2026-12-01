import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { createMappedJournalEntry } from "@/lib/accounting";

class PaymentError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "PaymentError";
  }
}

const paymentMethods = ["EFECTIVO", "TARJETA", "TRANSFERENCIA", "DEPOSITO"] as const;

function isPaymentMethod(value: unknown): value is (typeof paymentMethods)[number] {
  return typeof value === "string" && paymentMethods.some((method) => method === value);
}

export async function GET() {
  const access = await requirePermission("finanzas", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const memberships = await prisma.sucursalUsuario.findMany({
    where: { usuarioId: access.userId, sucursal: { estado: 1 } },
    select: { sucursal: { select: { id: true, nombre: true } } },
  });
  const branches = memberships.map(({ sucursal }) => sucursal);
  const branchIds = branches.map(({ id }) => id);
  if (!branchIds.length) {
    return NextResponse.json({ branches, payables: [], payments: [], receivables: [], collections: [] });
  }

  const [purchases, invoices] = await Promise.all([
    prisma.compra.findMany({
      where: { sucursalId: { in: branchIds } },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: { id: true, nroFactura: true, razonSocial: true, sucursalId: true },
    }),
    prisma.factura.findMany({
      where: { sucursalId: { in: branchIds }, estado: { not: "ANULADA" } },
      orderBy: { fecha: "desc" },
      take: 2_000,
      select: {
        id: true,
        idCliente: true,
        sucursalId: true,
        numeroFactura: true,
        nombreCliente: true,
        fecha: true,
      },
    }),
  ]);
  const purchaseById = new Map(purchases.map((purchase) => [purchase.id, purchase]));
  const invoiceById = new Map(invoices.map((invoice) => [invoice.id, invoice]));
  const purchaseIds = purchases.map(({ id }) => id);
  const invoiceIds = invoices.map(({ id }) => id);
  const [accounts, payments, receivableAccounts, collections] = await Promise.all([
    purchaseIds.length
      ? prisma.cuentasPorPagar.findMany({
          where: {
            idCompra: { in: purchaseIds },
            estado: { in: ["PENDIENTE", "PARCIAL"] },
            saldo: { gt: 0 },
          },
          orderBy: { createdAt: "asc" },
          take: 500,
          select: {
            id: true,
            idProveedor: true,
            idCompra: true,
            monto: true,
            montoPagado: true,
            saldo: true,
            fechaVencimiento: true,
            estado: true,
          },
        })
      : Promise.resolve([]),
    prisma.cobroIngreso.findMany({
      where: {
        sucursalId: { in: branchIds },
        tipo: "EGRESO",
        referencia: { startsWith: "CXP#" },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        concepto: true,
        monto: true,
        metodoPago: true,
        referencia: true,
        createdAt: true,
        sucursalId: true,
      },
    }),
    invoiceIds.length
      ? prisma.cuentasPorCobrar.findMany({
          where: {
            idFactura: { in: invoiceIds },
            estado: { in: ["PENDIENTE", "PARCIAL"] },
            saldo: { gt: 0 },
          },
          orderBy: { createdAt: "asc" },
          take: 500,
          select: {
            id: true,
            idCliente: true,
            idFactura: true,
            monto: true,
            montoPagado: true,
            saldo: true,
            fechaVencimiento: true,
            estado: true,
          },
        })
      : Promise.resolve([]),
    prisma.cobroIngreso.findMany({
      where: {
        sucursalId: { in: branchIds },
        tipo: "INGRESO",
        referencia: { startsWith: "CXC#" },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        concepto: true,
        monto: true,
        metodoPago: true,
        referencia: true,
        createdAt: true,
        sucursalId: true,
      },
    }),
  ]);
  const supplierIds = Array.from(
    new Set(accounts.flatMap((account) => account.idProveedor === null ? [] : [account.idProveedor])),
  );
  const suppliers = supplierIds.length
    ? await prisma.proveedor.findMany({
        where: { id: { in: supplierIds } },
        select: { id: true, nombreFiscal: true },
      })
    : [];
  const supplierNames = new Map(suppliers.map((supplier) => [supplier.id, supplier.nombreFiscal]));

  return NextResponse.json({
    branches,
    payables: accounts.map((account) => ({
      ...account,
      monto: Number(account.monto),
      montoPagado: Number(account.montoPagado),
      saldo: Number(account.saldo),
      proveedor: account.idProveedor === null ? "Proveedor" : supplierNames.get(account.idProveedor) ?? "Proveedor",
      compra: account.idCompra === null ? null : purchaseById.get(account.idCompra) ?? null,
    })),
    payments: payments.map((payment) => ({
      ...payment,
      monto: Number(payment.monto),
      sucursal: branches.find((branch) => branch.id === payment.sucursalId)?.nombre ?? "—",
    })),
    receivables: receivableAccounts.map((account) => {
      const invoice = account.idFactura === null ? null : invoiceById.get(account.idFactura) ?? null;
      return {
        ...account,
        monto: Number(account.monto),
        montoPagado: Number(account.montoPagado),
        saldo: Number(account.saldo),
        cliente: invoice?.nombreCliente ?? "Cliente",
        factura: invoice
          ? {
              id: invoice.id,
              numeroFactura: invoice.numeroFactura,
              fecha: invoice.fecha,
              sucursal: branches.find((branch) => branch.id === invoice.sucursalId)?.nombre ?? "—",
            }
          : null,
      };
    }),
    collections: collections.map((collection) => ({
      ...collection,
      monto: Number(collection.monto),
      sucursal: branches.find((branch) => branch.id === collection.sucursalId)?.nombre ?? "—",
    })),
  });
}

export async function POST(request: Request) {
  const access = await requirePermission("finanzas", "CREAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (
    !body ||
    typeof body !== "object" ||
    !("accountId" in body) ||
    typeof body.accountId !== "number" ||
    !Number.isSafeInteger(body.accountId) ||
    body.accountId <= 0 ||
    !("amount" in body) ||
    typeof body.amount !== "number" ||
    !Number.isFinite(body.amount) ||
    body.amount <= 0 ||
    body.amount > 1_000_000 ||
    Math.round(body.amount * 100) / 100 !== body.amount ||
    !("method" in body) ||
    !isPaymentMethod(body.method)
  ) {
    return NextResponse.json({ error: "Cuenta, monto o forma de pago inválidos." }, { status: 400 });
  }

  const method = body.method;
  const amountCents = Math.round(body.amount * 100);
  const amount = new Prisma.Decimal((amountCents / 100).toFixed(2));
  try {
    const payment = await prisma.$transaction(
      async (transaction) => {
        const account = await transaction.cuentasPorPagar.findFirst({
          where: {
            id: body.accountId as number,
            estado: { in: ["PENDIENTE", "PARCIAL"] },
            saldo: { gt: 0 },
          },
          select: {
            id: true,
            idCompra: true,
            monto: true,
            montoPagado: true,
            saldo: true,
            estado: true,
          },
        });
        if (!account?.idCompra) throw new PaymentError("La cuenta ya está pagada o no está disponible.", 409);

        const purchase = await transaction.compra.findFirst({
          where: { id: account.idCompra, estado: "ACTIVA" },
          select: { id: true, sucursalId: true, idProveedor: true },
        });
        if (!purchase || !purchase.sucursalId) throw new PaymentError("La compra vinculada ya no está disponible.", 409);

        const membership = await transaction.sucursalUsuario.findUnique({
          where: {
            sucursalId_usuarioId: {
              sucursalId: purchase.sucursalId,
              usuarioId: access.userId,
            },
          },
          select: { sucursalId: true },
        });
        if (!membership) throw new PaymentError("No tienes acceso a esta sucursal.", 403);
        const balanceCents = Math.round(Number(account.saldo) * 100);
        if (amountCents > balanceCents) throw new PaymentError("El pago supera el saldo pendiente.", 400);

        if (method === "EFECTIVO") {
          const cashier = await transaction.cajaSesion.findFirst({
            where: { idUsuario: access.userId, sucursalId: purchase.sucursalId, estado: "ABIERTA" },
            select: { id: true },
          });
          if (!cashier) throw new PaymentError("Abre una caja en esta sucursal antes de pagar en efectivo.", 409);
        }

        const nextPaid = new Prisma.Decimal(account.montoPagado).plus(amount);
        const nextBalance = new Prisma.Decimal(account.saldo).minus(amount);
        const updated = await transaction.cuentasPorPagar.updateMany({
          where: {
            id: account.id,
            estado: { in: ["PENDIENTE", "PARCIAL"] },
            saldo: { gte: amount },
          },
          data: {
            montoPagado: { increment: amount },
            saldo: { decrement: amount },
            estado: nextBalance.isZero() ? "PAGADA" : "PARCIAL",
          },
        });
        if (updated.count !== 1) throw new PaymentError("El saldo cambió. Actualiza la página e inténtalo otra vez.", 409);

        const movement = await transaction.cobroIngreso.create({
          data: {
            concepto: `Pago a proveedor · cuenta #${account.id}`,
            monto: amount,
            tipo: "EGRESO",
            metodoPago: method,
            referencia: `CXP#${account.id}`,
            idUsuario: access.userId,
            sucursalId: purchase.sucursalId,
          },
          select: { id: true, monto: true, createdAt: true },
        });
        await createMappedJournalEntry(transaction, {
          date: movement.createdAt,
          description: `Pago a proveedor #${account.id}`,
          reference: `CXP#${account.id}`,
          lines: [
            { accountKey: "cuentas_por_pagar", debit: amount, credit: new Prisma.Decimal(0) },
            {
              accountKey: method === "EFECTIVO" ? "ventas_efectivo" : "ventas_banco",
              debit: new Prisma.Decimal(0),
              credit: amount,
            },
          ],
        });
        return {
          id: movement.id,
          accountId: account.id,
          paid: Number(nextPaid),
          balance: Number(nextBalance),
          status: nextBalance.isZero() ? "PAGADA" : "PARCIAL",
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return NextResponse.json({ payment }, { status: 201 });
  } catch (error) {
    if (error instanceof PaymentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
