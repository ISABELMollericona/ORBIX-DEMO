import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { Prisma } from "@prisma/client";
import { createMappedJournalEntry } from "@/lib/accounting";

class PurchaseMutationError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requirePermission("compras", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const { id: idValue } = await context.params;
  const id = Number(idValue);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Compra inválida." }, { status: 400 });
  }

  const memberships = await prisma.sucursalUsuario.findMany({
    where: { usuarioId: access.userId, sucursal: { estado: 1 } },
    select: { sucursalId: true },
  });
  const branchIds = memberships.map(({ sucursalId }) => sucursalId);

  const purchase = await prisma.compra.findFirst({
    where: { id, sucursalId: { in: branchIds } },
    include: {
      proveedor: { select: { id: true, nombreFiscal: true, numeroDocumento: true } },
      sucursal: { select: { id: true, nombre: true } },
      detalles: {
        orderBy: { id: "asc" },
        include: {
          producto: { select: { id: true, codigo: true, nombre: true } },
          lote: { select: { id: true, numeroLote: true, fechaVencimiento: true } },
        },
      },
    },
  });
  if (!purchase) return NextResponse.json({ error: "Compra no encontrada." }, { status: 404 });

  const canEdit =
    purchase.estado.toUpperCase() === "ACTIVA" &&
    (purchase.createdAt.getTime() >= Date.now() - 24 * 60 * 60 * 1000);

  return NextResponse.json({
    purchase: {
      ...purchase,
      importeTotal: Number(purchase.importeTotal),
      descuento: Number(purchase.descuento),
      giftCard: Number(purchase.giftCard),
      totalPagar: Number(purchase.totalPagar),
      totalPagado: Number(purchase.totalPagado),
      totalSaldo: Number(purchase.totalSaldo),
      subTotal: Number(purchase.subTotal),
      canEdit,
      detalles: purchase.detalles.map((detail) => ({
        id: detail.id,
        quantity: detail.cantidad,
        unitCost: Number(detail.precioUnitario),
        product: detail.producto,
        lote: detail.lote
          ? {
              id: detail.lote.id,
              number: detail.lote.numeroLote,
              expiryDate: detail.lote.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
            }
          : null,
      })),
    },
  });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requirePermission("compras", "EDITAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const { id: idValue } = await context.params;
  const id = Number(idValue);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Compra inválida." }, { status: 400 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("items" in body) || !Array.isArray(body.items)) {
    return NextResponse.json({ error: "Completa los productos de la compra." }, { status: 400 });
  }
  if (body.items.length === 0 || body.items.length > 100) {
    return NextResponse.json({ error: "La lista de productos no es válida." }, { status: 400 });
  }

  type EditLine = { productId: number; quantity: number; unitCost: number; lots: Array<{ number: string; expiryDate: string; quantity: number }> };
  const lines: EditLine[] = [];
  for (const item of body.items) {
    if (!item || typeof item !== "object" || !("productId" in item) || !("quantity" in item) || !("unitCost" in item)) {
      return NextResponse.json({ error: "Hay una línea de producto inválida." }, { status: 400 });
    }
    if (
      typeof item.productId !== "number" || !Number.isSafeInteger(item.productId) || item.productId <= 0 ||
      typeof item.quantity !== "number" || !Number.isSafeInteger(item.quantity) || item.quantity <= 0 ||
      typeof item.unitCost !== "number" || !Number.isFinite(item.unitCost) || item.unitCost <= 0
    ) {
      return NextResponse.json({ error: "Hay una cantidad o costo inválido." }, { status: 400 });
    }
    const lots = "lots" in item ? item.lots : [];
    if (!Array.isArray(lots) || lots.length === 0) {
      return NextResponse.json({ error: "Cada producto debe conservar número y vencimiento de lote." }, { status: 400 });
    }
    let lotQuantity = 0;
    const normalizedLots: EditLine["lots"] = [];
    for (const lot of lots) {
      if (!lot || typeof lot !== "object" || !("number" in lot) || !("expiryDate" in lot) || !("quantity" in lot) ||
          typeof lot.number !== "string" || typeof lot.expiryDate !== "string" || typeof lot.quantity !== "number" ||
          !lot.number.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(lot.expiryDate) ||
          !Number.isSafeInteger(lot.quantity) || lot.quantity <= 0) {
        return NextResponse.json({ error: "Hay un lote inválido." }, { status: 400 });
      }
      lotQuantity += lot.quantity;
      normalizedLots.push({ number: lot.number.trim().slice(0, 100), expiryDate: lot.expiryDate, quantity: lot.quantity });
    }
    if (lotQuantity !== item.quantity) {
      return NextResponse.json({ error: "Las cantidades por lote deben coincidir con las unidades." }, { status: 400 });
    }
    lines.push({ productId: item.productId, quantity: item.quantity, unitCost: item.unitCost, lots: normalizedLots });
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const purchase = await transaction.compra.findFirst({
        where: { id, sucursalId: { in: await transaction.sucursalUsuario.findMany({
          where: { usuarioId: access.userId, sucursal: { estado: 1 } },
          select: { sucursalId: true },
        }).then((rows) => rows.map((row) => row.sucursalId)) } },
        include: { detalles: { include: { lote: true } } },
      });
      if (!purchase) throw new PurchaseMutationError("Compra no encontrada.", 404);
      if (purchase.estado.toUpperCase() !== "ACTIVA") throw new PurchaseMutationError("La compra ya está anulada.", 409);
      if (purchase.createdAt.getTime() < Date.now() - 24 * 60 * 60 * 1000) {
        throw new PurchaseMutationError("Solo se pueden editar compras dentro de las primeras 24 horas.", 403);
      }

      for (const detail of purchase.detalles) {
        const quantity = new Prisma.Decimal(detail.cantidad);
        if (detail.idLote) {
          const lotStock = await transaction.stockLote.findFirst({ where: { idLote: detail.idLote } });
          if (!lotStock || lotStock.cantidad.lt(quantity)) {
            throw new PurchaseMutationError("El inventario original ya no permite revertir esta compra.", 409);
          }
          await transaction.stockLote.update({ where: { id: lotStock.id }, data: { cantidad: { decrement: quantity } } });
          await transaction.lote.update({
            where: { id: detail.idLote },
            data: { cantidadInicial: { decrement: quantity } },
          });
        }
        const stock = await transaction.stock.findFirst({
          where: { idProducto: detail.idProducto, sucursalId: purchase.sucursalId },
        });
        if (!stock || stock.cantidadDisponible.lt(quantity) || stock.stockTotal.lt(quantity)) {
          throw new PurchaseMutationError("No hay stock suficiente para revertir una línea original.", 409);
        }
        await transaction.stock.update({
          where: { id: stock.id },
          data: { cantidadDisponible: { decrement: quantity }, stockTotal: { decrement: quantity } },
        });
        await transaction.movimientoInventario.create({
          data: {
            tipo: "AJUSTE",
            subtipo: "EDICION_COMPRA",
            motivo: "Reversión por edición de compra",
            tipoDocumento: "COMPRA",
            idProducto: detail.idProducto,
            cantidad: quantity,
            stockAnterior: stock.cantidadDisponible,
            stockPosterior: stock.cantidadDisponible.minus(quantity),
            costoUnitario: detail.precioUnitario,
            documentoReferencia: `Compra #${purchase.id}`,
            idUsuario: access.userId,
            idLote: detail.idLote,
            sucursalId: purchase.sucursalId,
          },
        });
      }

      await transaction.detalleCompra.deleteMany({ where: { idCompra: id } });

      let subtotalCents = 0;
      for (const line of lines) {
        subtotalCents += Math.round(line.unitCost * 100) * line.quantity;
      }
      const discount = "discount" in body && typeof body.discount === "number" ? body.discount : 0;
      const giftCard = "giftCard" in body && typeof body.giftCard === "number" ? body.giftCard : 0;
      if (discount < 0 || giftCard < 0) throw new PurchaseMutationError("El descuento y la gift card no pueden ser negativos.", 400);
      const discountCents = Math.round(discount * 100);
      const giftCardCents = Math.round(giftCard * 100);
      const payableCents = Math.max(0, subtotalCents - discountCents - giftCardCents);
      if (payableCents <= 0) throw new PurchaseMutationError("El total a pagar debe ser mayor a cero.", 400);

      for (const line of lines) {
        const product = await transaction.producto.findFirst({ where: { id: line.productId, estado: "ACTIVO" } });
        if (!product) throw new PurchaseMutationError("Uno o más productos ya no están disponibles.", 409);
        for (const lot of line.lots) {
          let purchaseLot = await transaction.lote.findFirst({
            where: { idProducto: line.productId, sucursalId: purchase.sucursalId, numeroLote: lot.number },
          });
          const expiry = new Date(`${lot.expiryDate}T12:00:00.000Z`);
          if (purchaseLot && purchaseLot.fechaVencimiento?.toISOString().slice(0, 10) !== lot.expiryDate) {
            throw new PurchaseMutationError("El número de lote ya está registrado con otra fecha.", 409);
          }
          if (!purchaseLot) {
            purchaseLot = await transaction.lote.create({
              data: {
                idProducto: line.productId,
                sucursalId: purchase.sucursalId,
                idProveedor: purchase.idProveedor,
                numeroLote: lot.number,
                fechaVencimiento: expiry,
                cantidadInicial: new Prisma.Decimal(lot.quantity),
                estado: "ACTIVO",
              },
            });
          } else {
            purchaseLot = await transaction.lote.update({
              where: { id: purchaseLot.id },
              data: { cantidadInicial: { increment: new Prisma.Decimal(lot.quantity) } },
            });
          }
          const lotStock = await transaction.stockLote.findFirst({ where: { idLote: purchaseLot.id } });
          if (lotStock) {
            await transaction.stockLote.update({ where: { id: lotStock.id }, data: { cantidad: { increment: new Prisma.Decimal(lot.quantity) } } });
          } else {
            await transaction.stockLote.create({ data: { idLote: purchaseLot.id, cantidad: new Prisma.Decimal(lot.quantity) } });
          }
          await transaction.detalleCompra.create({
            data: {
              idCompra: id,
              idProducto: line.productId,
              idLote: purchaseLot.id,
              cantidad: lot.quantity,
              precioUnitario: new Prisma.Decimal(line.unitCost.toFixed(2)),
              precioTotal: new Prisma.Decimal((lot.quantity * line.unitCost).toFixed(2)),
            },
          });

          const stock = await transaction.stock.findFirst({
            where: { idProducto: line.productId, sucursalId: purchase.sucursalId },
          });
          const before = stock ? new Prisma.Decimal(stock.cantidadDisponible) : new Prisma.Decimal(0);
          if (stock) {
            await transaction.stock.update({
              where: { id: stock.id },
              data: { cantidadDisponible: { increment: new Prisma.Decimal(lot.quantity) }, stockTotal: { increment: new Prisma.Decimal(lot.quantity) } },
            });
          } else {
            await transaction.stock.create({
              data: { idProducto: line.productId, sucursalId: purchase.sucursalId, cantidadDisponible: new Prisma.Decimal(lot.quantity), stockTotal: new Prisma.Decimal(lot.quantity) },
            });
          }
          await transaction.movimientoInventario.create({
            data: {
              tipo: "INGRESO",
              subtipo: "EDICION_COMPRA",
              motivo: "Ingreso por edición de compra",
              tipoDocumento: "COMPRA",
              idProducto: line.productId,
              cantidad: new Prisma.Decimal(lot.quantity),
              stockAnterior: before,
              stockPosterior: before.plus(new Prisma.Decimal(lot.quantity)),
              costoUnitario: new Prisma.Decimal(line.unitCost.toFixed(2)),
              documentoReferencia: `Compra #${purchase.id}`,
              idUsuario: access.userId,
              idLote: purchaseLot.id,
              sucursalId: purchase.sucursalId,
            },
          });
        }
      }

      const total = new Prisma.Decimal((payableCents / 100).toFixed(2));
      const subtotal = new Prisma.Decimal((subtotalCents / 100).toFixed(2));
      let editedSupplierId = purchase.idProveedor;
      let editedSupplierName = purchase.razonSocial;
      let editedSupplierDocument = purchase.nitProveedor;
      if ("supplierId" in body && typeof body.supplierId === "number") {
        const supplier = await transaction.proveedor.findFirst({
          where: { id: body.supplierId, estado: "ACTIVO" },
          select: { id: true, nombreFiscal: true, numeroDocumento: true },
        });
        if (!supplier) throw new PurchaseMutationError("El proveedor no está activo.", 404);
        editedSupplierId = supplier.id;
        editedSupplierName = supplier.nombreFiscal;
        editedSupplierDocument = supplier.numeroDocumento;
      }
      await transaction.compra.update({
        where: { id },
        data: {
          idProveedor: editedSupplierId,
          razonSocial: editedSupplierName,
          nitProveedor: editedSupplierDocument,
          nroFactura: "invoiceNumber" in body && typeof body.invoiceNumber === "string" ? body.invoiceNumber.trim().slice(0, 100) || null : purchase.nroFactura,
          fechaFactura: "invoiceDate" in body && typeof body.invoiceDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.invoiceDate) ? new Date(`${body.invoiceDate}T12:00:00.000Z`) : purchase.fechaFactura,
          codigoAutorizacion: "authorizationCode" in body && typeof body.authorizationCode === "string" ? body.authorizationCode.trim().slice(0, 100) || null : purchase.codigoAutorizacion,
          nroDuiDim: "customsDocument" in body && typeof body.customsDocument === "string" ? body.customsDocument.trim().slice(0, 100) || "0" : purchase.nroDuiDim,
          glosa: "observation" in body && typeof body.observation === "string" ? body.observation.trim().slice(0, 500) || null : purchase.glosa,
          codigoControl: "controlCode" in body && typeof body.controlCode === "string" ? body.controlCode.trim().slice(0, 100) || "0" : purchase.codigoControl,
          importeTotal: subtotal,
          subTotal: subtotal,
          descuento: new Prisma.Decimal((discountCents / 100).toFixed(2)),
          giftCard: new Prisma.Decimal((giftCardCents / 100).toFixed(2)),
          totalPagar: total,
          totalSaldo: total,
        },
      });
      await transaction.cuentasPorPagar.updateMany({
        where: { idCompra: id },
        data: { monto: total, saldo: total, estado: "PENDIENTE" },
      });
      await transaction.libroDiario.updateMany({
        where: { referencia: `COMPRA#${id}`, estado: { not: "ANULADO" } },
        data: { estado: "ANULADO" },
      });
      await createMappedJournalEntry(transaction, {
        date: new Date(),
        description: `Edición compra #${id}`,
        reference: `COMPRA#${id}`,
        lines: [
          { accountKey: "inventario", debit: total, credit: new Prisma.Decimal(0) },
          { accountKey: "cuentas_por_pagar", debit: new Prisma.Decimal(0), credit: total },
        ],
      });
      return { id, total: Number(total) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json({ purchase: result });
  } catch (error) {
    if (error instanceof PurchaseMutationError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requirePermission("compras", "ELIMINAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const { id: idValue } = await context.params;
  const id = Number(idValue);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Compra inválida." }, { status: 400 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  if (!body || typeof body !== "object" || !("confirm" in body) || body.confirm !== true) {
    return NextResponse.json({ error: "Debes confirmar la anulación." }, { status: 400 });
  }

  try {
    await prisma.$transaction(async (transaction) => {
      const memberships = await transaction.sucursalUsuario.findMany({
        where: { usuarioId: access.userId, sucursal: { estado: 1 } },
        select: { sucursalId: true },
      });
      const purchase = await transaction.compra.findFirst({
        where: { id, sucursalId: { in: memberships.map((row) => row.sucursalId) } },
        include: { detalles: true },
      });
      if (!purchase) throw new PurchaseMutationError("Compra no encontrada.", 404);
      if (purchase.estado.toUpperCase() !== "ACTIVA") throw new PurchaseMutationError("La compra ya está anulada.", 409);
      if (purchase.createdAt.getTime() < Date.now() - 24 * 60 * 60 * 1000) {
        throw new PurchaseMutationError("Solo se pueden anular compras dentro de las primeras 24 horas.", 403);
      }

      for (const detail of purchase.detalles) {
        const quantity = new Prisma.Decimal(detail.cantidad);
        if (detail.idLote) {
          const lotStock = await transaction.stockLote.findFirst({ where: { idLote: detail.idLote } });
          if (!lotStock || lotStock.cantidad.lt(quantity)) {
            throw new PurchaseMutationError("El lote ya no tiene existencias suficientes para revertir la compra.", 409);
          }
          await transaction.stockLote.update({ where: { id: lotStock.id }, data: { cantidad: { decrement: quantity } } });
        }
        const stock = await transaction.stock.findFirst({
          where: { idProducto: detail.idProducto, sucursalId: purchase.sucursalId },
        });
        if (!stock || stock.cantidadDisponible.lt(quantity) || stock.stockTotal.lt(quantity)) {
          throw new PurchaseMutationError("El stock ya no permite revertir la compra.", 409);
        }
        await transaction.stock.update({
          where: { id: stock.id },
          data: { cantidadDisponible: { decrement: quantity }, stockTotal: { decrement: quantity } },
        });
        await transaction.movimientoInventario.create({
          data: {
            tipo: "AJUSTE",
            subtipo: "ANULACION_COMPRA",
            motivo: "Anulación de compra",
            tipoDocumento: "COMPRA",
            idProducto: detail.idProducto,
            cantidad: quantity,
            stockAnterior: stock.cantidadDisponible,
            stockPosterior: stock.cantidadDisponible.minus(quantity),
            costoUnitario: detail.precioUnitario,
            documentoReferencia: `Compra #${purchase.id}`,
            idUsuario: access.userId,
            idLote: detail.idLote,
            sucursalId: purchase.sucursalId,
          },
        });
      }
      await transaction.compra.update({ where: { id }, data: { estado: "ANULADA" } });
      await transaction.cuentasPorPagar.updateMany({
        where: { idCompra: id },
        data: { estado: "ANULADA", saldo: new Prisma.Decimal(0) },
      });
      await transaction.libroDiario.updateMany({
        where: { referencia: `COMPRA#${id}`, estado: { not: "ANULADO" } },
        data: { estado: "ANULADO" },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json({ success: true, purchaseId: id });
  } catch (error) {
    if (error instanceof PurchaseMutationError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
