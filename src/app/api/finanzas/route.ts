import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { createAutomaticJournalEntry } from "@/lib/accounting";
import { fechaDelEnvio, sinDuplicar } from "@/lib/offline/servidor";
import { cajaCerradaMessage, fechaEnCaja } from "@/app/api/_offline/fechas";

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

  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  const branchIds = branches.map(({ id }) => id);
  if (!branchIds.length) {
    return NextResponse.json({ branches, payables: [], payments: [], receivables: [], collections: [] });
  }

  // Primero las cuentas con saldo (todas) y después sus documentos, para no perder deudas antiguas.
  const open = { estado: { in: ["PENDIENTE", "PARCIAL"] }, saldo: { gt: 0 } };
  const [openPayables, openReceivables, payments, collections] = await Promise.all([
    prisma.cuentasPorPagar.findMany({
      where: open,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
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
    }),
    prisma.cuentasPorCobrar.findMany({
      where: open,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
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
    }),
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
  const [purchases, invoices] = await Promise.all([
    prisma.compra.findMany({
      where: {
        id: { in: openPayables.flatMap((account) => account.idCompra === null ? [] : [account.idCompra]) },
        sucursalId: { in: branchIds },
      },
      select: { id: true, nroFactura: true, razonSocial: true, sucursalId: true },
    }),
    prisma.factura.findMany({
      where: {
        id: { in: openReceivables.flatMap((account) => account.idFactura === null ? [] : [account.idFactura]) },
        sucursalId: { in: branchIds },
        estado: { not: "ANULADA" },
      },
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
  const accounts = openPayables.filter((account) => account.idCompra !== null && purchaseById.has(account.idCompra));
  const receivableAccounts = openReceivables.filter((account) => account.idFactura !== null && invoiceById.has(account.idFactura));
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

async function registrar(request: Request) {
  const access = await requirePermission("finanzas", "CREAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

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
        // Los pagos de la misma cuenta hacen fila; los de cuentas distintas no se estorban.
        await transaction.$queryRaw`SELECT id FROM cuentas_por_pagar WHERE id = ${body.accountId as number} FOR UPDATE`;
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

        if (!branchAccess.branchIds.includes(purchase.sucursalId)) {
          throw new PaymentError("No tienes acceso a esta sucursal.", 403);
        }
        const balanceCents = Math.round(Number(account.saldo) * 100);
        if (amountCents > balanceCents) throw new PaymentError("El pago supera el saldo pendiente.", 400);

        const ocurrido = fechaDelEnvio(request);
        let createdAt = ocurrido;
        if (method === "EFECTIVO") {
          const cashier = await transaction.cajaSesion.findFirst({
            where: { idUsuario: access.userId, sucursalId: purchase.sucursalId, estado: "ABIERTA" },
            select: { id: true, fechaApertura: true },
          });
          if (cashier && ocurrido) {
            const enCaja = fechaEnCaja(ocurrido, cashier.fechaApertura);
            if (enCaja === null) throw new PaymentError(cajaCerradaMessage, 409);
            createdAt = enCaja;
          }
          // Se marca la caja para que un cierre simultáneo no la cierre sin contar este pago.
          const held = cashier && await transaction.$executeRaw`UPDATE caja_sesiones SET estado = estado WHERE id = ${cashier.id} AND estado = 'ABIERTA'`;
          if (!held) throw new PaymentError("Abre una caja en esta sucursal antes de pagar en efectivo.", 409);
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
            createdAt,
          },
          select: { id: true, monto: true, createdAt: true },
        });
        await createAutomaticJournalEntry(transaction, {
          date: movement.createdAt,
          description: `Pago a proveedor #${account.id}`,
          reference: `CXP#${account.id}`,
          branchId: purchase.sucursalId,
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
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 15_000, timeout: 30_000 },
    );
    return NextResponse.json({ payment }, { status: 201 });
  } catch (error) {
    if (error instanceof PaymentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    // Choque o espera agotada: la transacción se deshizo, no quedó nada guardado.
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2028", "P2034"].includes(error.code)) {
      return NextResponse.json({ error: "Hay muchos pagos a la vez. El pago no se guardó: inténtalo otra vez." }, { status: 409 });
    }
    throw error;
  }
}

export const POST = sinDuplicar(registrar);
