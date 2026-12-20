import { Prisma } from "@prisma/client";

// Cuentas que comparten ventas, caja, devoluciones, notas de crédito y anulaciones.

type Transaction = Prisma.TransactionClient;

export const cents = (value: unknown) => Math.round(Number(value ?? 0) * 100);
const thousandths = (value: unknown) => Math.round(Number(value ?? 0) * 1000);

export const isCancelled = (invoice: { estado: string }) => invoice.estado.startsWith("ANULADA");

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

export function totalsOf(invoices: (SaleAmounts & { estado: string })[]) {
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

export function openingOf(session: { montoApertura: unknown; bancoQrApertura: unknown }) {
  const total = cents(session.montoApertura);
  const bank = cents(session.bancoQrApertura);
  return { total, cash: total - bank, bank };
}

/** Efectivo que debería haber ahora en una caja abierta (en centavos). */
export async function cashOnHandCents(
  transaction: Transaction,
  userId: number,
  cashier: { id: number; sucursalId: number | null; montoApertura: unknown; bancoQrApertura: unknown; fechaApertura: Date },
) {
  const [sales, movements] = await Promise.all([
    transaction.factura.findMany({
      where: { idCajaSesion: cashier.id },
      select: { montoTotal: true, estado: true, metodoPago: true, montoTransferencia: true },
    }),
    transaction.cobroIngreso.groupBy({
      by: ["tipo"],
      where: { idUsuario: userId, sucursalId: cashier.sucursalId, metodoPago: "EFECTIVO", createdAt: { gte: cashier.fechaApertura } },
      _sum: { monto: true },
    }),
  ]);
  const sum = (type: string) => cents(movements.find((movement) => movement.tipo === type)?._sum.monto);
  return openingOf(cashier).cash + totalsOf(sales).cash + sum("INGRESO") - sum("EGRESO");
}

type ReturnedLine = { idDetalleFactura: number | null; idProducto: number; cantidad: unknown };

/** Lo devuelto en notas de crédito vigentes. Las notas no apuntan a una línea, solo al producto. */
export async function creditNoteReturns(transaction: Transaction, invoiceIds: number[]) {
  const notes = await transaction.notaCreditoDebito.findMany({
    where: { idFactura: { in: invoiceIds }, estado: { not: "ANULADA" } },
    select: { idFactura: true, detalles: { where: { seccion: "DEVOLUCION" }, select: { idProducto: true, cantidad: true } } },
  });
  return notes.flatMap((note) =>
    note.detalles.flatMap((line) =>
      line.idProducto === null ? [] : [{ idFactura: note.idFactura!, idDetalleFactura: null, idProducto: line.idProducto, cantidad: line.cantidad }],
    ),
  );
}

/**
 * Cuánto queda por devolver en cada línea de UNA venta, juntando devoluciones y notas.
 * Lo que no apunta a una línea se descuenta de las primeras líneas de ese producto.
 */
export function returnableByLine(
  lines: { id: number; idProducto: number; cantidad: unknown }[],
  returned: ReturnedLine[],
) {
  const linked = new Map<number, number>();
  const unlinked = new Map<number, number>();
  for (const item of returned) {
    const [map, key] = item.idDetalleFactura === null ? [unlinked, item.idProducto] : [linked, item.idDetalleFactura];
    map.set(key, (map.get(key) ?? 0) + thousandths(item.cantidad));
  }
  const available = new Map<number, number>();
  for (const line of [...lines].sort((left, right) => left.id - right.id)) {
    const free = Math.max(0, thousandths(line.cantidad) - (linked.get(line.id) ?? 0));
    const pending = unlinked.get(line.idProducto) ?? 0;
    const used = Math.min(free, pending);
    unlinked.set(line.idProducto, pending - used);
    available.set(line.id, (free - used) / 1000);
  }
  return available;
}

/**
 * Lo que el cliente pagó de verdad por lo que ahora devuelve (con descuentos de línea y general).
 * Se calcula sobre el acumulado para que varias devoluciones nunca sumen más que la venta.
 */
export function paidShareCents(
  invoice: { montoTotal: unknown; detalles: { idProducto: number; cantidad: unknown; subtotal: unknown }[] },
  returnedBefore: { idProducto: number; cantidad: unknown }[],
  returningNow: { idProducto: number; cantidad: unknown }[],
) {
  const sold = new Map<number, { quantity: number; subtotal: number }>();
  for (const line of invoice.detalles) {
    const current = sold.get(line.idProducto) ?? { quantity: 0, subtotal: 0 };
    sold.set(line.idProducto, { quantity: current.quantity + thousandths(line.cantidad), subtotal: current.subtotal + cents(line.subtotal) });
  }
  const gross = [...sold.values()].reduce((sum, line) => sum + line.subtotal, 0);
  if (gross <= 0) return 0;
  const paidUpTo = (items: { idProducto: number; cantidad: unknown }[]) => {
    const quantities = new Map<number, number>();
    for (const item of items) quantities.set(item.idProducto, (quantities.get(item.idProducto) ?? 0) + thousandths(item.cantidad));
    let value = 0;
    for (const [productId, quantity] of quantities) {
      const line = sold.get(productId);
      if (line && line.quantity > 0) value += (line.subtotal * Math.min(quantity, line.quantity)) / line.quantity;
    }
    return Math.round((cents(invoice.montoTotal) * value) / gross);
  };
  return paidUpTo([...returnedBefore, ...returningNow]) - paidUpTo(returnedBefore);
}

type StockMovement = Omit<
  Prisma.MovimientoInventarioCreateManyInput,
  "idProducto" | "idLote" | "numeroLote" | "fechaVencimientoLote" | "cantidad" | "stockAnterior" | "stockPosterior" | "sucursalId"
>;

/**
 * Devuelve al inventario muchas líneas en pocos viajes (una venta grande no se puede línea por línea).
 * Con `discardedNote`, lo de un lote ya descartado entra y se da de baja enseguida.
 */
export async function returnToStock(
  transaction: Transaction,
  branchId: number | null,
  lines: { idProducto: number; idLote: number | null; cantidad: Prisma.Decimal }[],
  movement: StockMovement,
  discardedNote?: string,
) {
  if (!lines.length) return;
  const lotIds = [...new Set(lines.flatMap((line) => (line.idLote === null ? [] : [line.idLote])))];
  const [stocks, lots] = await Promise.all([
    transaction.stock.findMany({
      where: { idProducto: { in: lines.map((line) => line.idProducto) }, sucursalId: branchId },
      orderBy: { id: "asc" },
      select: { id: true, idProducto: true, cantidadDisponible: true },
    }),
    lotIds.length
      ? transaction.lote.findMany({
          where: { id: { in: lotIds } },
          select: {
            id: true,
            numeroLote: true,
            fechaVencimiento: true,
            estado: true,
            stockLotes: { orderBy: { id: "asc" }, take: 1, select: { id: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const current = new Map<number, Prisma.Decimal>();
  const stockTotals = new Map<number, Prisma.Decimal>();
  const lotTotals = new Map<number, Prisma.Decimal>();
  const movements: Prisma.MovimientoInventarioCreateManyInput[] = [];
  const add = (map: Map<number, Prisma.Decimal>, key: number, value: Prisma.Decimal) =>
    map.set(key, (map.get(key) ?? new Prisma.Decimal(0)).plus(value));

  for (const line of lines) {
    const stock = stocks.find((row) => row.idProducto === line.idProducto);
    if (!stock) continue;
    const lot = lots.find((row) => row.id === line.idLote);
    const discarded = discardedNote !== undefined && lot?.estado === "DESCARTADO";
    const previous = current.get(line.idProducto) ?? new Prisma.Decimal(stock.cantidadDisponible);
    const next = previous.plus(line.cantidad);
    const detail = {
      idProducto: line.idProducto,
      idLote: lot?.id ?? null,
      numeroLote: lot?.numeroLote ?? null,
      fechaVencimientoLote: lot?.fechaVencimiento ?? null,
      cantidad: line.cantidad,
      sucursalId: branchId,
    };
    movements.push({ ...movement, ...detail, stockAnterior: previous, stockPosterior: next });
    if (discarded) {
      movements.push({
        ...detail,
        tipo: "SALIDA",
        subtipo: "DESCARTE",
        motivo: "descarte",
        observacion: discardedNote,
        idUsuario: movement.idUsuario,
        stockAnterior: next,
        stockPosterior: previous,
      });
      current.set(line.idProducto, previous);
      continue;
    }
    current.set(line.idProducto, next);
    add(stockTotals, stock.id, line.cantidad);
    if (lot) add(lotTotals, lot.id, line.cantidad);
  }

  const values = (rows: [number, Prisma.Decimal][]) =>
    Prisma.join(rows.map(([id, quantity]) => Prisma.sql`(${id}::int, ${quantity.toFixed(3)}::numeric)`));
  if (stockTotals.size) {
    await transaction.$executeRaw`
      UPDATE "stock" AS s
      SET "cantidad_disponible" = s."cantidad_disponible" + v.quantity, "stock_total" = s."stock_total" + v.quantity
      FROM (VALUES ${values([...stockTotals])}) AS v(id, quantity)
      WHERE s."id" = v.id`;
  }
  const existing: [number, Prisma.Decimal][] = [];
  const missing: Prisma.StockLoteCreateManyInput[] = [];
  for (const [lotId, quantity] of lotTotals) {
    const stockLotId = lots.find((row) => row.id === lotId)?.stockLotes[0]?.id;
    if (stockLotId) existing.push([stockLotId, quantity]);
    else missing.push({ idLote: lotId, cantidad: quantity });
  }
  if (existing.length) {
    await transaction.$executeRaw`
      UPDATE "stock_lotes" AS s
      SET "cantidad" = s."cantidad" + v.quantity
      FROM (VALUES ${values(existing)}) AS v(id, quantity)
      WHERE s."id" = v.id`;
  }
  if (missing.length) await transaction.stockLote.createMany({ data: missing });
  if (movements.length) await transaction.movimientoInventario.createMany({ data: movements });
}
