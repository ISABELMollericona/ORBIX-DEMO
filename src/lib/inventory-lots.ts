import { Prisma } from "@prisma/client";

type Transaction = Prisma.TransactionClient;

export type BranchLotStock = {
  id: number;
  cantidad: Prisma.Decimal;
  lote: {
    id: number;
    numeroLote: string;
    fechaVencimiento: Date | null;
    estado: string;
  };
};

export async function findBranchLotStocks(
  transaction: Transaction,
  productId: number,
  branchId: number,
) {
  return transaction.stockLote.findMany({
    where: {
      cantidad: { gt: 0 },
      lote: {
        idProducto: productId,
        sucursalId: branchId,
      },
    },
    select: {
      id: true,
      cantidad: true,
      lote: {
        select: {
          id: true,
          numeroLote: true,
          fechaVencimiento: true,
          estado: true,
        },
      },
    },
  });
}

export function getBoliviaDateStartUtc(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/La_Paz",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((value) => value.type === type)?.value ?? "";
  return new Date(`${part("year")}-${part("month")}-${part("day")}T00:00:00.000Z`);
}

export async function decrementBranchLotStocks(
  transaction: Transaction,
  lots: BranchLotStock[],
  amount: Prisma.Decimal,
  options: { includeExpired: boolean },
) {
  const todayStart = getBoliviaDateStartUtc();
  const orderedLots = [...lots].sort((left, right) => {
    const leftExpiry = left.lote.fechaVencimiento?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const rightExpiry = right.lote.fechaVencimiento?.getTime() ?? Number.MAX_SAFE_INTEGER;
    return leftExpiry - rightExpiry || left.lote.id - right.lote.id;
  });
  const portions: Array<{
    idLote: number;
    numeroLote: string;
    fechaVencimiento: Date | null;
    cantidad: Prisma.Decimal;
  }> = [];
  let remaining = amount;

  for (const stockLot of orderedLots) {
    if (remaining.lte(0)) break;
    if (
      !options.includeExpired &&
      (stockLot.lote.estado !== "ACTIVO" ||
        (stockLot.lote.fechaVencimiento !== null &&
          stockLot.lote.fechaVencimiento <= todayStart))
    ) {
      continue;
    }

    const available = new Prisma.Decimal(stockLot.cantidad);
    const quantity = available.lt(remaining) ? available : remaining;
    const updated = await transaction.stockLote.updateMany({
      where: { id: stockLot.id, cantidad: { gte: quantity } },
      data: { cantidad: { decrement: quantity } },
    });
    if (updated.count !== 1) {
      throw new Error("El stock del lote cambió durante la operación.");
    }
    portions.push({
      idLote: stockLot.lote.id,
      numeroLote: stockLot.lote.numeroLote,
      fechaVencimiento: stockLot.lote.fechaVencimiento,
      cantidad: quantity,
    });
    remaining = remaining.minus(quantity);
  }

  return { portions, remaining };
}
