import { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// Las ventas son transacciones serializables: si dos chocan, la base cancela una (P2034)
// y no guarda nada de ella. Aquí las ventas de este servidor hacen fila, y las que aun así
// chocan (otro equipo, caja, inventario) se vuelven a intentar solas.
const MAX_ATTEMPTS = 6;

const globalForSales = globalThis as typeof globalThis & { saleQueue?: Promise<unknown> };

type Transaction = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

export class BusySalesError extends Error {
  constructor() {
    super("Hay muchas ventas al mismo tiempo. La venta no se guardó: vuelve a cobrar.");
    this.name = "BusySalesError";
  }
}

// P2028 solo se reintenta cuando la transacción no llegó a empezar.
function isRetryable(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  return error.code === "P2034" || (error.code === "P2028" && error.message.includes("Unable to start"));
}

async function attempt<T>(work: (transaction: Transaction) => Promise<T>) {
  for (let number = 1; ; number += 1) {
    try {
      return await prisma.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        // Con la base remota, una venta supera los 5 s por defecto de Prisma.
        maxWait: 10_000,
        timeout: 30_000,
      });
    } catch (error) {
      if (!isRetryable(error)) throw error;
      if (number >= MAX_ATTEMPTS) throw new BusySalesError();
      await new Promise((resolve) => setTimeout(resolve, number * 100 + Math.random() * 200));
    }
  }
}

export function runSaleTransaction<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
  const previous = globalForSales.saleQueue ?? Promise.resolve();
  const result = previous.then(() => attempt(work));
  globalForSales.saleQueue = result.catch(() => undefined);
  return result;
}
