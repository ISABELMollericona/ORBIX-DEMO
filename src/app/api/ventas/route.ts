import { otherBranchCashier, otherBranchMessage } from "@/lib/cashier-branch";
import { ipDePeticion } from "@/lib/auditoria-utils";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchPrices } from "@/lib/branch-prices";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";
import { BusySalesError, runSaleTransaction } from "@/lib/sale-transaction";
import { createAutomaticJournalEntry, loadJournalContext, splitVat } from "@/lib/accounting";
import { findBranchLotStocksByProduct, getBoliviaDateStartUtc, type BranchLotStock } from "@/lib/inventory-lots";
import { fechaDelEnvio, sinDuplicar } from "@/lib/offline/servidor";

class SaleError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "SaleError";
  }
}

const paymentMethods = ["EFECTIVO", "TARJETA", "TRANSFERENCIA", "DEPOSITO", "CREDITO"] as const;

function isPaymentMethod(value: unknown): value is (typeof paymentMethods)[number] {
  return typeof value === "string" && paymentMethods.some((method) => method === value);
}

function getBoliviaDateValue(date: Date) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/La_Paz",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((value) => value.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

// Como decrementBranchLotStocks (primero lo que vence antes), pero solo calcula. Los vencidos solo
// entran con «Vender productos vencidos», y siempre después de los vigentes.
// los descuentos se guardan todos juntos, para que una venta grande no tarde.
function takeFromLots(lots: BranchLotStock[], amount: Prisma.Decimal, date: Date, sellExpired: boolean) {
  const today = getBoliviaDateStartUtc(date);
  const expiry = (item: BranchLotStock) => item.lote.fechaVencimiento?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const usable = lots
    .filter((item) => sellExpired
      ? item.lote.estado === "ACTIVO" || item.lote.estado === "VENCIDO"
      : item.lote.estado === "ACTIVO" && expiry(item) > today.getTime())
    .sort((left, right) => Number(expiry(left) <= today.getTime()) - Number(expiry(right) <= today.getTime()) || expiry(left) - expiry(right) || left.lote.id - right.lote.id);
  const portions: { stockLotId: number; idLote: number; numeroLote: string; fechaVencimiento: Date | null; cantidad: Prisma.Decimal }[] = [];
  let remaining = amount;
  for (const item of usable) {
    if (remaining.lte(0)) break;
    const available = new Prisma.Decimal(item.cantidad);
    const cantidad = available.lt(remaining) ? available : remaining;
    portions.push({ stockLotId: item.id, idLote: item.lote.id, numeroLote: item.lote.numeroLote, fechaVencimiento: item.lote.fechaVencimiento, cantidad });
    remaining = remaining.minus(cantidad);
  }
  return { portions, remaining };
}

