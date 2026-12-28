import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { inQueue } from "@/lib/sale-transaction";

// Transacciones de compras, productos e inventario: si dos personas guardan a la vez,
// la base cancela una. Como no llegó a guardar nada, se puede repetir sin riesgo.

export const conflictMessage = "Otra persona estaba guardando al mismo tiempo. Vuelve a intentarlo.";

const attempts = 6;

/** Choques entre operaciones simultáneas (y transacciones que no alcanzaron a terminar). */
export function isTransactionConflict(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  if (code === "P2034" || code === "P2028") return true;
  const message = "message" in error ? String(error.message) : "";
  return /could not serialize access|deadlock detected|40001|40P01|El stock del lote cambió/i.test(message);
}

export function runInventoryTransaction<T>(
  work: (transaction: Prisma.TransactionClient) => Promise<T>,
  isolationLevel: Prisma.TransactionIsolationLevel = Prisma.TransactionIsolationLevel.Serializable,
): Promise<T> {
  // Hacer fila evita que muchas cajas guardando a la vez se cancelen entre sí.
  return inQueue(() => retryInventory(work, isolationLevel));
}

async function retryInventory<T>(
  work: (transaction: Prisma.TransactionClient) => Promise<T>,
  isolationLevel: Prisma.TransactionIsolationLevel = Prisma.TransactionIsolationLevel.Serializable,
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      // La base es remota: el límite por defecto (5 s) no alcanza con varias líneas.
      return await prisma.$transaction(work, { isolationLevel, maxWait: 15_000, timeout: 60_000 });
    } catch (error) {
      // P2028 no se repite: si venció por lentitud, repetir haría esperar minutos.
      const retry = isTransactionConflict(error) && !(error && typeof error === "object" && "code" in error && error.code === "P2028");
      if (!retry || attempt >= attempts) throw error;
      await new Promise((done) => setTimeout(done, attempt * 250 + Math.random() * 400));
    }
  }
}

/**
 * Turno único por nombre: quien llega segundo espera a que el primero termine y recién
 * entonces revisa si el registro ya existe. Usar en transacciones «ReadCommitted».
 */
export async function lockByName(transaction: Prisma.TransactionClient, name: string) {
  await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`orbix:${name}`}))`;
}
