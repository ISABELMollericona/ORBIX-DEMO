import { Prisma } from "@prisma/client";
import { getBoliviaDateStartUtc } from "@/lib/inventory-lots";

// Reglas de ingresos y salidas manuales, iguales a CHAVIX (App\Services\StockService).

type Tx = Prisma.TransactionClient;

export class MovementError extends Error {
  constructor(
    message: string,
    readonly status = 422,
  ) {
    super(message);
    this.name = "MovementError";
  }
}

const zero = () => new Prisma.Decimal(0);
const min = (a: Prisma.Decimal, b: Prisma.Decimal) => (a.lt(b) ? a : b);

async function readStock(tx: Tx, productId: number, branchId: number) {
  const rows = await tx.stock.findMany({
    where: { idProducto: productId, sucursalId: branchId },
    orderBy: { id: "asc" },
    select: { id: true, cantidadDisponible: true },
  });
  return { rows, total: rows.reduce((sum, row) => sum.plus(row.cantidadDisponible), zero()) };
}

async function readLots(tx: Tx, productId: number, branchId: number) {
  const lots = await tx.lote.findMany({
    where: { idProducto: productId, sucursalId: branchId },
    include: { stockLotes: { orderBy: { id: "asc" } } },
    orderBy: [{ fechaVencimiento: "asc" }, { id: "asc" }],
  });
  return lots.map((lot) => ({
    ...lot,
    disponible: lot.stockLotes.reduce((sum, row) => sum.plus(row.cantidad), zero()),
  }));
}

type Lot = Awaited<ReturnType<typeof readLots>>[number];

async function addToStock(tx: Tx, productId: number, branchId: number, amount: Prisma.Decimal) {
  const stock = await readStock(tx, productId, branchId);
  if (stock.rows.length === 0) {
    await tx.stock.create({
      data: { idProducto: productId, sucursalId: branchId, stockTotal: amount, cantidadDisponible: amount },
    });
  } else {
    await tx.stock.update({
      where: { id: stock.rows[0].id },
      data: { stockTotal: { increment: amount }, cantidadDisponible: { increment: amount } },
    });
  }
  return { before: stock.total, after: stock.total.plus(amount) };
}

async function takeFromStock(tx: Tx, productId: number, branchId: number, amount: Prisma.Decimal) {
  const stock = await readStock(tx, productId, branchId);
  if (stock.total.lt(amount)) throw new MovementError("Stock disponible insuficiente.");
  let remaining = amount;
  for (const row of stock.rows) {
    if (remaining.lte(0)) break;
    const quantity = min(new Prisma.Decimal(row.cantidadDisponible), remaining);
    if (quantity.lte(0)) continue;
    await tx.stock.update({
      where: { id: row.id },
      data: { stockTotal: { decrement: quantity }, cantidadDisponible: { decrement: quantity } },
    });
    remaining = remaining.minus(quantity);
  }
  return { before: stock.total, after: stock.total.minus(amount) };
}

async function addToLot(tx: Tx, lot: { id: number; stockLotes: { id: number }[] }, amount: Prisma.Decimal) {
  if (lot.stockLotes.length === 0) {
    await tx.stockLote.create({ data: { idLote: lot.id, cantidad: amount } });
  } else {
    await tx.stockLote.update({ where: { id: lot.stockLotes[0].id }, data: { cantidad: { increment: amount } } });
  }
}

async function takeFromLot(tx: Tx, lot: Lot, amount: Prisma.Decimal) {
  let remaining = amount;
  for (const row of lot.stockLotes) {
    if (remaining.lte(0)) break;
    const quantity = min(new Prisma.Decimal(row.cantidad), remaining);
    if (quantity.lte(0)) continue;
    await tx.stockLote.update({ where: { id: row.id }, data: { cantidad: { decrement: quantity } } });
    remaining = remaining.minus(quantity);
  }
  if (remaining.gt(0)) throw new MovementError("Existencia insuficiente en el lote.");
}

