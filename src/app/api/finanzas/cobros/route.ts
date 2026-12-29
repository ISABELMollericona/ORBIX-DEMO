import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { createAutomaticJournalEntry } from "@/lib/accounting";
import { fechaDelEnvio, sinDuplicar } from "@/lib/offline/servidor";
import { cajaCerradaMessage, fechaEnCaja } from "@/app/api/_offline/fechas";

class CollectionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "CollectionError";
  }
}

const paymentMethods = ["EFECTIVO", "TARJETA", "TRANSFERENCIA", "DEPOSITO"] as const;

function isPaymentMethod(value: unknown): value is (typeof paymentMethods)[number] {
  return typeof value === "string" && paymentMethods.some((method) => method === value);
}

type CollectionInput = { accountId: number; amount: number; method: (typeof paymentMethods)[number] };

function isCollectionInput(value: unknown): value is CollectionInput {
  if (!value || typeof value !== "object") return false;
  return (
    "accountId" in value &&
    typeof value.accountId === "number" &&
    Number.isSafeInteger(value.accountId) &&
    value.accountId > 0 &&
    "amount" in value &&
    typeof value.amount === "number" &&
    Number.isFinite(value.amount) &&
    value.amount > 0 &&
    value.amount <= 1_000_000 &&
    Math.round(value.amount * 100) / 100 === value.amount &&
    "method" in value &&
    isPaymentMethod(value.method)
  );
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
  if (!isCollectionInput(body)) {
    return NextResponse.json({ error: "Cuenta, monto o forma de pago inválidos." }, { status: 400 });
  }

  const { accountId, amount: inputAmount, method } = body;
  const amountCents = Math.round(inputAmount * 100);
  const amount = new Prisma.Decimal((amountCents / 100).toFixed(2));
  try {
    const collection = await prisma.$transaction(
      async (transaction) => {
        // Los cobros de la misma cuenta hacen fila; los de cuentas distintas no se estorban.
        await transaction.$queryRaw`SELECT id FROM cuentas_por_cobrar WHERE id = ${accountId} FOR UPDATE`;
        const account = await transaction.cuentasPorCobrar.findFirst({
          where: {
            id: accountId,
            estado: { in: ["PENDIENTE", "PARCIAL"] },
            saldo: { gt: 0 },
          },
          select: { id: true, idFactura: true, montoPagado: true, saldo: true },
        });
        if (!account?.idFactura) {
          throw new CollectionError("La cuenta ya está pagada o no está disponible.", 409);
        }

        const invoice = await transaction.factura.findFirst({
          where: { id: account.idFactura, estado: { not: "ANULADA" } },
          select: { id: true, sucursalId: true },
        });
        if (!invoice?.sucursalId) {
          throw new CollectionError("La venta vinculada no está disponible para cobro.", 409);
        }

        const branch = await transaction.sucursal.findFirst({
            where: { id: invoice.sucursalId, estado: 1 },
            select: { id: true },
          });
        if (!branchAccess.branchIds.includes(invoice.sucursalId) || !branch) {
          throw new CollectionError("No tienes acceso a la sucursal de esta cuenta.", 403);
        }

        const balanceCents = Math.round(Number(account.saldo) * 100);
        if (amountCents > balanceCents) {
          throw new CollectionError("El cobro supera el saldo pendiente.", 400);
        }
        const ocurrido = fechaDelEnvio(request);
        let createdAt = ocurrido;
        if (method === "EFECTIVO") {
          const cashier = await transaction.cajaSesion.findFirst({
            where: {
              idUsuario: access.userId,
              sucursalId: invoice.sucursalId,
              estado: "ABIERTA",
            },
            select: { id: true, fechaApertura: true },
          });
          if (cashier && ocurrido) {
            const enCaja = fechaEnCaja(ocurrido, cashier.fechaApertura);
            if (enCaja === null) throw new CollectionError(cajaCerradaMessage, 409);
            createdAt = enCaja;
          }
          // Se marca la caja para que un cierre simultáneo no la cierre sin contar este cobro.
          const held = cashier && await transaction.$executeRaw`UPDATE caja_sesiones SET estado = estado WHERE id = ${cashier.id} AND estado = 'ABIERTA'`;
          if (!held) {
            throw new CollectionError("Abre una caja en esta sucursal antes de cobrar en efectivo.", 409);
          }
        }

        const nextPaid = new Prisma.Decimal(account.montoPagado).plus(amount);
        const nextBalance = new Prisma.Decimal(account.saldo).minus(amount);
        const nextState = nextBalance.isZero() ? "PAGADA" : "PARCIAL";
        const updated = await transaction.cuentasPorCobrar.updateMany({
          where: {
            id: account.id,
            estado: { in: ["PENDIENTE", "PARCIAL"] },
            saldo: { gte: amount },
          },
          data: {
            montoPagado: { increment: amount },
            saldo: { decrement: amount },
            estado: nextState,
          },
        });
        if (updated.count !== 1) {
          throw new CollectionError("El saldo cambió. Actualiza la página e inténtalo otra vez.", 409);
        }

        const movement = await transaction.cobroIngreso.create({
          data: {
            concepto: `Cobro a cliente · cuenta #${account.id}`,
            monto: amount,
            tipo: "INGRESO",
            metodoPago: method,
            referencia: `CXC#${account.id}`,
            idUsuario: access.userId,
            sucursalId: invoice.sucursalId,
            createdAt,
          },
          select: { id: true, createdAt: true },
        });
        await createAutomaticJournalEntry(transaction, {
          date: movement.createdAt,
          description: `Cobro a cliente #${account.id}`,
          reference: `CXC#${account.id}`,
          branchId: invoice.sucursalId,
          lines: [
            {
              accountKey: method === "EFECTIVO" ? "ventas_efectivo" : "ventas_banco",
              debit: amount,
              credit: new Prisma.Decimal(0),
            },
            { accountKey: "cuentas_por_cobrar", debit: new Prisma.Decimal(0), credit: amount },
          ],
        });
        return {
          id: movement.id,
          accountId: account.id,
          paid: Number(nextPaid),
          balance: Number(nextBalance),
          status: nextState,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 15_000, timeout: 30_000 },
    );
    return NextResponse.json({ collection }, { status: 201 });
  } catch (error) {
    if (error instanceof CollectionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2028", "P2034"].includes(error.code)) {
      return NextResponse.json({
        error: "Hay muchos cobros a la vez. El cobro no se guardó: inténtalo otra vez.",
      }, { status: 409 });
    }
    throw error;
  }
}

export const POST = sinDuplicar(registrar);
