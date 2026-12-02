import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";
import { createMappedJournalEntry } from "@/lib/accounting";
import {
  amountToBobCents,
  isPurchaseCurrency,
  isValidPurchaseExchangeRate,
} from "@/lib/purchase-currency";

class PurchaseError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "PurchaseError";
  }
}

type PurchaseBatch = {
  number: string;
  expiryDate: string;
  quantity: number;
};

function getBoliviaDateValue(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/La_Paz",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((value) => value.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export async function GET(request: Request) {
  const access = await requirePermission("compras", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;
  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search")?.trim().slice(0, 100) ?? "";
  const field = searchParams.get("field")?.trim() ?? "todos";

  const [branchAccess, suppliers, products] = await Promise.all([
    getBranchAccess(userId),
    prisma.proveedor.findMany({
      where: { estado: "ACTIVO" },
      orderBy: { nombreFiscal: "asc" },
      take: 500,
      select: { id: true, nombreFiscal: true, numeroDocumento: true },
    }),
    prisma.producto.findMany({
      where: { estado: "ACTIVO" },
      orderBy: { nombre: "asc" },
      take: 1_000,
      select: { id: true, codigo: true, nombre: true, precioCompra: true },
    }),
  ]);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  const branchIds = branchAccess.branchIds;
  const purchases = branchIds.length
    ? await prisma.compra.findMany({
        where: {
          sucursalId: { in: branchIds },
          ...(search
            ? field === "factura"
              ? { nroFactura: { contains: search, mode: "insensitive" } }
              : field === "proveedor"
                ? { razonSocial: { contains: search, mode: "insensitive" } }
                : field === "fecha" && /^\d{4}-\d{2}-\d{2}$/.test(search)
                  ? {
                      fechaFactura: {
                        gte: new Date(`${search}T00:00:00.000Z`),
                        lt: new Date(`${search}T23:59:59.999Z`),
                      },
                    }
                  : {
                      OR: [
                        { nroFactura: { contains: search, mode: "insensitive" } },
                        { razonSocial: { contains: search, mode: "insensitive" } },
                      ],
                    }
            : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 30,
        select: {
          id: true,
          nroFactura: true,
          fechaFactura: true,
          nitProveedor: true,
          razonSocial: true,
          estado: true,
          createdAt: true,
          totalPagar: true,
          moneda: true,
          tipoCambio: true,
          sucursal: { select: { nombre: true } },
        },
      })
    : [];

  return NextResponse.json({
    branches,
    suppliers,
    products: products.map((product) => ({
      ...product,
      precioCompra: Number(product.precioCompra),
    })),
    purchases: purchases.map((purchase) => ({
      ...purchase,
      totalPagar: Number(purchase.totalPagar),
      tipoCambio: Number(purchase.tipoCambio),
    })),
  });
}

export async function POST(request: Request) {
  const access = await requirePermission("compras", "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;
  const branchAccess = await getBranchAccess(userId);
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
    !("branchId" in body) ||
    !("supplierId" in body) ||
    !("items" in body) ||
    !Array.isArray(body.items)
  ) {
    return NextResponse.json({ error: "Completa sucursal, proveedor y productos." }, { status: 400 });
  }

  const rawCurrency = "currency" in body ? body.currency : "BOB";
  const rawExchangeRate = "exchangeRate" in body ? body.exchangeRate : 1;
  if (!isPurchaseCurrency(rawCurrency) || !isValidPurchaseExchangeRate(rawExchangeRate)) {
    return NextResponse.json({ error: "La moneda o el tipo de cambio no son válidos." }, { status: 400 });
  }
  const currency = rawCurrency;
  const exchangeRate = rawExchangeRate;

  const { branchId, supplierId } = body;
  if (
    typeof branchId !== "number" ||
    !Number.isSafeInteger(branchId) ||
    branchId <= 0 ||
    typeof supplierId !== "number" ||
    !Number.isSafeInteger(supplierId) ||
    supplierId <= 0 ||
    body.items.length === 0 ||
    body.items.length > 100
  ) {
    return NextResponse.json({ error: "Sucursal, proveedor o lista de productos inválidos." }, { status: 400 });
  }

  const quantities = new Map<number, {
    quantity: number;
    unitCost: number;
    batches: PurchaseBatch[];
  }>();
  let batchCount = 0;
  for (const item of body.items) {
    if (
      !item ||
      typeof item !== "object" ||
      !("productId" in item) ||
      !("quantity" in item) ||
      !("unitCost" in item) ||
      typeof item.productId !== "number" ||
      !Number.isSafeInteger(item.productId) ||
      item.productId <= 0 ||
      typeof item.quantity !== "number" ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity <= 0 ||
      item.quantity > 100_000 ||
      typeof item.unitCost !== "number" ||
      !Number.isFinite(item.unitCost) ||
      item.unitCost <= 0 ||
      item.unitCost > 1_000_000 ||
      Math.round(item.unitCost * 100) / 100 !== item.unitCost
    ) {
      return NextResponse.json({ error: "Hay un producto, cantidad o costo inválido." }, { status: 400 });
    }

    const rawBatches = "lots" in item ? item.lots : [];
    if (!Array.isArray(rawBatches) || rawBatches.length > 50) {
      return NextResponse.json({ error: "La lista de lotes de un producto es inválida." }, { status: 400 });
    }
    batchCount += rawBatches.length;
    if (batchCount > 500) {
      return NextResponse.json({ error: "La compra no puede contener más de 500 lotes." }, { status: 400 });
    }
    const batches: PurchaseBatch[] = [];
    let batchQuantity = 0;
    for (const batch of rawBatches) {
      if (
        !batch ||
        typeof batch !== "object" ||
        !("number" in batch) ||
        !("expiryDate" in batch) ||
        !("quantity" in batch) ||
        typeof batch.number !== "string" ||
        typeof batch.expiryDate !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(batch.expiryDate) ||
        typeof batch.quantity !== "number" ||
        !Number.isSafeInteger(batch.quantity) ||
        batch.quantity <= 0 ||
        batch.quantity > 100_000
      ) {
        return NextResponse.json({ error: "Hay un lote, vencimiento o cantidad inválida." }, { status: 400 });
      }

      const expiry = new Date(`${batch.expiryDate}T00:00:00.000Z`);
      if (
        Number.isNaN(expiry.getTime()) ||
        expiry.toISOString().slice(0, 10) !== batch.expiryDate ||
        batch.expiryDate < getBoliviaDateValue()
      ) {
        return NextResponse.json({ error: "No se puede registrar un lote vencido o con fecha inválida." }, { status: 400 });
      }
      const number = batch.number.trim();
      if (!number || number.length > 100) {
        return NextResponse.json({ error: "El número de lote es obligatorio y no debe exceder 100 caracteres." }, { status: 400 });
      }

      batchQuantity += batch.quantity;
      if (batchQuantity > 100_000) {
        return NextResponse.json({ error: "La cantidad total asignada a lotes supera el límite." }, { status: 400 });
      }
      batches.push({ number, expiryDate: batch.expiryDate, quantity: batch.quantity });
    }
    if (batches.length === 0) {
      return NextResponse.json({ error: "Cada producto debe ingresar con número y fecha de vencimiento de lote." }, { status: 400 });
    }
    if (batchQuantity !== item.quantity) {
      return NextResponse.json({ error: "La suma de las cantidades por lote debe coincidir con las unidades recibidas." }, { status: 400 });
    }

    const unitCostCents = amountToBobCents(item.unitCost, currency, exchangeRate);
    if (unitCostCents <= 0 || unitCostCents > 100_000_000) {
      return NextResponse.json({ error: "El costo convertido a bolivianos excede el límite permitido." }, { status: 400 });
    }
    const existing = quantities.get(item.productId);
    if (existing && existing.unitCost !== unitCostCents) {
      return NextResponse.json({ error: "Un producto no puede tener dos costos distintos en la compra." }, { status: 400 });
    }
    const quantity = (existing?.quantity ?? 0) + item.quantity;
    if (quantity > 100_000) {
      return NextResponse.json({ error: "La cantidad por producto excede el límite." }, { status: 400 });
    }
    quantities.set(item.productId, {
      quantity,
      unitCost: unitCostCents,
      batches: [...(existing?.batches ?? []), ...batches],
    });
  }

  const invoiceNumber =
    "invoiceNumber" in body && typeof body.invoiceNumber === "string"
      ? body.invoiceNumber.trim().slice(0, 100)
      : "";
  const invoiceDate =
    "invoiceDate" in body && typeof body.invoiceDate === "string"
      ? body.invoiceDate
      : "";
  const invoiceDateValue = new Date(`${invoiceDate}T12:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate) ||
    Number.isNaN(invoiceDateValue.getTime()) ||
    invoiceDateValue.toISOString().slice(0, 10) !== invoiceDate
  ) {
    return NextResponse.json({ error: "La fecha de factura no es válida." }, { status: 400 });
  }
  const discount = "discount" in body ? body.discount : 0;
  const giftCard = "giftCard" in body ? body.giftCard : 0;
  if (
    typeof discount !== "number" ||
    !Number.isFinite(discount) ||
    discount < 0 ||
    discount > 1_000_000 ||
    Math.round(discount * 100) / 100 !== discount ||
    typeof giftCard !== "number" ||
    !Number.isFinite(giftCard) ||
    giftCard < 0 ||
    giftCard > 1_000_000 ||
    Math.round(giftCard * 100) / 100 !== giftCard
  ) {
    return NextResponse.json({ error: "El descuento o la gift card no son válidos." }, { status: 400 });
  }
  const discountBobCents = amountToBobCents(discount, currency, exchangeRate);
  const giftCardBobCents = amountToBobCents(giftCard, currency, exchangeRate);
  if (discountBobCents > 100_000_000 || giftCardBobCents > 100_000_000) {
    return NextResponse.json({ error: "El descuento o la gift card convertidos a bolivianos exceden el límite permitido." }, { status: 400 });
  }
  const invoiceMetadata = {
    codigoAutorizacion:
      "authorizationCode" in body && typeof body.authorizationCode === "string"
        ? body.authorizationCode.trim().slice(0, 100) || null
        : null,
    nroDuiDim:
      "customsDocument" in body && typeof body.customsDocument === "string"
        ? body.customsDocument.trim().slice(0, 100) || "0"
        : "0",
    glosa:
      "observation" in body && typeof body.observation === "string"
        ? body.observation.trim().slice(0, 500) || null
        : null,
    codigoControl:
      "controlCode" in body && typeof body.controlCode === "string"
        ? body.controlCode.trim().slice(0, 100) || "0"
        : "0",
  };
  if (
    ("authorizationCode" in body && body.authorizationCode !== null && typeof body.authorizationCode !== "string") ||
    ("customsDocument" in body && body.customsDocument !== null && typeof body.customsDocument !== "string") ||
    ("observation" in body && body.observation !== null && typeof body.observation !== "string") ||
    ("controlCode" in body && body.controlCode !== null && typeof body.controlCode !== "string")
  ) {
    return NextResponse.json({ error: "Los datos adicionales de la factura no son válidos." }, { status: 400 });
  }

  try {
    const purchase = await prisma.$transaction(
      async (transaction) => {
        const [user, branch, supplier, products] = await Promise.all([
          transaction.usuario.findFirst({
            where: { id: userId, estado: "ACTIVO" },
            select: { id: true },
          }),
          transaction.sucursal.findFirst({
            where: { id: branchId, estado: 1 },
            select: { id: true, nombre: true, estado: true },
          }),
          transaction.proveedor.findFirst({
            where: { id: supplierId, estado: "ACTIVO" },
            select: { id: true, nombreFiscal: true, numeroDocumento: true },
          }),
          transaction.producto.findMany({
            where: { id: { in: Array.from(quantities.keys()) }, estado: "ACTIVO" },
            select: { id: true, nombre: true },
          }),
        ]);
        if (!user) throw new PurchaseError("El usuario ya no está activo.", 401);
        if (!branchAccess.branchIds.includes(branchId) || !branch || branch.estado !== 1) {
          throw new PurchaseError("No tienes acceso a esta sucursal.", 403);
        }
        if (!supplier) throw new PurchaseError("El proveedor no está activo.", 404);
        if (products.length !== quantities.size) {
          throw new PurchaseError("Uno o más productos ya no están disponibles.", 409);
        }

        const lines = products.map((product) => {
          const item = quantities.get(product.id)!;
          const unitCostCents = item.unitCost;
          return {
            product,
            quantity: item.quantity,
            batches: item.batches,
            unitCostCents,
            subtotalCents: unitCostCents * item.quantity,
          };
        });
        const totalCents = lines.reduce((sum, line) => sum + line.subtotalCents, 0);
        if (!Number.isSafeInteger(totalCents) || totalCents > 999_999_999_999) {
          throw new PurchaseError("El total de la compra supera el límite permitido.", 400);
        }
        const discountCents = discountBobCents;
        const giftCardCents = giftCardBobCents;
        const totalPayableCents = Math.max(0, totalCents - discountCents - giftCardCents);
        if (totalPayableCents <= 0) {
          throw new PurchaseError("El total a pagar debe ser mayor a cero.", 400);
        }

        const total = new Prisma.Decimal((totalPayableCents / 100).toFixed(2));
        const subtotal = new Prisma.Decimal((totalCents / 100).toFixed(2));
        const created = await transaction.compra.create({
          data: {
            idProveedor: supplier.id,
            nitProveedor: supplier.numeroDocumento,
            razonSocial: supplier.nombreFiscal,
            nroFactura: invoiceNumber || null,
            fechaFactura: invoiceDateValue,
            ...invoiceMetadata,
            importeTotal: subtotal,
            subTotal: subtotal,
            descuento: new Prisma.Decimal((discountCents / 100).toFixed(2)),
            giftCard: new Prisma.Decimal((giftCardCents / 100).toFixed(2)),
            moneda: currency,
            tipoCambio: new Prisma.Decimal(exchangeRate.toFixed(2)),
            totalPagar: total,
            totalPagado: new Prisma.Decimal("0"),
            totalSaldo: total,
            estado: "ACTIVA",
            formaPago: "CREDITO",
            sucursalId: branchId,
            idUsuario: userId,
          },
          select: { id: true, createdAt: true, totalPagar: true },
        });
        for (const line of lines) {
          const parts = line.batches.map((batch) => ({
            quantity: batch.quantity,
            batch,
          }));
          for (const part of parts) {
            let lotId: number | null = null;
            if (part.batch) {
              const matchingLots = await transaction.lote.findMany({
                where: {
                  idProducto: line.product.id,
                  sucursalId: branchId,
                  numeroLote: part.batch.number,
                },
                orderBy: { id: "asc" },
              });
              const expectedExpiry = new Date(`${part.batch.expiryDate}T00:00:00.000Z`);
              if (
                matchingLots.some(
                  (lot) =>
                    lot.fechaVencimiento === null ||
                    lot.fechaVencimiento.toISOString().slice(0, 10) !== part.batch.expiryDate,
                )
              ) {
                throw new PurchaseError("El número de lote ya está registrado con otra fecha de vencimiento.", 409);
              }
              let lot = matchingLots[0];
              if (lot?.estado === "DESCARTADO") {
                throw new PurchaseError("No se puede volver a ingresar un lote descartado.", 409);
              }
              if (lot) {
                lot = await transaction.lote.update({
                  where: { id: lot.id },
                  data: {
                    cantidadInicial: {
                      increment: new Prisma.Decimal(part.batch.quantity),
                    },
                    estado: "ACTIVO",
                  },
                });
              } else {
                lot = await transaction.lote.create({
                  data: {
                    idProducto: line.product.id,
                    sucursalId: branchId,
                    idProveedor: supplier.id,
                    numeroLote: part.batch.number,
                    fechaVencimiento: expectedExpiry,
                    cantidadInicial: new Prisma.Decimal(part.batch.quantity),
                    estado: "ACTIVO",
                  },
                });
              }

              const existingLotStock = await transaction.stockLote.findFirst({
                where: { idLote: lot.id },
                orderBy: { id: "asc" },
                select: { id: true },
              });
              const batchQuantity = new Prisma.Decimal(part.batch.quantity);
              if (existingLotStock) {
                await transaction.stockLote.update({
                  where: { id: existingLotStock.id },
                  data: { cantidad: { increment: batchQuantity } },
                });
              } else {
                await transaction.stockLote.create({
                  data: { idLote: lot.id, cantidad: batchQuantity },
                });
              }
              lotId = lot.id;
            }

            const detailQuantity = new Prisma.Decimal(part.quantity);
            const unitCost = new Prisma.Decimal((line.unitCostCents / 100).toFixed(2));
            await transaction.detalleCompra.create({
              data: {
                idCompra: created.id,
                idProducto: line.product.id,
                idLote: lotId,
                cantidad: part.quantity,
                precioUnitario: unitCost,
                precioTotal: unitCost.mul(detailQuantity),
              },
            });
          }
        }
        await transaction.cuentasPorPagar.create({
          data: {
            idProveedor: supplier.id,
            idCompra: created.id,
            monto: total,
            saldo: total,
            estado: "PENDIENTE",
          },
        });
        await createMappedJournalEntry(transaction, {
          date: created.createdAt,
          description: `Compra #${created.id}`,
          reference: `COMPRA#${created.id}`,
          lines: [
            { accountKey: "inventario", debit: total, credit: new Prisma.Decimal(0) },
            { accountKey: "cuentas_por_pagar", debit: new Prisma.Decimal(0), credit: total },
          ],
        });

        for (const line of lines) {
          const stock = await transaction.stock.findFirst({
            where: { idProducto: line.product.id, sucursalId: branchId },
            select: { id: true, cantidadDisponible: true, stockTotal: true },
          });
          const quantity = new Prisma.Decimal(line.quantity);
          let previous = new Prisma.Decimal(0);

          if (stock) {
            previous = new Prisma.Decimal(stock.cantidadDisponible);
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
                idProducto: line.product.id,
                sucursalId: branchId,
                cantidadDisponible: quantity,
                stockTotal: quantity,
              },
            });
          }

          await transaction.producto.update({
            where: { id: line.product.id },
            data: {
              precioCompra: new Prisma.Decimal(
                (line.unitCostCents / 100).toFixed(2),
              ),
            },
          });
          await transaction.movimientoInventario.create({
            data: {
              tipo: "INGRESO",
              subtipo: "COMPRA",
              motivo: "Ingreso por compra",
              tipoDocumento: "COMPRA",
              idProducto: line.product.id,
              cantidad: quantity,
              stockAnterior: previous,
              stockPosterior: previous.plus(quantity),
              costoUnitario: new Prisma.Decimal(
                (line.unitCostCents / 100).toFixed(2),
              ),
              documentoReferencia: `Compra #${created.id}`,
              idUsuario: userId,
              sucursalId: branchId,
            },
          });
        }

        return {
          id: created.id,
          createdAt: created.createdAt,
          total: Number(created.totalPagar),
          currency,
          exchangeRate,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 15_000,
        timeout: 60_000,
      },
    );

    return NextResponse.json({ purchase }, { status: 201 });
  } catch (error) {
    if (error instanceof PurchaseError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