export async function registerIncome(
  tx: Tx,
  input: {
    productId: number;
    branchId: number;
    userId: number;
    quantity: number;
    reason: string;
    lotNumber: string | null;
    expiry: string | null;
    document: string | null;
    note: string | null;
    /** Fecha y tipo de cambio que muestra el formulario. */
    date: Date | null;
    exchange: number | null;
  },
) {
  const amount = new Prisma.Decimal(input.quantity);
  const product = await tx.producto.findUnique({
    where: { id: input.productId },
    select: { precioCompra: true },
  });
  if (!product) throw new MovementError("Producto no encontrado.", 404);

  let lotId: number | null = null;
  let expiry: Date | null = null;
  if (input.lotNumber) {
    if (!input.expiry) throw new MovementError("El lote requiere número y fecha de vencimiento.");
    expiry = new Date(`${input.expiry}T00:00:00.000Z`);
    if (Number.isNaN(expiry.getTime())) throw new MovementError("Fecha de vencimiento inválida.");
    if (expiry <= getBoliviaDateStartUtc()) throw new MovementError("No se puede ingresar un lote ya vencido.");

    const number = input.lotNumber.trim().toUpperCase();
    const existing = (await readLots(tx, input.productId, input.branchId)).find(
      (lot) => lot.numeroLote.trim().toUpperCase() === number,
    );
    if (existing) {
      if (existing.fechaVencimiento && existing.fechaVencimiento.toISOString().slice(0, 10) !== input.expiry) {
        throw new MovementError("El número de lote ya existe con otra fecha de vencimiento.");
      }
      if (existing.estado === "DESCARTADO") throw new MovementError("El lote está descartado.");
      await addToLot(tx, existing, amount);
      lotId = existing.id;
    } else {
      const created = await tx.lote.create({
        data: {
          idProducto: input.productId,
          sucursalId: input.branchId,
          numeroLote: input.lotNumber.trim(),
          fechaVencimiento: expiry,
          cantidadInicial: amount,
          stockLotes: { create: { cantidad: amount } },
        },
        select: { id: true },
      });
      lotId = created.id;
    }
  }

  const { before, after } = await addToStock(tx, input.productId, input.branchId, amount);
  await tx.movimientoInventario.create({
    data: {
      tipo: "INGRESO",
      subtipo: "INGRESO_MANUAL",
      motivo: input.reason,
      idProducto: input.productId,
      cantidad: amount,
      stockAnterior: before,
      stockPosterior: after,
      costoUnitario: product.precioCompra,
      documentoReferencia: input.document,
      observacion: input.note,
      idUsuario: input.userId,
      idLote: lotId,
      numeroLote: input.lotNumber?.trim() || null,
      fechaVencimientoLote: expiry,
      sucursalId: input.branchId,
      fechaDocumento: input.date,
      tipoCambio: input.exchange,
    },
  });
}

type OutflowInput = {
  productId: number;
  branchId: number;
  userId: number;
  quantity: number;
  reason: string;
  documentType: string | null;
  lotId: number | null;
  noLot: boolean;
  document: string | null;
  note: string | null;
  movementId: number | null;
  /** Precio de compra escrito en la salida; sin él vale el del producto. */
  unitCost: number | null;
  date: Date | null;
  exchange: number | null;
  salePrice: number | null;
  /** Columnas «T.Compra» y «T.Venta», tal como se escribieron. */
  unitCostConverted: number | null;
  salePriceConverted: number | null;
};