async function registrarVenta(request: Request) {
  const access = await requirePermission("ventas", "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  if (
    !body ||
    typeof body !== "object" ||
    !("items" in body) ||
    !("method" in body) ||
    !("paid" in body) ||
    !Array.isArray(body.items)
  ) {
    return NextResponse.json({ error: "Agrega al menos un producto a la venta." }, { status: 400 });
  }
  if (body.items.length === 0 || body.items.length > 100) {
    return NextResponse.json({ error: "La venta debe tener entre 1 y 100 productos." }, { status: 400 });
  }

  const discountMode =
    "discountMode" in body ? body.discountMode : "PORCENTAJE";
  const discountValue =
    "discountValue" in body ? body.discountValue : 0;
  if (
    (discountMode !== "PORCENTAJE" && discountMode !== "MONTO") ||
    typeof discountValue !== "number" ||
    !Number.isFinite(discountValue) ||
    discountValue < 0 ||
    (discountMode === "PORCENTAJE" && discountValue > 100) ||
    (discountMode === "MONTO" && discountValue > 1_000_000)
  ) {
    return NextResponse.json({ error: "El descuento no es válido." }, { status: 400 });
  }

  const quantities = new Map<number, number>();
  const chosenLots = new Map<number, number>();
  const lineDiscounts = new Map<number, { mode: "PORCENTAJE" | "MONTO"; value: number }>();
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
      item.quantity > 1_000 ||
      Math.round(item.quantity * 1_000) / 1_000 !== item.quantity
    ) {
      return NextResponse.json({ error: "Hay un producto o cantidad inválida." }, { status: 400 });
    }

    const total = (quantities.get(item.productId) ?? 0) + item.quantity;
    if (total > 1_000) {
      return NextResponse.json({ error: "La cantidad por producto no puede exceder 1.000." }, { status: 400 });
    }
    quantities.set(item.productId, total);
    if ("lotId" in item) {
      if (typeof item.lotId !== "number" || !Number.isSafeInteger(item.lotId) || item.lotId <= 0) {
        return NextResponse.json({ error: "El lote seleccionado no es válido." }, { status: 400 });
      }
      chosenLots.set(item.productId, item.lotId);
    }
    if ("discountMode" in item && "discountValue" in item) {
      const mode = item.discountMode;
      const value = item.discountValue;
      if (
        (mode !== "PORCENTAJE" && mode !== "MONTO") ||
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < 0 ||
        (mode === "PORCENTAJE" && value > 100)
      ) {
        return NextResponse.json({ error: "El descuento de una línea no es válido." }, { status: 400 });
      }
      lineDiscounts.set(item.productId, { mode, value });
    }
  }

  const paymentBreakdownProvided = "cashAmount" in body || "qrAmount" in body;
  let method: string;
  let paid: number;
  let cashReceivedCents = 0;
  let qrReceivedCents = 0;
  const received = (value: unknown, max: number) =>
    typeof value === "number" && value > 0 && value <= max ? Math.round(value * 10_000) / 10_000 : null;
  const cashUsd = paymentBreakdownProvided && "cashUsd" in body ? received(body.cashUsd, 1_000_000) : null;
  const qrUsd = paymentBreakdownProvided && "qrUsd" in body ? received(body.qrUsd, 1_000_000) : null;
  const usdRate = "exchangeRate" in body ? received(body.exchangeRate, 10_000) : null;
  if (paymentBreakdownProvided) {
    const rawCash = "cashAmount" in body ? body.cashAmount : undefined;
    const rawQr = "qrAmount" in body ? body.qrAmount : undefined;
    if (
      typeof rawCash !== "number" ||
      typeof rawQr !== "number" ||
      !Number.isFinite(rawCash) ||
      !Number.isFinite(rawQr) ||
      rawCash < 0 ||
      rawQr < 0 ||
      rawCash > 1_000_000 ||
      rawQr > 1_000_000 ||
      Math.round(rawCash * 100) / 100 !== rawCash ||
      Math.round(rawQr * 100) / 100 !== rawQr
    ) {
      return NextResponse.json({ error: "Los importes de efectivo y QR no son válidos." }, { status: 400 });
    }
    cashReceivedCents = Math.round(rawCash * 100);
    qrReceivedCents = Math.round(rawQr * 100);
    const receivedCents = cashReceivedCents + qrReceivedCents;
    if (receivedCents > 100_000_000) {
      return NextResponse.json({ error: "El importe total recibido no puede exceder Bs 1.000.000." }, { status: 400 });
    }
    paid = receivedCents / 100;
    method =
      cashReceivedCents > 0 && qrReceivedCents > 0
        ? "MIXTO"
        : qrReceivedCents > 0
          ? "TRANSFERENCIA"
          : "EFECTIVO";
  } else {
    const rawMethod = body.method;
    const rawPaid = body.paid;
    if (
      !isPaymentMethod(rawMethod) ||
      typeof rawPaid !== "number" ||
      !Number.isFinite(rawPaid) ||
      rawPaid < 0 ||
      rawPaid > 1_000_000 ||
      Math.round(rawPaid * 100) / 100 !== rawPaid
    ) {
      return NextResponse.json({ error: "Forma de pago o monto recibido inválidos." }, { status: 400 });
    }
    method = rawMethod;
    paid = rawPaid;
    if (method === "EFECTIVO") cashReceivedCents = Math.round(paid * 100);
    if (method === "TRANSFERENCIA") qrReceivedCents = Math.round(paid * 100);
  }
  const customerId =
    "customerId" in body && body.customerId !== null ? body.customerId : null;
  if (
    customerId !== null &&
    (typeof customerId !== "number" ||
      !Number.isSafeInteger(customerId) ||
      customerId <= 0)
  ) {
    return NextResponse.json({ error: "El cliente seleccionado no es válido." }, { status: 400 });
  }
  // Nombre escrito sin CI: no hay cliente registrado, pero la venta debe conservarlo.
  const typedName =
    "customerName" in body && typeof body.customerName === "string"
      ? body.customerName.trim().slice(0, 150)
      : "";
  // CI de un cliente escrito sin internet, que no llegó a registrarse: queda en la venta.
  const typedDocument =
    "customerDocument" in body && typeof body.customerDocument === "string"
      ? body.customerDocument.trim().slice(0, 20).toUpperCase() || null
      : null;
  const typedDocumentType =
    "documentType" in body && typeof body.documentType === "string" && ["CI", "CEX", "PAS", "OD", "NIT"].includes(body.documentType)
      ? body.documentType
      : "CI";
  // Una venta hecha sin internet llega tarde y conserva la hora en que se cobró.
  const ocurrido = fechaDelEnvio(request);
  if (method === "CREDITO" && (customerId === null || paid !== 0)) {
    return NextResponse.json({ error: "Las ventas a crédito requieren un cliente y no reciben pago inicial." }, { status: 400 });
  }
  const rawDueDate = "dueDate" in body ? body.dueDate : null;
  let dueDate: Date | null = null;
  if (method === "CREDITO" && rawDueDate !== null && rawDueDate !== undefined) {
    if (
      typeof rawDueDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(rawDueDate)
    ) {
      return NextResponse.json({ error: "La fecha de vencimiento no es válida." }, { status: 400 });
    }
    dueDate = new Date(`${rawDueDate}T12:00:00-04:00`);
    const boliviaToday = getBoliviaDateValue(ocurrido ?? new Date());
    if (
      Number.isNaN(dueDate.getTime()) ||
      dueDate.toISOString().slice(0, 10) !== rawDueDate ||
      rawDueDate < boliviaToday
    ) {
      return NextResponse.json({ error: "La fecha de vencimiento debe ser hoy o posterior." }, { status: 400 });
    }
  } else if (method !== "CREDITO" && rawDueDate !== null && rawDueDate !== undefined) {
    return NextResponse.json({ error: "La fecha de vencimiento solo aplica a ventas a crédito." }, { status: 400 });
  }

  // Marca del cobro: si la pantalla reintenta el mismo, se devuelve la venta ya guardada.
  const requestId =
    "requestId" in body && typeof body.requestId === "string" && /^[A-Za-z0-9-]{16,64}$/.test(body.requestId)
      ? body.requestId
      : null;

  try {
    // Configuración contable: se lee una vez, fuera de la transacción, para sus dos asientos.
    const journal = await loadJournalContext(prisma);
    const sale = await runSaleTransaction(
      async (transaction) => {
        if (requestId) {
          const record = await transaction.auditoriaSystem.findFirst({
            where: {
              tabla: "facturas",
              accion: "CREAR_VENTA",
              idUsuario: userId,
              datosDespues: { path: ["envio"], equals: requestId },
            },
            select: { registroId: true },
          });
          const saved = record?.registroId
            ? await transaction.factura.findUnique({
                where: { id: record.registroId },
                select: { id: true, fecha: true, montoTotal: true, cambio: true, metodoPago: true },
              })
            : null;
          if (saved) {
            return {
              id: saved.id,
              fecha: saved.fecha,
              total: Number(saved.montoTotal),
              cambio: Number(saved.cambio),
              credit: saved.metodoPago === "CREDITO",
            };
          }
        }

        const [user, cashier, customer] = await Promise.all([
          transaction.usuario.findFirst({
            where: { id: userId, estado: "ACTIVO" },
            select: { id: true },
          }),
          transaction.cajaSesion.findFirst({
            where: { idUsuario: userId, estado: "ABIERTA" },
            orderBy: { fechaApertura: "desc" },
            select: { id: true, sucursalId: true },
          }),
          customerId === null
            ? Promise.resolve(null)
            : transaction.cliente.findFirst({
                where: { id: customerId, estado: "ACTIVO" },
                select: { id: true, nombre: true, nitCi: true, tipoDocumento: true },
              }),
        ]);
        if (!user) throw new SaleError("El usuario ya no está activo.", 401);
        if (!cashier) throw new SaleError("Abre una caja antes de iniciar una venta.", 409);
        if (otherBranchCashier(request, cashier.sucursalId)) throw new SaleError(otherBranchMessage, 409);
        if (customerId !== null && !customer) {
          throw new SaleError("El cliente ya no está disponible.", 409);
        }

        const products = await transaction.producto.findMany({
          where: {
            id: { in: Array.from(quantities.keys()) },
            estado: "ACTIVO",
            soloCompra: false,
          },
          select: {
            id: true,
            nombre: true,
            precioVenta: true,
            precioCompra: true,
            controlInventario: true,
            granel: true,
          },
        });
        if (products.length !== quantities.size) {
          throw new SaleError("Uno o más productos ya no están disponibles.", 409);
        }

        const branchPrices = await getBranchPrices(cashier.sucursalId, products.map(({ id }) => id), transaction);
        let totalCents = 0;
        const lineItems = products.map((product) => {
          const quantity = quantities.get(product.id)!;
          if (!product.granel && !Number.isInteger(quantity)) {
            throw new SaleError(`${product.nombre} solo se vende en unidades enteras.`, 400);
          }
          const unitPriceCents = Math.round((branchPrices.get(product.id) ?? Number(product.precioVenta)) * 100);
          const grossSubtotalCents = Math.round(unitPriceCents * quantity);
          const lineDiscount = lineDiscounts.get(product.id);
          const lineDiscountCents = lineDiscount
            ? lineDiscount.mode === "PORCENTAJE"
              ? Math.round(grossSubtotalCents * lineDiscount.value / 100)
              : Math.round(lineDiscount.value * 100)
            : 0;
          if (lineDiscountCents >= grossSubtotalCents) {
            throw new SaleError(`El descuento de ${product.nombre} no puede cubrir el subtotal.`, 400);
          }
          const subtotalCents = grossSubtotalCents - lineDiscountCents;
          totalCents += subtotalCents;
          return {
            product,
            quantity,
            unitPriceCents,
            subtotalCents,
            discountMode: lineDiscount?.mode ?? null,
            discountValue: lineDiscount ? new Prisma.Decimal(lineDiscount.value.toFixed(2)) : null,
          };
        });

        if (totalCents <= 0) throw new SaleError("El total de la venta debe ser mayor a cero.", 400);
        const discountCents =
          discountMode === "PORCENTAJE"
            ? Math.round(totalCents * discountValue / 100)
            : Math.round(discountValue * 100);
        if (discountCents >= totalCents) {
          throw new SaleError("El descuento debe ser menor al total de la venta.", 400);
        }
        const netTotalCents = totalCents - discountCents;
        const paidCents = Math.round(paid * 100);
        if (method !== "CREDITO" && paidCents < netTotalCents) {
          throw new SaleError("El monto recibido no cubre el total.", 400);
        }
        if (
          !paymentBreakdownProvided &&
          method !== "EFECTIVO" &&
          method !== "CREDITO" &&
          paidCents !== netTotalCents
        ) {
          throw new SaleError("Para pagos electrónicos, el monto debe coincidir con el total.", 400);
        }
        const changeCents = Math.max(0, paidCents - netTotalCents);
        if (paymentBreakdownProvided && changeCents > cashReceivedCents) {
          throw new SaleError("El cambio debe ser menor o igual al efectivo recibido.", 400);
        }

        const total = new Prisma.Decimal((netTotalCents / 100).toFixed(2));
        const discount = new Prisma.Decimal((discountCents / 100).toFixed(2));
        const paidAmount = new Prisma.Decimal(paid.toFixed(2));
        const change = new Prisma.Decimal((changeCents / 100).toFixed(2));
        const cashAmount = new Prisma.Decimal((cashReceivedCents / 100).toFixed(2));
        const qrAmount = new Prisma.Decimal((qrReceivedCents / 100).toFixed(2));
        const netCashAmount = new Prisma.Decimal(
          (Math.max(0, cashReceivedCents - changeCents) / 100).toFixed(2),
        );
        const invoice = await transaction.factura.create({
          data: {
            idCliente: customer?.id,
            nitCi: customer?.nitCi ?? typedDocument,
            nombreCliente: customer?.nombre ?? (typedName || "Consumidor final"),
            tipoDocumento: customer?.tipoDocumento ?? typedDocumentType,
            ...(ocurrido ? { fecha: ocurrido, createdAt: ocurrido } : {}),
            total,
            descuento: discount,
            montoTotal: total,
            montoPago: paidAmount,
            cambio: change,
            metodoPago: method,
            montoEfectivo: paymentBreakdownProvided
              ? cashAmount
              : method === "EFECTIVO"
                ? paidAmount
                : null,
            montoTransferencia: paymentBreakdownProvided
              ? qrAmount
              : method === "TRANSFERENCIA"
                ? paidAmount
                : null,
            // Lo escrito en dólares y el tipo de cambio con que se convirtió.
            montoEfectivoUsd: cashUsd || null,
            montoQrUsd: qrUsd || null,
            tipoCambio: cashUsd || qrUsd ? usdRate : null,
            estado: "EMITIDA",
            tipoVenta: "NOTA_VENTA",
            idUsuario: userId,
            idCajaSesion: cashier.id,
            sucursalId: cashier.sucursalId,
          },
          select: { id: true, fecha: true, montoTotal: true, cambio: true },
        });

        // Como en CHAVIX, la nota de venta sale numerada "NV-" + id (no consume el contador de facturas).
        await transaction.factura.update({
          where: { id: invoice.id },
          data: { numeroFactura: `NV-${String(invoice.id).padStart(6, "0")}` },
        });

        // Detalle y movimientos se juntan y se guardan en un solo viaje cada uno.
        const details: Prisma.DetalleFacturaCreateManyInput[] = [];
        const movements: Prisma.MovimientoInventarioCreateManyInput[] = [];
        for (const line of lineItems) {
          if (line.product.controlInventario) continue;
          details.push({
              idFactura: invoice.id,
              idProducto: line.product.id,
              cantidad: new Prisma.Decimal(line.quantity.toFixed(3)),
              precioUnitario: new Prisma.Decimal((line.unitPriceCents / 100).toFixed(2)),
              descuentoTipo: line.discountMode,
              descuentoValor: line.discountValue,
              subtotal: new Prisma.Decimal((line.subtotalCents / 100).toFixed(2)),
          });
        }

        // Asiento como en CHAVIX: Caja contra Ventas y Débito Fiscal IVA (13 % incluido).
        // La venta a crédito va a Cuentas por cobrar, para que su cobro posterior cuadre.
        const vat = splitVat(total);
        await createAutomaticJournalEntry(transaction, {
          date: invoice.fecha,
          description: `Venta Factura #${invoice.id} - ${customer?.nombre ?? (typedName || "Consumidor Final")}`,
          reference: `FACT-${invoice.id}`,
          branchId: cashier.sucursalId,
          lines: [
            ...(method === "CREDITO"
              ? [{ accountKey: "cuentas_por_cobrar" as const, debit: total }]
              : paymentBreakdownProvided
                ? [
                    { accountKey: "ventas_efectivo" as const, debit: netCashAmount },
                    { accountKey: "ventas_banco" as const, debit: qrAmount },
                  ]
                : [{ accountKey: method === "EFECTIVO" ? "ventas_efectivo" as const : "ventas_banco" as const, debit: total }]
            ).map((line) => ({ ...line, gloss: `Cobro Factura #${invoice.id}` })),
            { accountKey: "ventas_ingreso", credit: vat.base, gloss: "Ingreso por ventas" },
            { accountKey: "debito_fiscal", credit: vat.vat, gloss: "IVA Débito Fiscal" },
          ],
        }, journal);

        if (method === "CREDITO") {
          if (!customer) throw new SaleError("Selecciona un cliente para registrar la deuda.", 400);
          await transaction.cuentasPorCobrar.create({
            data: {
              idCliente: customer.id,
              idFactura: invoice.id,
              monto: total,
              montoPagado: new Prisma.Decimal(0),
              saldo: total,
              fechaVencimiento: dueDate,
              estado: "PENDIENTE",
              ...(ocurrido ? { createdAt: ocurrido } : {}),
            },
          });
        }

        if (!cashier.sucursalId) {
          throw new SaleError("La caja no está asociada a una sucursal.", 409);
        }

        const stockedIds = lineItems.filter((line) => line.product.controlInventario).map((line) => line.product.id);
        const stocks = stockedIds.length
          ? await transaction.stock.findMany({
              where: { idProducto: { in: stockedIds }, sucursalId: cashier.sucursalId },
              select: { id: true, idProducto: true, cantidadDisponible: true, stockTotal: true },
            })
          : [];
        const sellExpired = (await transaction.configuracion.findUnique({ where: { clave: "vender_vencidos" } }))?.valor === "1";
        const lotsByProduct = stockedIds.length
          ? await findBranchLotStocksByProduct(transaction, stockedIds, cashier.sucursalId)
          : new Map<number, never[]>();

        // El stock de todos los productos se descuenta al final en un solo viaje.
        const stockDecrements: { id: number; quantity: Prisma.Decimal; name: string }[] = [];
        const lotDecrements: { id: number; quantity: Prisma.Decimal; name: string }[] = [];

        for (const line of lineItems) {
          if (!line.product.controlInventario) continue;

          const stock = stocks.find((row) => row.idProducto === line.product.id);
          if (!stock) {
            throw new SaleError(`No hay inventario registrado para ${line.product.nombre}.`, 409);
          }

          const quantity = new Prisma.Decimal(line.quantity.toFixed(3));
          const trackedLots = lotsByProduct.get(line.product.id) ?? [];
          const trackedQuantity = trackedLots.reduce(
            (total, lot) => total.plus(lot.cantidad),
            new Prisma.Decimal(0),
          );
          const previous = new Prisma.Decimal(stock.cantidadDisponible);
          if (trackedQuantity.gt(previous)) {
            throw new SaleError(
              `Las cantidades por lote de ${line.product.nombre} superan la existencia registrada.`,
              409,
            );
          }
          const untrackedAvailable = previous.minus(trackedQuantity);
          const chosenLot = chosenLots.get(line.product.id);
          const untrackedUsed = chosenLot
            ? new Prisma.Decimal(0)
            : quantity.lt(untrackedAvailable)
              ? quantity
              : untrackedAvailable;
          const lotDemand = quantity.minus(untrackedUsed);
          const { portions: lotPortions, remaining: lotRemaining } = takeFromLots(
            chosenLot ? trackedLots.filter((item) => item.lote.id === chosenLot) : trackedLots,
            lotDemand,
            ocurrido ?? new Date(),
            sellExpired,
          );
          if (lotRemaining.gt(0)) {
            throw new SaleError(
              `El stock disponible en lotes${sellExpired ? "" : " vigentes"} es insuficiente para ${line.product.nombre}.`,
              409,
            );
          }

          stockDecrements.push({ id: stock.id, quantity, name: line.product.nombre });
          for (const part of lotPortions) {
            lotDecrements.push({ id: part.stockLotId, quantity: part.cantidad, name: line.product.nombre });
          }

          const movementParts = [
            ...(untrackedUsed.gt(0)
              ? [{ idLote: null, numeroLote: null, fechaVencimiento: null, cantidad: untrackedUsed }]
              : []),
            ...lotPortions,
          ];
          let remainingSubtotalCents = line.subtotalCents;
          for (const [index, part] of movementParts.entries()) {
            const partSubtotalCents =
              index === movementParts.length - 1
                ? remainingSubtotalCents
                : Math.floor(line.unitPriceCents * Number(part.cantidad));
            remainingSubtotalCents -= partSubtotalCents;
            details.push({
                idFactura: invoice.id,
                idProducto: line.product.id,
                idLote: part.idLote,
                cantidad: part.cantidad,
                precioUnitario: new Prisma.Decimal((line.unitPriceCents / 100).toFixed(2)),
                descuentoTipo: line.discountMode,
                descuentoValor: line.discountValue,
                subtotal: new Prisma.Decimal((partSubtotalCents / 100).toFixed(2)),
            });
          }

          let movementStock = previous;
          for (const part of movementParts) {
            const next = movementStock.minus(part.cantidad);
            movements.push({
                tipo: "SALIDA",
                subtipo: "VENTA",
                motivo: "Venta de supermercado",
                tipoDocumento: "NOTA_VENTA",
                idProducto: line.product.id,
                cantidad: part.cantidad,
                stockAnterior: movementStock,
                stockPosterior: next,
                documentoReferencia: `Venta #${invoice.id}`,
                idUsuario: userId,
                idLote: part.idLote,
                numeroLote: part.numeroLote,
                fechaVencimientoLote: part.fechaVencimiento,
                sucursalId: cashier.sucursalId,
                ...(ocurrido ? { createdAt: ocurrido } : {}),
            });
            movementStock = next;
          }
        }

        if (stockDecrements.length) {
          const changed = await transaction.$queryRaw<{ id: number }[]>`
            UPDATE "stock" AS s
            SET "cantidad_disponible" = s."cantidad_disponible" - v.quantity,
                "stock_total" = s."stock_total" - v.quantity
            FROM (VALUES ${Prisma.join(
              stockDecrements.map((item) => Prisma.sql`(${item.id}::int, ${item.quantity.toFixed(3)}::numeric)`),
            )}) AS v(id, quantity)
            WHERE s."id" = v.id AND s."cantidad_disponible" >= v.quantity AND s."stock_total" >= v.quantity
            RETURNING s."id"`;
          if (changed.length !== stockDecrements.length) {
            const done = new Set(changed.map((row) => row.id));
            const missing = stockDecrements.find((item) => !done.has(item.id));
            throw new SaleError(`Inventario insuficiente para ${missing?.name ?? "uno de los productos"}.`, 409);
          }
        }

        if (lotDecrements.length) {
          const changed = await transaction.$queryRaw<{ id: number }[]>`
            UPDATE "stock_lotes" AS s
            SET "cantidad" = s."cantidad" - v.quantity
            FROM (VALUES ${Prisma.join(
              lotDecrements.map((item) => Prisma.sql`(${item.id}::int, ${item.quantity.toFixed(3)}::numeric)`),
            )}) AS v(id, quantity)
            WHERE s."id" = v.id AND s."cantidad" >= v.quantity
            RETURNING s."id"`;
          if (changed.length !== lotDecrements.length) {
            const done = new Set(changed.map((row) => row.id));
            const missing = lotDecrements.find((item) => !done.has(item.id));
            throw new SaleError(`El stock del lote de ${missing?.name ?? "un producto"} cambió. Vuelve a cobrar.`, 409);
          }
        }

        await transaction.detalleFactura.createMany({ data: details });
        if (movements.length) await transaction.movimientoInventario.createMany({ data: movements });

        const cost = lineItems.reduce(
          (sum, line) => sum.plus(new Prisma.Decimal(line.product.precioCompra).mul(line.quantity)),
          new Prisma.Decimal(0),
        );
        if (!cost.isZero()) {
          // Extra de ORBIX (CHAVIX define la cuenta 6.1.01 pero no genera este asiento).
          await createAutomaticJournalEntry(transaction, {
            date: invoice.fecha,
            description: `Costo de venta #${invoice.id}`,
            reference: `NOTA_VENTA_COSTO#${invoice.id}`,
            branchId: cashier.sucursalId,
            lines: [
              { accountKey: "costo_ventas", debit: cost, credit: new Prisma.Decimal(0) },
              { accountKey: "inventario", debit: new Prisma.Decimal(0), credit: cost },
            ],
          }, journal);
        }

        await transaction.cajaSesion.update({
          where: { id: cashier.id },
          data: {
            totalVentas: { increment: total },
            cantidadVentas: { increment: 1 },
          },
        });
        if (requestId) {
          await transaction.auditoriaSystem.create({
            data: {
              tabla: "facturas",
              accion: "CREAR_VENTA",
              ip: ipDePeticion(request),
              registroId: invoice.id,
              idUsuario: userId,
              datosDespues: { envio: requestId, total: netTotalCents / 100 },
            },
          });
        }

        return {
          id: invoice.id,
          fecha: invoice.fecha,
          total: Number(invoice.montoTotal),
          cambio: Number(invoice.cambio),
          credit: method === "CREDITO",
        };
      },
      // Una venta grande necesita más tiempo que los 30 s habituales.
      { timeout: 30_000 + quantities.size * 500 },
    );

    return NextResponse.json({ sale }, { status: 201 });
  } catch (error) {
    if (error instanceof SaleError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof BusySalesError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    throw error;
  }
}

// Si la pantalla repite un envío guardado sin internet, no se registra dos veces.
export const POST = sinDuplicar(registrarVenta);
