import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";
import { getBoliviaDateStartUtc, findLotsByNumber, decrementBranchLotStocks, findBranchLotStocks } from "@/lib/inventory-lots";
import { conflictMessage, isTransactionConflict, runInventoryTransaction } from "@/lib/inventory-transaction";
import { fechaDelEnvio, sinDuplicar } from "@/lib/offline/servidor";

class InventoryAdjustmentError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "InventoryAdjustmentError";
  }
}

type InventoryAdjustmentInput = {
  branchId: number;
  productId: number;
  countedQuantity: number;
  // Existencia que la persona veía al contar.
  expectedQuantity: number;
  reason: string;
};

function isInventoryAdjustmentInput(value: unknown): value is InventoryAdjustmentInput {
  if (!value || typeof value !== "object") return false;
  return (
    "branchId" in value &&
    typeof value.branchId === "number" &&
    Number.isSafeInteger(value.branchId) &&
    value.branchId > 0 &&
    "productId" in value &&
    typeof value.productId === "number" &&
    Number.isSafeInteger(value.productId) &&
    value.productId > 0 &&
    "countedQuantity" in value &&
    typeof value.countedQuantity === "number" &&
    Number.isFinite(value.countedQuantity) &&
    value.countedQuantity >= 0 &&
    value.countedQuantity <= 1_000_000 &&
    Math.round(value.countedQuantity * 1_000) / 1_000 === value.countedQuantity &&
    "expectedQuantity" in value &&
    typeof value.expectedQuantity === "number" &&
    Number.isFinite(value.expectedQuantity) &&
    "reason" in value &&
    typeof value.reason === "string" &&
    value.reason.trim().length >= 3 &&
    value.reason.trim().length <= 300
  );
}

