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

/** Lo mismo para varios productos en una sola consulta, agrupado por producto. */
export async function findBranchLotStocksByProduct(
  transaction: Transaction,
  productIds: number[],
  branchId: number,
) {
  const rows = await transaction.stockLote.findMany({
    where: {
      cantidad: { gt: 0 },
      lote: { idProducto: { in: productIds }, sucursalId: branchId },
    },
    select: {
      id: true,
      cantidad: true,
      lote: {
        select: { id: true, idProducto: true, numeroLote: true, fechaVencimiento: true, estado: true },
      },
    },
  });
  const byProduct = new Map<number, BranchLotStock[]>();
  for (const row of rows) {
    const list = byProduct.get(row.lote.idProducto);
    if (list) list.push(row);
    else byProduct.set(row.lote.idProducto, [row]);
  }
  return byProduct;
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

/** Lotes de un producto con el mismo número, sin distinguir mayúsculas. Primero la coincidencia exacta. */
export async function findLotsByNumber(
  transaction: Transaction,
  productId: number,
  branchId: number | null,
  lotNumber: string,
) {
  const lots = await transaction.lote.findMany({
    where: { idProducto: productId, sucursalId: branchId },
    orderBy: { id: "asc" },
  });
  const exact = lots.filter((lot) => lot.numeroLote === lotNumber);
  if (exact.length > 0) return exact;
  const wanted = lotNumber.trim().toUpperCase();
  return lots.filter((lot) => lot.numeroLote.trim().toUpperCase() === wanted);
}