export async function registerOutflow(tx: Tx, input: OutflowInput) {
  const amount = new Prisma.Decimal(input.quantity);
  const discarding = input.reason === "descarte" || input.reason === "merma";
  const today = getBoliviaDateStartUtc();

  // Al editar se conserva el saldo que había cuando se registró, para no alterar el kardex.
  let originalStock: Prisma.Decimal | null = null;

  // Edición (solo dentro de las 24 h): primero se devuelve lo que salió.
  if (input.movementId) {
    const previous = await tx.movimientoInventario.findFirst({
      where: { id: input.movementId, tipo: "SALIDA", sucursalId: input.branchId, idProducto: input.productId },
    });
    if (!previous) throw new MovementError("Movimiento anterior no encontrado", 404);
    if (previous.subtipo !== "SALIDA_MANUAL") {
      throw new MovementError("Solo se pueden editar salidas registradas manualmente.", 409);
    }
    const hours = Math.floor((Date.now() - previous.createdAt.getTime()) / 3_600_000);
    if (hours >= 24) {
      throw new MovementError(
        `Esta salida no puede editarse. Han pasado más de 24 horas desde su creación (${hours}h).`,
        409,
      );
    }
    // Si salió sin lote, se devuelve sin lote y vuelve a salir de ahí (salvo que ahora se elija uno).
    if (!previous.idLote && !input.lotId) input = { ...input, noLot: true };
    const previousLot = previous.idLote
      ? (await readLots(tx, input.productId, input.branchId)).find((lot) => lot.id === previous.idLote)
      : undefined;
    if (previousLot) await addToLot(tx, previousLot, new Prisma.Decimal(previous.cantidad));
    await addToStock(tx, input.productId, input.branchId, new Prisma.Decimal(previous.cantidad));
    originalStock = previous.stockAnterior;
  }

  const stock = await readStock(tx, input.productId, input.branchId);
  if (stock.total.lt(amount)) throw new MovementError("Stock disponible insuficiente.");
  const lots = await readLots(tx, input.productId, input.branchId);
  const withoutLot = stock.total.minus(lots.reduce((sum, lot) => sum.plus(lot.disponible), zero()));
  const expired = (lot: Lot) => lot.fechaVencimiento !== null && lot.fechaVencimiento <= today;

  const portions: { lot: Lot | null; quantity: Prisma.Decimal }[] = [];
  if (input.lotId) {
    const lot = lots.find((item) => item.id === input.lotId);
    if (!lot || lot.disponible.lt(amount)) throw new MovementError("Existencia insuficiente en el lote.");
    if (expired(lot) && !discarding) throw new MovementError("El lote está vencido; solo puede descartarse.");
    portions.push({ lot, quantity: amount });
  } else if (input.noLot) {
    if (withoutLot.lt(amount)) {
      throw new MovementError(`Stock SIN LOTE insuficiente. Disponible: ${withoutLot}, solicitado: ${amount}`);
    }
    portions.push({ lot: null, quantity: amount });
  } else {
    let remaining = amount;
    for (const lot of lots) {
      if (remaining.lte(0)) break;
      if (lot.disponible.lte(0)) continue;
      if (!discarding && (lot.estado !== "ACTIVO" || expired(lot))) continue;
      const quantity = min(lot.disponible, remaining);
      portions.push({ lot, quantity });
      remaining = remaining.minus(quantity);
    }
    if (remaining.gt(0)) {
      if (withoutLot.lt(remaining)) throw new MovementError("Stock disponible insuficiente.");
      portions.push({ lot: null, quantity: remaining });
    }
  }

  const product = await tx.producto.findUnique({
    where: { id: input.productId },
    select: { precioCompra: true },
  });
  let current = originalStock ?? stock.total;
  let reuse = input.movementId;
  for (const portion of portions) {
    if (portion.lot) await takeFromLot(tx, portion.lot, portion.quantity);
    await takeFromStock(tx, input.productId, input.branchId, portion.quantity);
    const next = current.minus(portion.quantity);
    const data = {
      tipo: "SALIDA",
      subtipo: "SALIDA_MANUAL",
      motivo: input.reason,
      tipoDocumento: input.documentType,
      idProducto: input.productId,
      cantidad: portion.quantity,
      stockAnterior: current,
      stockPosterior: next,
      costoUnitario: input.unitCost ?? product?.precioCompra ?? null,
      documentoReferencia: input.document,
      observacion: input.note,
      idUsuario: input.userId,
      idLote: portion.lot?.id ?? null,
      numeroLote: portion.lot?.numeroLote ?? null,
      fechaVencimientoLote: portion.lot?.fechaVencimiento ?? null,
      sucursalId: input.branchId,
      fechaDocumento: input.date,
      tipoCambio: input.exchange,
      precioVenta: input.salePrice,
      precioCompraTc: input.unitCostConverted,
      precioVentaTc: input.salePriceConverted,
    };
    if (reuse) {
      await tx.movimientoInventario.update({ where: { id: reuse }, data });
      reuse = null;
    } else {
      await tx.movimientoInventario.create({ data });
    }
    current = next;
  }
}

/** Descarte completo de un lote (botón "Descartar" de Control de lotes). */
export async function discardLot(
  tx: Tx,
  input: { lotId: number; branchIds: number[]; userId: number; note: string },
) {
  const found = await tx.lote.findFirst({
    where: { id: input.lotId, sucursalId: { in: input.branchIds } },
    select: { idProducto: true, sucursalId: true },
  });
  if (!found || found.sucursalId === null) throw new MovementError("Lote no encontrado.", 404);
  const lot = (await readLots(tx, found.idProducto, found.sucursalId)).find((item) => item.id === input.lotId);
  if (!lot || lot.disponible.lte(0)) throw new MovementError("El lote no tiene existencia para descartar.");

  const { before, after } = await takeFromStock(tx, found.idProducto, found.sucursalId, lot.disponible);
  await takeFromLot(tx, lot, lot.disponible);
  await tx.lote.update({ where: { id: lot.id }, data: { estado: "DESCARTADO" } });
  await tx.movimientoInventario.create({
    data: {
      tipo: "SALIDA",
      subtipo: "DESCARTE",
      motivo: "descarte",
      tipoDocumento: "Vencimiento",
      idProducto: found.idProducto,
      cantidad: lot.disponible,
      stockAnterior: before,
      stockPosterior: after,
      observacion: input.note,
      idUsuario: input.userId,
      idLote: lot.id,
      numeroLote: lot.numeroLote,
      fechaVencimientoLote: lot.fechaVencimiento,
      sucursalId: found.sucursalId,
    },
  });
}
