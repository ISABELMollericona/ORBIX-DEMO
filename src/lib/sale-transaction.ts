import { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// Las ventas son transacciones serializables: si dos chocan, la base cancela una (P2034)
// y no guarda nada de ella. Aquí las ventas de este servidor hacen fila, y las que aun así
// chocan (otro equipo, caja, inventario) se vuelven a intentar solas. Lo mismo sirve para
// lo demás que mueve dinero o existencias (caja, devoluciones, notas, anulaciones).
const MAX_ATTEMPTS = 6;

const globalForSales = globalThis as typeof globalThis & { saleQueue?: Promise<unknown> };

type Transaction = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

export class BusySalesError extends Error {
  constructor(message = "Hay muchas ventas al mismo tiempo. La venta no se guardó: vuelve a cobrar.") {
    super(message);
    this.name = "BusySalesError";
  }
}

const busyOperation = "Había otra operación al mismo tiempo y no se guardó. Vuelve a intentarlo.";

type Options = { busyMessage?: string; timeout?: number };

// P2028 solo se reintenta cuando la transacción no llegó a empezar.
function isRetryable(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  // En las consultas escritas a mano el choque llega como P2010 con el código 40001 de la base.
  if (error.code === "P2010" && error.meta?.code === "40001") return true;
  return error.code === "P2034" || (error.code === "P2028" && error.message.includes("Unable to start"));
}

async function attempt<T>(work: (transaction: Transaction) => Promise<T>, { busyMessage, timeout = 30_000 }: Options) {
  for (let number = 1; ; number += 1) {
    try {
      return await prisma.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        // Con la base remota, una venta supera los 5 s por defecto de Prisma.
        maxWait: 10_000,
        timeout,
      });
    } catch (error) {
      if (!isRetryable(error)) throw error;
      if (number >= MAX_ATTEMPTS) throw new BusySalesError(busyMessage);
      await new Promise((resolve) => setTimeout(resolve, number * 100 + Math.random() * 200));
    }
  }
}

/** En fila: para lo que toca las mismas existencias o la misma caja que las ventas. */
export function runSaleTransaction<T>(work: (transaction: Transaction) => Promise<T>, options: Options = {}): Promise<T> {
  return inQueue(() => attempt(work, options));
}

/** La fila de este servidor: uno a la vez entre todo lo que mueve existencias. */
export function inQueue<T>(task: () => Promise<T>): Promise<T> {
  const previous = globalForSales.saleQueue ?? Promise.resolve();
  const result = previous.then(task);
  globalForSales.saleQueue = result.catch(() => undefined);
  return result;
}

/** En la misma fila, avisando que lo que no se guardó no fue una venta. */
export function runMoneyTransaction<T>(work: (transaction: Transaction) => Promise<T>) {
  return runSaleTransaction(work, { busyMessage: busyOperation });
}

/** Sin fila, solo los reintentos (clientes y apertura de caja). */
export function runRetryTransaction<T>(work: (transaction: Transaction) => Promise<T>) {
  return attempt(work, { busyMessage: busyOperation });
}