export async function GET(request: Request) {
  const access = await requirePermission("inventario_lotes", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const { userId } = access;
  const movementType = new URL(request.url).searchParams.get("tipo");
  if (movementType && movementType !== "INGRESO" && movementType !== "SALIDA") {
    return NextResponse.json({ error: "Tipo de movimiento inválido." }, { status: 400 });
  }

  const branchAccess = await getBranchAccess(userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  const requestedBranch = Number(new URL(request.url).searchParams.get("branchId"));
  const selectedBranchId =
    Number.isSafeInteger(requestedBranch) &&
    branches.some((branch) => branch.id === requestedBranch)
      ? requestedBranch
      : branches[0]?.id;
  const rawBranch = new URL(request.url).searchParams.get("branchId");
  const all = rawBranch === "todas" || (rawBranch === null && branchAccess.consolidated);
  const scope = all ? { in: branchAccess.branchIds } : selectedBranchId;

  if (!selectedBranchId) {
    return NextResponse.json({ branches, products: [], movements: [], selectedBranchId: null });
  }

  const [products, movements] = await Promise.all([
    prisma.producto.findMany({
      where: { estado: "ACTIVO", controlInventario: true },
      orderBy: { nombre: "asc" },
      select: {
        id: true,
        codigo: true,
        codigoBarras: true,
        nombre: true,
        ubicacion: true,
        precioVenta: true,
        precioCompra: true,
        cantMinInventario: true,
        cantMinPedido: true,
        subcategoria: {
          select: { nombre: true, categoria: { select: { nombre: true } } },
        },
        categoria: { select: { nombre: true } },
        stock: {
          where: { sucursalId: scope },
          select: { cantidadDisponible: true },
        },
      },
    }),
    prisma.movimientoInventario.findMany({
      where: {
        sucursalId: scope,
        ...(movementType ? { tipo: movementType } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        tipo: true,
        subtipo: true,
        motivo: true,
        cantidad: true,
        stockAnterior: true,
        stockPosterior: true,
        createdAt: true,
        producto: { select: { id: true, nombre: true } },
      },
    }),
  ]);

  return NextResponse.json({
    branches,
    selectedBranchId: all && branchAccess.consolidated ? "todas" : selectedBranchId,
    products: products.map((product) => ({
      ...product,
      precioVenta: Number(product.precioVenta),
      minimo: product.cantMinInventario ?? 0,
      cantidadPedido: product.cantMinPedido ?? product.cantMinInventario ?? 0,
      precioCompra: Number(product.precioCompra),
      disponible: product.stock.reduce(
        (total, stock) => total + Number(stock.cantidadDisponible),
        0,
      ),
      stock: undefined,
    })),
    movements: movements.map((movement) => ({
      ...movement,
      cantidad: Number(movement.cantidad),
      stockAnterior: movement.stockAnterior === null ? null : Number(movement.stockAnterior),
      stockPosterior: movement.stockPosterior === null ? null : Number(movement.stockPosterior),
    })),
  });
}

async function registrar(request: Request) {
  const access = await requirePermission("inventario", "CREAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!isInventoryAdjustmentInput(body)) {
    return NextResponse.json({ error: "Sucursal, producto, existencia y motivo son obligatorios." }, { status: 400 });
  }

  const { branchId, productId, countedQuantity, expectedQuantity, reason } = body;
  // Si el conteo sube la existencia, lo que sobra entra a un lote: no se crea stock sin lote.
  const extra = body as { numeroLote?: unknown; vencimiento?: unknown };
  const lotNumber = typeof extra.numeroLote === "string" ? extra.numeroLote.trim().slice(0, 100) : "";
  const lotExpiry = typeof extra.vencimiento === "string" ? extra.vencimiento : "";
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  try {
    const adjustment = await runInventoryTransaction(
      async (transaction) => {
        const [user, branch, product] = await Promise.all([
          transaction.usuario.findFirst({
            where: { id: access.userId, estado: "ACTIVO" },
            select: { id: true },
          }),
          transaction.sucursal.findFirst({
            where: { id: branchId, estado: 1 },
            select: { id: true },
          }),
          transaction.producto.findFirst({
            where: { id: productId, estado: "ACTIVO", controlInventario: true },
            select: { id: true, nombre: true },
          }),
        ]);
        if (!user) throw new InventoryAdjustmentError("El usuario ya no está activo.", 401);
        if (!branchAccess.branchIds.includes(branchId) || !branch) {
          throw new InventoryAdjustmentError("No tienes acceso a esta sucursal.", 403);
        }
        if (!product) {
          throw new InventoryAdjustmentError("El producto no está activo o no controla inventario.", 404);
        }

        const stocks = await transaction.stock.findMany({
          where: { idProducto: product.id, sucursalId: branchId },
          orderBy: { id: "asc" },
          select: { id: true, cantidadDisponible: true },
        });
        const previous = stocks.reduce(
          (total, stock) => total.plus(stock.cantidadDisponible),
          new Prisma.Decimal(0),
        );
        if (!previous.equals(new Prisma.Decimal(expectedQuantity.toFixed(3)))) {
          throw new InventoryAdjustmentError(
            `La existencia de ${product.nombre} cambió mientras contabas: ahora hay ${Number(previous).toLocaleString("es-BO")}. Revisa el conteo y vuelve a guardar.`,
            409,
          );
        }
        const counted = new Prisma.Decimal(countedQuantity.toFixed(3));
        const difference = counted.minus(previous).abs();
        const adjustmentParts: Array<{
          idLote: number | null;
          numeroLote: string | null;
          fechaVencimiento: Date | null;
          cantidad: Prisma.Decimal;
        }> = [];
        if (counted.lt(previous)) {
          const trackedLots = await findBranchLotStocks(
            transaction,
            product.id,
            branchId,
          );
          const trackedQuantity = trackedLots.reduce(
            (total, lot) => total.plus(lot.cantidad),
            new Prisma.Decimal(0),
          );
          if (trackedQuantity.gt(previous)) {
            throw new InventoryAdjustmentError(
              "Las cantidades por lote ya superan la existencia registrada. Revisa los lotes antes del ajuste.",
              409,
            );
          }
          const untrackedAvailable = previous.minus(trackedQuantity);
          const untrackedReduction = difference.lt(untrackedAvailable)
            ? difference
            : untrackedAvailable;
          const lotReduction = difference.minus(untrackedReduction);
          if (untrackedReduction.gt(0)) {
            adjustmentParts.push({
              idLote: null,
              numeroLote: null,
              fechaVencimiento: null,
              cantidad: untrackedReduction,
            });
          }
          if (lotReduction.gt(0)) {
            const { portions, remaining } = await decrementBranchLotStocks(
              transaction,
              trackedLots,
              lotReduction,
              { includeExpired: true },
            );
            if (remaining.gt(0)) {
              throw new InventoryAdjustmentError(
                "No se pudo cuadrar la existencia con las cantidades registradas por lote.",
                409,
              );
            }
            adjustmentParts.push(...portions);
          }
        } else if (counted.gt(previous)) {
          const expiry = /^\d{4}-\d{2}-\d{2}$/.test(lotExpiry) ? new Date(`${lotExpiry}T00:00:00.000Z`) : null;
          if (!lotNumber || !expiry || Number.isNaN(expiry.getTime())) {
            throw new InventoryAdjustmentError("Para sumar existencia indique el número de lote y la fecha de vencimiento.", 422);
          }
          if (expiry <= getBoliviaDateStartUtc()) {
            throw new InventoryAdjustmentError("No se puede ingresar un lote ya vencido.", 422);
          }
          const [existing] = await findLotsByNumber(transaction, product.id, branchId, lotNumber);
          if (existing?.estado === "DESCARTADO") {
            throw new InventoryAdjustmentError("El lote está descartado.", 422);
          }
          if (existing?.fechaVencimiento && existing.fechaVencimiento.toISOString().slice(0, 10) !== lotExpiry) {
            throw new InventoryAdjustmentError("El número de lote ya existe con otra fecha de vencimiento.", 422);
          }
          const lot = existing ?? await transaction.lote.create({
            data: { idProducto: product.id, sucursalId: branchId, numeroLote: lotNumber, fechaVencimiento: expiry, cantidadInicial: difference },
          });
          const lotStock = await transaction.stockLote.findFirst({ where: { idLote: lot.id }, orderBy: { id: "asc" }, select: { id: true } });
          if (lotStock) {
            await transaction.stockLote.update({ where: { id: lotStock.id }, data: { cantidad: { increment: difference } } });
          } else {
            await transaction.stockLote.create({ data: { idLote: lot.id, cantidad: difference } });
          }
          adjustmentParts.push({
            idLote: lot.id,
            numeroLote: lot.numeroLote,
            fechaVencimiento: lot.fechaVencimiento ?? expiry,
            cantidad: difference,
          });
        }

        if (stocks.length > 0) {
          await transaction.stock.update({
            where: { id: stocks[0].id },
            data: { stockTotal: counted, cantidadDisponible: counted },
          });
          if (stocks.length > 1) {
            await transaction.stock.updateMany({
              where: { id: { in: stocks.slice(1).map((stock) => stock.id) } },
              data: { stockTotal: 0, cantidadDisponible: 0 },
            });
          }
        } else {
          await transaction.stock.create({
            data: {
              idProducto: product.id,
              sucursalId: branchId,
              stockTotal: counted,
              cantidadDisponible: counted,
            },
          });
        }

        if (adjustmentParts.length === 0) {
          adjustmentParts.push({
            idLote: null,
            numeroLote: null,
            fechaVencimiento: null,
            cantidad: new Prisma.Decimal(0),
          });
        }
        let movementStock = new Prisma.Decimal(previous);
        const isDecrease = counted.lt(previous);
        for (const part of adjustmentParts) {
          const next = isDecrease
            ? movementStock.minus(part.cantidad)
            : movementStock.plus(part.cantidad);
          await transaction.movimientoInventario.create({
            data: {
              tipo: "AJUSTE",
              subtipo: "CONTEO_FISICO",
              motivo: reason.trim(),
              observacion: reason.trim(),
              idProducto: product.id,
              cantidad: part.cantidad,
              stockAnterior: movementStock,
              stockPosterior: next,
              idUsuario: access.userId,
              idLote: part.idLote,
              numeroLote: part.numeroLote,
              fechaVencimientoLote: part.fechaVencimiento,
              sucursalId: branchId,
              createdAt: fechaDelEnvio(request),
            },
          });
          movementStock = next;
        }

        return {
          productId: product.id,
          productName: product.nombre,
          previous: Number(previous),
          counted: Number(counted),
          difference: Number(difference),
        };
      },
    );
    return NextResponse.json({ adjustment });
  } catch (error) {
    if (error instanceof InventoryAdjustmentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (isTransactionConflict(error)) return NextResponse.json({ error: conflictMessage }, { status: 409 });
    throw error;
  }
}

export const POST = sinDuplicar(registrar);
