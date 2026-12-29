import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { Prisma } from "@prisma/client";
import { createAutomaticJournalEntry, splitVat } from "@/lib/accounting";
import { resolvePurchaseSupplier } from "@/lib/purchase-supplier";
import { findLotsByNumber, getBoliviaDateStartUtc } from "@/lib/inventory-lots";
import { isComplete, receivedByOrder } from "@/app/api/pedidos/received";
import { conflictMessage, isTransactionConflict, runInventoryTransaction } from "@/lib/inventory-transaction";
import { duplicatePurchaseMessage, findDuplicatePurchase } from "@/lib/purchase-duplicate";
import crypto from "node:crypto";
import {
  confirmationCodeHash,
  generateConfirmationCode,
  sendConfirmationMail,
} from "@/lib/confirmation-mail";
import {
  amountToBobCents,
  isPurchaseCurrency,
  isValidPurchaseExchangeRate,
} from "@/lib/purchase-currency";

// Como CHAVIX: si el estado de envío al SIAT ya cambió, la compra no se modifica localmente.
const shippingPending = (value: string | null) => ["", "pendiente"].includes((value ?? "").trim().toLowerCase());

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
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const { id: idValue } = await context.params;
  const id = Number(idValue);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Compra inválida." }, { status: 400 });
  }

  const branchIds = branchAccess.branchIds;

  const purchase = await prisma.compra.findFirst({
    where: { id, sucursalId: { in: branchIds } },
    include: {
      proveedor: { select: { id: true, nombreFiscal: true, numeroDocumento: true } },
      sucursal: { select: { id: true, nombre: true } },
      detalles: {
        where: { activo: true },
        orderBy: { id: "asc" },
        include: {
          producto: { select: { id: true, codigo: true, codigoBarras: true, nombre: true, marca: { select: { nombre: true } } } },
          lote: { select: { id: true, numeroLote: true, fechaVencimiento: true } },
        },
      },
    },
  });
  if (!purchase) return NextResponse.json({ error: "Compra no encontrada." }, { status: 404 });

  const canEdit =
    purchase.estado.toUpperCase() === "ACTIVA" &&
    shippingPending(purchase.estadoEnvio) &&
    (purchase.createdAt.getTime() >= Date.now() - 24 * 60 * 60 * 1000);

  return NextResponse.json({
    purchase: {
      ...purchase,
      importeTotal: Number(purchase.importeTotal),
      descuento: Number(purchase.descuento),
      giftCard: Number(purchase.giftCard),
      moneda: purchase.moneda,
      tipoCambio: Number(purchase.tipoCambio),
      totalPagar: Number(purchase.totalPagar),
      totalPagado: Number(purchase.totalPagado),
      totalSaldo: Number(purchase.totalSaldo),
      subTotal: Number(purchase.subTotal),
      canEdit,
      detalles: purchase.detalles.map((detail) => ({
        id: detail.id,
        quantity: detail.cantidad,
        unitCost: Number(detail.precioUnitario),
        salePrice: Number(detail.precioVenta ?? 0),
        product: { ...detail.producto, marca: detail.producto.marca?.nombre ?? null },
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
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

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

  const rawCurrency = "currency" in body ? body.currency : "BOB";
  const rawExchangeRate = "exchangeRate" in body ? body.exchangeRate : 1;
  if (!isPurchaseCurrency(rawCurrency) || !isValidPurchaseExchangeRate(rawExchangeRate)) {
    return NextResponse.json({ error: "La moneda o el tipo de cambio no son válidos." }, { status: 400 });
  }
  const currency = rawCurrency;
  const exchangeRate = rawExchangeRate;

  type EditLine = { productId: number; quantity: number; unitCostCents: number; salePrice: number; lots: Array<{ number: string; expiryDate: string; quantity: number }> };
  const lines: EditLine[] = [];
  for (const item of body.items) {
    if (!item || typeof item !== "object" || !("productId" in item) || !("quantity" in item) || !("unitCost" in item)) {
      return NextResponse.json({ error: "Hay una línea de producto inválida." }, { status: 400 });
    }
    if (
      typeof item.productId !== "number" || !Number.isSafeInteger(item.productId) || item.productId <= 0 ||
      typeof item.quantity !== "number" || !Number.isSafeInteger(item.quantity) || item.quantity <= 0 ||
      typeof item.unitCost !== "number" || !Number.isFinite(item.unitCost) ||
      item.unitCost < 0 || item.unitCost > 1_000_000 ||
      Math.round(item.unitCost * 100) / 100 !== item.unitCost
    ) {
      return NextResponse.json({ error: "Hay una cantidad o costo inválido." }, { status: 400 });
    }
    const unitCostCents = amountToBobCents(item.unitCost, currency, exchangeRate);
    if (unitCostCents < 0 || unitCostCents > 100_000_000) {
      return NextResponse.json({ error: "El costo convertido a bolivianos excede el límite permitido." }, { status: 400 });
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
      const expiryValue = new Date(`${lot.expiryDate}T00:00:00.000Z`);
      if (
        Number.isNaN(expiryValue.getTime()) ||
        expiryValue.toISOString().slice(0, 10) !== lot.expiryDate ||
        expiryValue < getBoliviaDateStartUtc()
      ) {
        return NextResponse.json({ error: "No se puede registrar un lote vencido o con fecha inválida." }, { status: 400 });
      }
      lotQuantity += lot.quantity;
      normalizedLots.push({ number: lot.number.trim().slice(0, 100), expiryDate: lot.expiryDate, quantity: lot.quantity });
    }
    if (lotQuantity !== item.quantity) {
      return NextResponse.json({ error: "Las cantidades por lote deben coincidir con las unidades." }, { status: 400 });
    }
    const salePrice = "salePrice" in item && typeof item.salePrice === "number" && item.salePrice >= 0 && item.salePrice <= 1_000_000
      ? item.salePrice
      : 0;
    lines.push({ productId: item.productId, quantity: item.quantity, unitCostCents, salePrice, lots: normalizedLots });
  }

  const rawDiscount = "discount" in body ? body.discount : 0;
  const rawGiftCard = "giftCard" in body ? body.giftCard : 0;
  if (
    typeof rawDiscount !== "number" ||
    !Number.isFinite(rawDiscount) ||
    rawDiscount < 0 ||
    rawDiscount > 1_000_000 ||
    Math.round(rawDiscount * 100) / 100 !== rawDiscount ||
    typeof rawGiftCard !== "number" ||
    !Number.isFinite(rawGiftCard) ||
    rawGiftCard < 0 ||
    rawGiftCard > 1_000_000 ||
    Math.round(rawGiftCard * 100) / 100 !== rawGiftCard
  ) {
    return NextResponse.json({ error: "El descuento o la gift card no son válidos." }, { status: 400 });
  }
  const discountCents = amountToBobCents(rawDiscount, currency, exchangeRate);
  const giftCardCents = amountToBobCents(rawGiftCard, currency, exchangeRate);
  if (discountCents > 100_000_000 || giftCardCents > 100_000_000) {
    return NextResponse.json({ error: "El descuento o la gift card convertidos a bolivianos exceden el límite permitido." }, { status: 400 });
  }

  try {
    const result = await runInventoryTransaction(async (transaction) => {
      const purchase = await transaction.compra.findFirst({
        where: { id, sucursalId: { in: branchAccess.branchIds } },
        include: { detalles: { where: { activo: true }, include: { lote: true } } },
      });
      if (!purchase) throw new PurchaseMutationError("Compra no encontrada.", 404);
      if (purchase.estado.toUpperCase() !== "ACTIVA") throw new PurchaseMutationError("La compra ya está anulada.", 409);
      if (!shippingPending(purchase.estadoEnvio)) {
        throw new PurchaseMutationError("No se puede editar una compra cuyo estado de envío al SIAT ya cambió.", 422);
      }
      if (purchase.createdAt.getTime() < Date.now() - 24 * 60 * 60 * 1000) {
        throw new PurchaseMutationError("Solo se pueden editar compras dentro de las primeras 24 horas.", 403);
      }
      if (await transaction.cuentasPorPagar.count({ where: { idCompra: id, montoPagado: { gt: 0 } } })) {
        throw new PurchaseMutationError("La compra ya tiene pagos registrados y no se puede editar.", 409);
      }

      // Pedido que se recibió con esta compra y si estaba completo antes de editarla.
      const linked = await transaction.movimientoInventario.findFirst({
        where: { documentoReferencia: `Compra #${id}`, subtipo: "COMPRA", observacion: { startsWith: "Pedido #" } },
        select: { observacion: true },
      });
      const orderId = Number(linked?.observacion?.slice("Pedido #".length)) || 0;
      const order = orderId
        ? await transaction.pedido.findUnique({
            where: { id: orderId },
            select: { estado: true, detalles: { where: { activo: true }, select: { idProducto: true, cantidad: true } } },
          })
        : null;
      const wasComplete = !!order && isComplete(order.detalles, (await receivedByOrder(transaction, [orderId])).get(orderId));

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

      await transaction.detalleCompra.updateMany({ where: { idCompra: id, activo: true }, data: { activo: false } });

      let subtotalCents = 0;
      for (const line of lines) {
        subtotalCents += line.unitCostCents * line.quantity;
      }
      const payableCents = Math.max(0, subtotalCents - discountCents - giftCardCents);
      if (payableCents <= 0) throw new PurchaseMutationError("El total a pagar debe ser mayor a cero.", 400);

      for (const line of lines) {
        const product = await transaction.producto.findFirst({ where: { id: line.productId } });
        // Un producto inactivado después sigue editable en su compra; no se pueden agregar otros inactivos.
        if (!product || (product.estado !== "ACTIVO" && !purchase.detalles.some((detail) => detail.idProducto === line.productId))) {
          throw new PurchaseMutationError("Uno o más productos ya no están disponibles.", 409);
        }
        // Igual que al registrar: el costo corregido pasa al producto (una línea a 0 no lo borra).
        if (line.unitCostCents > 0) {
          await transaction.producto.update({
            where: { id: line.productId },
            data: { precioCompra: new Prisma.Decimal((line.unitCostCents / 100).toFixed(2)) },
          });
        }
        for (const lot of line.lots) {
          let [purchaseLot = null] = await findLotsByNumber(transaction, line.productId, purchase.sucursalId, lot.number);
          const expiry = new Date(`${lot.expiryDate}T00:00:00.000Z`);
          if (purchaseLot && purchaseLot.fechaVencimiento?.toISOString().slice(0, 10) !== lot.expiryDate) {
            throw new PurchaseMutationError("El número de lote ya está registrado con otra fecha.", 409);
          }
          if (purchaseLot?.estado === "DESCARTADO") {
            throw new PurchaseMutationError("No se puede volver a ingresar un lote descartado.", 409);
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
              precioUnitario: new Prisma.Decimal((line.unitCostCents / 100).toFixed(2)),
              precioTotal: new Prisma.Decimal(((lot.quantity * line.unitCostCents) / 100).toFixed(2)),
              precioVenta: new Prisma.Decimal(line.salePrice.toFixed(2)),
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
              costoUnitario: new Prisma.Decimal((line.unitCostCents / 100).toFixed(2)),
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
      const supplier = await resolvePurchaseSupplier(transaction, body);
      const invoiceNumber = "invoiceNumber" in body && typeof body.invoiceNumber === "string" ? body.invoiceNumber.trim().slice(0, 100) : purchase.nroFactura ?? "";
      const authorizationCode = "authorizationCode" in body && typeof body.authorizationCode === "string" ? body.authorizationCode.trim().slice(0, 100) || null : purchase.codigoAutorizacion;
      // Solo si cambia la factura o el proveedor: las repetidas de antes se pueden seguir corrigiendo.
      if (invoiceNumber !== (purchase.nroFactura ?? "") || supplier.id !== purchase.idProveedor) {
        const duplicate = await findDuplicatePurchase(transaction, {
          invoiceNumber,
          authorizationCode,
          supplierId: supplier.id,
          supplierName: supplier.name,
          supplierNit: supplier.nit,
          exceptId: id,
        });
        if (duplicate) throw new PurchaseMutationError(duplicatePurchaseMessage(invoiceNumber, duplicate.id), 409);
      }
      await transaction.compra.update({
        where: { id },
        data: {
          idProveedor: supplier.id,
          razonSocial: supplier.name,
          nitProveedor: supplier.nit,
          nroFactura: "invoiceNumber" in body && typeof body.invoiceNumber === "string" ? body.invoiceNumber.trim().slice(0, 100) || null : purchase.nroFactura,
          fechaFactura: "invoiceDate" in body && typeof body.invoiceDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.invoiceDate) ? new Date(`${body.invoiceDate}T12:00:00.000Z`) : purchase.fechaFactura,
          codigoAutorizacion: "authorizationCode" in body && typeof body.authorizationCode === "string" ? body.authorizationCode.trim().slice(0, 100) || null : purchase.codigoAutorizacion,
          nroDuiDim: "customsDocument" in body && typeof body.customsDocument === "string" ? body.customsDocument.trim().slice(0, 100) || "0" : purchase.nroDuiDim,
          glosa: "observation" in body && typeof body.observation === "string" ? body.observation.trim().slice(0, 500) || null : purchase.glosa,
          codigoControl: "controlCode" in body && typeof body.controlCode === "string" ? body.controlCode.trim().slice(0, 100) || "0" : purchase.codigoControl,
          conFactura: "withInvoice" in body && typeof body.withInvoice === "boolean" ? body.withInvoice : purchase.conFactura,
          nroDocProveedor: "supplierDocumentNumber" in body && typeof body.supplierDocumentNumber === "string" ? body.supplierDocumentNumber.trim().slice(0, 100) || null : purchase.nroDocProveedor,
          importeTotal: subtotal,
          subTotal: subtotal,
          descuento: new Prisma.Decimal((discountCents / 100).toFixed(2)),
          giftCard: new Prisma.Decimal((giftCardCents / 100).toFixed(2)),
          moneda: currency,
          tipoCambio: new Prisma.Decimal(exchangeRate.toFixed(2)),
          totalPagar: total,
          totalPagado: total,
          totalSaldo: new Prisma.Decimal(0),
          formaPago: null,
        },
      });
      // Compras antiguas registradas a crédito: al quedar al contado se anula su cuenta por pagar.
      await transaction.cuentasPorPagar.updateMany({
        where: { idCompra: id },
        data: { estado: "ANULADA", saldo: new Prisma.Decimal(0) },
      });
      await transaction.libroDiario.updateMany({
        where: { referencia: { in: [`COMP-${id}`, `COMPRA#${id}`] }, estado: { not: "ANULADO" } },
        data: { estado: "ANULADO" },
      });
      await createAutomaticJournalEntry(transaction, {
        date: new Date(),
        description: `Compra #${id} - ${supplier.name}`,
        reference: `COMP-${id}`,
        branchId: purchase.sucursalId,
        lines: [
          { accountKey: "inventario", debit: splitVat(total).base, gloss: "Ingreso inventario" },
          { accountKey: "credito_fiscal", debit: splitVat(total).vat, gloss: "IVA Crédito Fiscal" },
          { accountKey: "ventas_efectivo", credit: total, gloss: "Pago al contado" },
        ],
      });
      if (order && order.estado !== "ANULADO") {
        const complete = isComplete(order.detalles, (await receivedByOrder(transaction, [orderId])).get(orderId));
        // Si la compra se redujo, el pedido vuelve a quedar pendiente; si ahora alcanza, se cierra.
        if (complete && order.estado === "PENDIENTE") {
          await transaction.pedido.update({ where: { id: orderId }, data: { estado: "CONVERTIDO" } });
        } else if (!complete && wasComplete && order.estado === "CONVERTIDO") {
          await transaction.pedido.update({ where: { id: orderId }, data: { estado: "PENDIENTE" } });
        }
      }
      return { id, total: Number(total), currency, exchangeRate, supplierCreated: supplier.created };
    });
    return NextResponse.json({ purchase: result, supplierCreated: result.supplierCreated });
  } catch (error) {
    if (error instanceof PurchaseMutationError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (isTransactionConflict(error)) return NextResponse.json({ error: conflictMessage }, { status: 409 });
    throw error;
  }
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requirePermission("compras", "ELIMINAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const { id: idValue } = await context.params;
  const id = Number(idValue);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Compra inválida." }, { status: 400 });
  }
  const purchase = await prisma.compra.findFirst({
    where: {
      id,
      sucursalId: { in: branchAccess.branchIds },
    },
  });
  if (!purchase) return NextResponse.json({ error: "Compra no encontrada." }, { status: 404 });
  if (purchase.estado.toUpperCase() !== "ACTIVA") {
    return NextResponse.json({ error: "La compra ya está anulada." }, { status: 409 });
  }
  if (!shippingPending(purchase.estadoEnvio)) {
    return NextResponse.json({ error: "El estado de envío al SIAT ya cambió; no se puede anular localmente." }, { status: 422 });
  }
  if (purchase.createdAt.getTime() < Date.now() - 24 * 60 * 60 * 1000) {
    return NextResponse.json({ error: "Solo se pueden anular compras dentro de las primeras 24 horas." }, { status: 403 });
  }

  const user = await prisma.usuario.findUnique({
    where: { id: access.userId },
    select: { email: true, nombre: true },
  });
  if (!user) return NextResponse.json({ error: "Usuario no disponible." }, { status: 401 });

  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) return NextResponse.json({ error: "La confirmación por correo no está configurada." }, { status: 503 });
  const code = generateConfirmationCode();
  const codeHash = confirmationCodeHash(code, secret);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await prisma.$executeRaw`
    UPDATE "codigos_confirmacion"
    SET "consumed_at" = COALESCE("consumed_at", CURRENT_TIMESTAMP)
    WHERE "usuario_id" = ${access.userId}
      AND "entidad" = 'COMPRA'
      AND "entidad_id" = ${id}
      AND "accion" = 'ANULAR'
      AND "consumed_at" IS NULL
  `;
  await prisma.$executeRaw`
    INSERT INTO "codigos_confirmacion"
      ("usuario_id", "entidad", "entidad_id", "accion", "codigo_hash", "intentos", "expires_at")
    VALUES (${access.userId}, 'COMPRA', ${id}, 'ANULAR', ${codeHash}, 0, ${expiresAt})
  `;

  try {
    await sendConfirmationMail({
      to: user.email,
      subject: `Código para anular la compra #${id}`,
      body: `Hola ${user.nombre}. Se solicitó anular la compra #${id}.`,
      code,
    });
  } catch (error) {
    await prisma.$executeRaw`
      UPDATE "codigos_confirmacion"
      SET "consumed_at" = CURRENT_TIMESTAMP
      WHERE "usuario_id" = ${access.userId}
        AND "entidad" = 'COMPRA'
        AND "entidad_id" = ${id}
        AND "accion" = 'ANULAR'
        AND "consumed_at" IS NULL
    `;
    return NextResponse.json({
      error: error instanceof Error ? error.message : "No se pudo enviar el código.",
    }, { status: 503 });
  }

  return NextResponse.json({
    success: true,
    message: "Código enviado por correo.",
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requirePermission("compras", "ELIMINAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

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
  if (
    !body ||
    typeof body !== "object" ||
    !("code" in body) ||
    typeof body.code !== "string" ||
    !/^\d{6}$/.test(body.code)
  ) {
    return NextResponse.json({ error: "Ingresa el código de 6 dígitos enviado por correo." }, { status: 400 });
  }

  try {
    const secret = process.env.AUTH_SECRET?.trim();
    if (!secret) return NextResponse.json({ error: "La confirmación por correo no está configurada." }, { status: 503 });
    type ConfirmationRow = {
      id: number;
      codigo_hash: string;
      intentos: number;
      expires_at: Date;
      consumed_at: Date | null;
    };
    const confirmations = await prisma.$queryRaw<ConfirmationRow[]>`
      SELECT "id", "codigo_hash", "intentos", "expires_at", "consumed_at"
      FROM "codigos_confirmacion"
      WHERE "usuario_id" = ${access.userId}
        AND "entidad" = 'COMPRA'
        AND "entidad_id" = ${id}
        AND "accion" = 'ANULAR'
        AND "consumed_at" IS NULL
      ORDER BY "created_at" DESC
      LIMIT 1
    `;
    const confirmation = confirmations[0];
    if (!confirmation) {
      return NextResponse.json({ error: "Solicita un código nuevo." }, { status: 409 });
    }
    if (confirmation.expires_at.getTime() < Date.now()) {
      await prisma.$executeRaw`UPDATE "codigos_confirmacion" SET "consumed_at" = CURRENT_TIMESTAMP WHERE "id" = ${confirmation.id}`;
      return NextResponse.json({ error: "El código expiró." }, { status: 410 });
    }
    if (confirmation.intentos >= 5) {
      await prisma.$executeRaw`UPDATE "codigos_confirmacion" SET "consumed_at" = CURRENT_TIMESTAMP WHERE "id" = ${confirmation.id}`;
      return NextResponse.json({ error: "El código fue bloqueado por intentos excesivos." }, { status: 429 });
    }
    const suppliedHash = confirmationCodeHash(body.code, secret);
    const suppliedBuffer = Buffer.from(suppliedHash);
    const storedBuffer = Buffer.from(confirmation.codigo_hash);
    if (
      suppliedBuffer.length !== storedBuffer.length ||
      !crypto.timingSafeEqual(suppliedBuffer, storedBuffer)
    ) {
      await prisma.$executeRaw`
        UPDATE "codigos_confirmacion"
        SET "intentos" = "intentos" + 1
        WHERE "id" = ${confirmation.id}
      `;
      return NextResponse.json({ error: "Código incorrecto." }, { status: 401 });
    }

    await runInventoryTransaction(async (transaction) => {
      const purchase = await transaction.compra.findFirst({
        where: { id, sucursalId: { in: branchAccess.branchIds } },
        include: { detalles: { where: { activo: true } } },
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
          await transaction.lote.update({ where: { id: detail.idLote }, data: { cantidadInicial: { decrement: quantity } } });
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
      // Si la compra recibió un pedido, el pedido vuelve a quedar pendiente.
      const received = await transaction.movimientoInventario.findFirst({
        where: { documentoReferencia: `Compra #${id}`, subtipo: "COMPRA", observacion: { startsWith: "Pedido #" } },
        select: { observacion: true },
      });
      const orderId = Number(received?.observacion?.slice("Pedido #".length));
      if (Number.isSafeInteger(orderId) && orderId > 0) {
        await transaction.pedido.updateMany({ where: { id: orderId, estado: "CONVERTIDO" }, data: { estado: "PENDIENTE" } });
      }
      await transaction.cuentasPorPagar.updateMany({
        where: { idCompra: id },
        data: { estado: "ANULADA", saldo: new Prisma.Decimal(0) },
      });
      await transaction.libroDiario.updateMany({
        where: { referencia: { in: [`COMP-${id}`, `COMPRA#${id}`] }, estado: { not: "ANULADO" } },
        data: { estado: "ANULADO" },
      });
    });
    await prisma.$executeRaw`
      UPDATE "codigos_confirmacion"
      SET "consumed_at" = CURRENT_TIMESTAMP
      WHERE "id" = ${confirmation.id}
    `;
    return NextResponse.json({ success: true, purchaseId: id });
  } catch (error) {
    if (error instanceof PurchaseMutationError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (isTransactionConflict(error)) return NextResponse.json({ error: conflictMessage }, { status: 409 });
    throw error;
  }
}
