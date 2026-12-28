import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { decrementBranchLotStocks, findBranchLotStocks } from "@/lib/inventory-lots";
import { conflictMessage, isTransactionConflict, runInventoryTransaction } from "@/lib/inventory-transaction";
import { fechaDelEnvio, sinDuplicar } from "@/lib/offline/servidor";

class TransferError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "TransferError";
  }
}

export async function GET() {
  const access = await requirePermission("traspasos", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branchIds = branchAccess.branchIds;
  const [products, transfers] = await Promise.all([
    prisma.producto.findMany({
      where: { estado: "ACTIVO", controlInventario: true },
      orderBy: { nombre: "asc" },
      select: {
        id: true,
        nombre: true,
        codigo: true,
        codigoBarras: true,
        granel: true,
        stock: { where: { sucursalId: branchAccess.selectedBranchId ?? -1 }, select: { cantidadDisponible: true } },
      },
    }),
    branchIds.length
      ? prisma.traspaso.findMany({
          where: {
            OR: [
              { sucursalOrigenId: { in: branchIds } },
              { sucursalDestinoId: { in: branchIds } },
            ],
          },
          orderBy: { createdAt: "desc" },
          take: 100,
          select: {
            id: true,
            codigo: true,
            estado: true,
            observacion: true,
            createdAt: true,
            sucursalOrigenId: true,
            sucursalDestinoId: true,
            sucursalOrigen: { select: { nombre: true } },
            sucursalDestino: { select: { nombre: true } },
            detalles: {
              select: {
                idProducto: true,
                cantidad: true,
                producto: { select: { nombre: true } },
              },
            },
          },
        })
      : Promise.resolve([]),
  ]);
  const branchNames = new Map(branchAccess.branches.map(({ id, nombre }) => [id, nombre]));

  return NextResponse.json({
    branches: branchAccess.branches,
    originId: branchAccess.selectedBranchId,
    products: products.map(({ stock, ...product }) => ({
      ...product,
      existencia: stock.reduce((total, row) => total + Number(row.cantidadDisponible), 0),
    })),
    transfers: transfers.map((transfer) => ({
      ...transfer,
      detalles: transfer.detalles.map((detail) => ({
        ...detail,
        cantidad: Number(detail.cantidad),
      })),
      puedeRecibir:
        transfer.estado === "EN_TRANSITO" && branchNames.has(transfer.sucursalDestinoId),
      puedeCancelar:
        transfer.estado === "EN_TRANSITO" && branchNames.has(transfer.sucursalOrigenId),
    })),
  });
}

async function registrar(request: Request) {
  const access = await requirePermission("traspasos", "CREAR");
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
  if (
    !body ||
    typeof body !== "object" ||
    !("originId" in body) ||
    typeof body.originId !== "number" ||
    !Number.isSafeInteger(body.originId) ||
    body.originId <= 0 ||
    !("destinationId" in body) ||
    typeof body.destinationId !== "number" ||
    !Number.isSafeInteger(body.destinationId) ||
    body.destinationId <= 0 ||
    body.originId === body.destinationId ||
    !("items" in body) ||
    !Array.isArray(body.items) ||
    body.items.length === 0 ||
    body.items.length > 100
  ) {
    return NextResponse.json({ error: "Selecciona dos sucursales distintas y al menos un producto." }, { status: 400 });
  }

  const quantities = new Map<number, number>();
  for (const item of body.items) {
    if (
      !item ||
      typeof item !== "object" ||
      !("productId" in item) ||
      !("quantity" in item) ||
      typeof item.productId !== "number" ||
      !Number.isSafeInteger(item.productId) ||
      item.productId <= 0 ||
      typeof item.quantity !== "number" ||
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0 ||
      item.quantity > 100_000 ||
      Math.round(item.quantity * 1_000) / 1_000 !== item.quantity
    ) {
      return NextResponse.json({ error: "Hay un producto o cantidad inválida." }, { status: 400 });
    }
    const quantity = (quantities.get(item.productId) ?? 0) + item.quantity;
    if (quantity > 100_000) {
      return NextResponse.json({ error: "La cantidad por producto supera el límite." }, { status: 400 });
    }
    quantities.set(item.productId, quantity);
  }
  const observation =
    "observation" in body && typeof body.observation === "string"
      ? body.observation.trim().slice(0, 500) || null
      : null;

  try {
    const transfer = await runInventoryTransaction(
      async (transaction) => {
        const [origin, destination, products] = await Promise.all([
          transaction.sucursal.findFirst({
            where: { id: body.originId as number, estado: 1 },
            select: { id: true },
          }),
          transaction.sucursal.findFirst({
            where: { id: body.destinationId as number, estado: 1 },
            select: { id: true, nombre: true },
          }),
          transaction.producto.findMany({
            where: { id: { in: Array.from(quantities.keys()) }, estado: "ACTIVO", controlInventario: true },
            select: { id: true, nombre: true, granel: true },
          }),
        ]);
        if (!branchAccess.branchIds.includes(body.originId as number) || !origin) {
          throw new TransferError("No tienes acceso a la sucursal de origen.", 403);
        }
        if (!destination) throw new TransferError("La sucursal de destino no está activa.", 400);
        if (products.length !== quantities.size) {
          throw new TransferError("Uno o más productos no controlan inventario o no están disponibles.", 409);
        }

        const originId = origin.id;
        const created = await transaction.traspaso.create({
          data: {
            sucursalOrigenId: origin.id,
            sucursalDestinoId: destination.id,
            estado: "EN_TRANSITO",
            observacion: observation,
            idUsuario: access.userId,
            createdAt: fechaDelEnvio(request),
            detalles: {
              create: products.map((product) => ({
                idProducto: product.id,
                cantidad: new Prisma.Decimal(quantities.get(product.id)!.toFixed(3)),
              })),
            },
          },
          select: { id: true },
        });
        const code = `TR-${String(created.id).padStart(6, "0")}`;
        await transaction.traspaso.update({
          where: { id: created.id },
          data: { codigo: code },
        });

        for (const product of products) {
          const amount = quantities.get(product.id)!;
          if (!product.granel && !Number.isInteger(amount)) {
            throw new TransferError(`${product.nombre} solo se traspasa en unidades enteras.`, 400);
          }
          const quantity = new Prisma.Decimal(amount.toFixed(3));
          const stock = await transaction.stock.findFirst({
            where: { idProducto: product.id, sucursalId: originId },
            select: { id: true, cantidadDisponible: true, stockTotal: true },
          });
          if (!stock) throw new TransferError(`No hay inventario de ${product.nombre} en el origen.`, 409);

          const trackedLots = await findBranchLotStocks(transaction, product.id, originId);
          const trackedQuantity = trackedLots.reduce(
            (total, lot) => total.plus(lot.cantidad),
            new Prisma.Decimal(0),
          );
          const previous = new Prisma.Decimal(stock.cantidadDisponible);
          if (quantity.gt(previous)) {
            throw new TransferError(`Inventario insuficiente para ${product.nombre} (hay ${previous.toString()}).`, 409);
          }
          if (trackedQuantity.gt(previous)) {
            throw new TransferError(
              `Las cantidades por lote de ${product.nombre} superan la existencia registrada.`,
              409,
            );
          }
          const untrackedAvailable = previous.minus(trackedQuantity);
          const untrackedUsed = quantity.lt(untrackedAvailable)
            ? quantity
            : untrackedAvailable;
          const lotDemand = quantity.minus(untrackedUsed);
          const { portions: lotPortions, remaining: lotRemaining } =
            lotDemand.gt(0)
              ? await decrementBranchLotStocks(
                  transaction,
                  trackedLots,
                  lotDemand,
                  { includeExpired: false },
                )
              : { portions: [], remaining: new Prisma.Decimal(0) };
          if (lotRemaining.gt(0)) {
            throw new TransferError(
              `No hay suficientes lotes vigentes de ${product.nombre} para completar el traspaso.`,
              409,
            );
          }

          const changed = await transaction.stock.updateMany({
            where: {
              id: stock.id,
              cantidadDisponible: { gte: quantity },
              stockTotal: { gte: quantity },
            },
            data: {
              cantidadDisponible: { decrement: quantity },
              stockTotal: { decrement: quantity },
            },
          });
          if (changed.count !== 1) throw new TransferError(`Inventario insuficiente para ${product.nombre}.`, 409);

          const movementParts = [
            ...(untrackedUsed.gt(0)
              ? [{ idLote: null, numeroLote: null, fechaVencimiento: null, cantidad: untrackedUsed }]
              : []),
            ...lotPortions,
          ];
          let movementStock = previous;
          for (const part of movementParts) {
            const next = movementStock.minus(part.cantidad);
            await transaction.movimientoInventario.create({
              data: {
                tipo: "SALIDA",
                subtipo: "TRASPASO_SALIDA",
                motivo: "Envío entre sucursales",
                tipoDocumento: "TRASPASO",
                idProducto: product.id,
                cantidad: part.cantidad,
                stockAnterior: movementStock,
                stockPosterior: next,
                documentoReferencia: `TRASPASO #${created.id}`,
                observacion: `En tránsito a ${destination.nombre}`,
                idUsuario: access.userId,
                idLote: part.idLote,
                numeroLote: part.numeroLote,
                fechaVencimientoLote: part.fechaVencimiento,
                sucursalId: originId,
                createdAt: fechaDelEnvio(request),
              },
            });
            movementStock = next;
          }
        }

        return { id: created.id, codigo: code };
      },
    );
    return NextResponse.json({ transfer }, { status: 201 });
  } catch (error) {
    if (error instanceof TransferError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (isTransactionConflict(error)) return NextResponse.json({ error: conflictMessage }, { status: 409 });
    throw error;
  }
}

export async function PATCH(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (
    !body ||
    typeof body !== "object" ||
    !("id" in body) ||
    typeof body.id !== "number" ||
    !Number.isSafeInteger(body.id) ||
    body.id <= 0 ||
    !("action" in body) ||
    (body.action !== "RECIBIR" && body.action !== "CANCELAR")
  ) {
    return NextResponse.json({ error: "Traspaso o acción inválidos." }, { status: 400 });
  }
  const action = body.action;
  const access = await requirePermission(
    "traspasos",
    action === "RECIBIR" ? "AUTORIZAR" : "ANULAR",
  );
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  try {
    await runInventoryTransaction(
      async (transaction) => {
        const transfer = await transaction.traspaso.findFirst({
          where: { id: body.id as number, estado: "EN_TRANSITO" },
          include: { detalles: true },
        });
        if (!transfer) throw new TransferError("El traspaso no existe o ya fue procesado.", 409);

        const targetBranchId =
          action === "RECIBIR" ? transfer.sucursalDestinoId : transfer.sucursalOrigenId;
        const branch = await transaction.sucursal.findUnique({
            where: { id: targetBranchId },
            select: { nombre: true },
          });
        if (!branchAccess.branchIds.includes(targetBranchId)) {
          throw new TransferError("No tienes acceso a la sucursal que debe procesar el traspaso.", 403);
        }
        if (!branch) throw new TransferError("La sucursal del traspaso ya no existe.", 409);

        const nextState = action === "RECIBIR" ? "RECIBIDO" : "CANCELADO";
        const reference = `TRASPASO #${transfer.id}`;
        for (const detail of transfer.detalles) {
          const quantity = new Prisma.Decimal(detail.cantidad);
          const outboundMovements = await transaction.movimientoInventario.findMany({
            where: {
              tipo: "SALIDA",
              subtipo: "TRASPASO_SALIDA",
              documentoReferencia: reference,
              idProducto: detail.idProducto,
              sucursalId: transfer.sucursalOrigenId,
            },
            orderBy: { id: "asc" },
            select: {
              idLote: true,
              numeroLote: true,
              fechaVencimientoLote: true,
              cantidad: true,
            },
          });
          const movedQuantity = outboundMovements.reduce(
            (total, movement) => total.plus(movement.cantidad),
            new Prisma.Decimal(0),
          );
          if (!movedQuantity.equals(quantity)) {
            throw new TransferError("El detalle de movimientos no coincide con la cantidad del traspaso.", 409);
          }

          const stock = await transaction.stock.findFirst({
            where: { idProducto: detail.idProducto, sucursalId: targetBranchId },
            select: { id: true, cantidadDisponible: true, stockTotal: true },
          });
          const previous = new Prisma.Decimal(stock?.cantidadDisponible ?? 0);

          if (stock) {
            await transaction.stock.update({
              where: { id: stock.id },
              data: {
                cantidadDisponible: { increment: quantity },
                stockTotal: { increment: quantity },
              },
            });
          } else {
            await transaction.stock.create({
              data: {
                idProducto: detail.idProducto,
                sucursalId: targetBranchId,
                cantidadDisponible: quantity,
                stockTotal: quantity,
              },
            });
          }

          let movementStock = previous;
          for (const movement of outboundMovements) {
            const amount = new Prisma.Decimal(movement.cantidad);
            let discardReturned = false;
            let targetLotId: number | null = null;
            let lotNumber: string | null = null;
            let expiryDate: Date | null = null;
            if (movement.idLote !== null) {
              const sourceLot = await transaction.lote.findUnique({
                where: { id: movement.idLote },
                select: {
                  id: true,
                  idProducto: true,
                  sucursalId: true,
                  idProveedor: true,
                  numeroLote: true,
                  fechaVencimiento: true,
                  estado: true,
                },
              });
              if (
                !sourceLot ||
                sourceLot.idProducto !== detail.idProducto ||
                sourceLot.sucursalId !== transfer.sucursalOrigenId
              ) {
                throw new TransferError("No se pudo verificar el lote enviado desde la sucursal de origen.", 409);
              }

              if (action === "RECIBIR") {
                const targetLots = await transaction.lote.findMany({
                  where: {
                    idProducto: detail.idProducto,
                    sucursalId: targetBranchId,
                    numeroLote: sourceLot.numeroLote,
                  },
                  orderBy: { id: "asc" },
                });
                if (
                  targetLots.some(
                    (lot) =>
                      lot.fechaVencimiento?.getTime() !==
                      sourceLot.fechaVencimiento?.getTime(),
                  )
                ) {
                  throw new TransferError("El número de lote ya existe en destino con otro vencimiento.", 409);
                }
                let targetLot = targetLots[0];
                if (targetLot?.estado === "DESCARTADO") {
                  throw new TransferError("El lote de destino está descartado.", 409);
                }
                if (targetLot) {
                  targetLot = await transaction.lote.update({
                    where: { id: targetLot.id },
                    data: {
                      cantidadInicial: { increment: amount },
                      estado: "ACTIVO",
                    },
                  });
                } else {
                  targetLot = await transaction.lote.create({
                    data: {
                      idProducto: detail.idProducto,
                      sucursalId: targetBranchId,
                      idProveedor: sourceLot.idProveedor,
                      numeroLote: sourceLot.numeroLote,
                      fechaVencimiento: sourceLot.fechaVencimiento,
                      cantidadInicial: amount,
                      estado: "ACTIVO",
                    },
                  });
                }

                const targetLotStock = await transaction.stockLote.findFirst({
                  where: { idLote: targetLot.id },
                  orderBy: { id: "asc" },
                  select: { id: true },
                });
                if (targetLotStock) {
                  await transaction.stockLote.update({
                    where: { id: targetLotStock.id },
                    data: { cantidad: { increment: amount } },
                  });
                } else {
                  await transaction.stockLote.create({
                    data: { idLote: targetLot.id, cantidad: amount },
                  });
                }
                targetLotId = targetLot.id;
                lotNumber = targetLot.numeroLote;
                expiryDate = targetLot.fechaVencimiento;
              } else {
                // Un lote descartado mientras viajaba no revive: lo que vuelve se da de baja.
                discardReturned = sourceLot.estado === "DESCARTADO";
                if (!discardReturned) {
                  const sourceLotStock = await transaction.stockLote.findFirst({
                    where: { idLote: sourceLot.id },
                    orderBy: { id: "asc" },
                    select: { id: true },
                  });
                  if (sourceLotStock) {
                    await transaction.stockLote.update({
                      where: { id: sourceLotStock.id },
                      data: { cantidad: { increment: amount } },
                    });
                  } else {
                    await transaction.stockLote.create({
                      data: { idLote: sourceLot.id, cantidad: amount },
                    });
                  }
                  await transaction.lote.update({
                    where: { id: sourceLot.id },
                    data: { estado: "ACTIVO" },
                  });
                }
                targetLotId = sourceLot.id;
                lotNumber = sourceLot.numeroLote;
                expiryDate = sourceLot.fechaVencimiento;
              }
            }

            const next = movementStock.plus(amount);
            await transaction.movimientoInventario.create({
              data: {
                tipo: "INGRESO",
                subtipo: action === "RECIBIR" ? "TRASPASO_ENTRADA" : "TRASPASO_CANCELADO",
                motivo: action === "RECIBIR" ? "Recepción entre sucursales" : "Retorno por cancelación de traspaso",
                tipoDocumento: "TRASPASO",
                idProducto: detail.idProducto,
                cantidad: amount,
                stockAnterior: movementStock,
                stockPosterior: next,
                documentoReferencia: reference,
                idUsuario: access.userId,
                idLote: targetLotId,
                numeroLote: lotNumber,
                fechaVencimientoLote: expiryDate,
                sucursalId: targetBranchId,
              },
            });
            movementStock = next;

            if (discardReturned) {
              await transaction.stock.updateMany({
                where: { idProducto: detail.idProducto, sucursalId: targetBranchId, cantidadDisponible: { gte: amount } },
                data: {
                  cantidadDisponible: { decrement: amount },
                  stockTotal: { decrement: amount },
                },
              });
              const afterDiscard = movementStock.minus(amount);
              await transaction.movimientoInventario.create({
                data: {
                  tipo: "SALIDA",
                  subtipo: "DESCARTE",
                  motivo: "descarte",
                  observacion: `Lote descartado: unidades devueltas por cancelar ${reference}`,
                  idProducto: detail.idProducto,
                  cantidad: amount,
                  stockAnterior: movementStock,
                  stockPosterior: afterDiscard,
                  idUsuario: access.userId,
                  idLote: targetLotId,
                  numeroLote: lotNumber,
                  fechaVencimientoLote: expiryDate,
                  sucursalId: targetBranchId,
                },
              });
              movementStock = afterDiscard;
            }
          }
        }

        const updated = await transaction.traspaso.updateMany({
          where: { id: transfer.id, estado: "EN_TRANSITO" },
          data: { estado: nextState },
        });
        if (updated.count !== 1) throw new TransferError("El traspaso ya fue procesado.", 409);
      },
    );
    return NextResponse.json({ ok: true, state: action === "RECIBIR" ? "RECIBIDO" : "CANCELADO" });
  } catch (error) {
    if (error instanceof TransferError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (isTransactionConflict(error)) return NextResponse.json({ error: conflictMessage }, { status: 409 });
    throw error;
  }
}

export const POST = sinDuplicar(registrar);
