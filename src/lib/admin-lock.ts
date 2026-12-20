import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// Para lo que primero comprueba y después guarda (nombres, códigos, números): quienes usan la
// misma clave pasan de uno en uno, así el segundo ya ve lo que guardó el primero.
export function runLocked<T>(key: string, work: (transaction: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(
    async (transaction) => {
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
      return work(transaction);
    },
    // Con la base remota, hacer fila supera los 5 s por defecto de Prisma.
    { maxWait: 15_000, timeout: 30_000 },
  );
}
