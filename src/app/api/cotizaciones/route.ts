import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { fechaDelEnvio, sinDuplicar } from "@/lib/offline/servidor";

class QuoteError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "QuoteError";
  }
}

export async function GET() {
  const access = await requirePermission("cotizaciones", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const [branchAccess, customers, seller] = await Promise.all([
    getBranchAccess(access.userId),
    prisma.cliente.findMany({
      where: { estado: "ACTIVO" },
      orderBy: { nombre: "asc" },
      take: 500,
      select: { id: true, nombre: true, nitCi: true, telefono: true },
    }),
    prisma.usuario.findUnique({
      where: { id: access.userId },
      select: { nombre: true, apellidos: true },
    }),
  ]);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branches = branchAccess.branches.map(({ id, nombre }) => ({ sucursal: { id, nombre } }));
  const branchIds = branchAccess.branchIds;
  const branchNames = new Map(branches.map(({ sucursal }) => [sucursal.id, sucursal.nombre]));
  const [products, quotes] = await Promise.all([
    branchIds.length
      ? prisma.producto.findMany({
          where: { estado: "ACTIVO", soloCompra: false },
          orderBy: { nombre: "asc" },
          take: 500,
          select: {
            id: true,
            nombre: true,
            codigo: true,
            codigoBarras: true,
            granel: true,
            controlInventario: true,
            precioVenta: true,
            unidadMedida: { select: { nombre: true, abreviatura: true } },
            marca: { select: { nombre: true } },
            lotes: {
              where: { sucursalId: { in: branchIds }, estado: "ACTIVO", fechaVencimiento: { not: null } },
              orderBy: { fechaVencimiento: "asc" },
              select: { fechaVencimiento: true, stockLotes: { select: { cantidad: true } } },
            },
            stock: {
              where: { sucursalId: { in: branchIds } },
              select: { sucursalId: true, cantidadDisponible: true },
            },
          },
        })
      : Promise.resolve([]),
    branchIds.length
      ? prisma.cotizacion.findMany({
        where: { sucursalId: { in: branchIds } },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          id: true,
          nroCotizacion: true,
          idCliente: true,
          nitCi: true,
          nombreCliente: true,
          glosa: true,
          importe: true,
          descuento: true,
          estado: true,
          tipoCambio: true,
          formaPago: true,
          ofertaValida: true,
          disposicionEntrega: true,
          lugarEntrega: true,
          total: true,
          createdAt: true,
          sucursalId: true,
          detalles: {
            select: {
              idProducto: true,
              cantidad: true,
              precioUnitario: true,
              subtotal: true,
              producto: { select: { nombre: true } },
            },
          },
        },
      })
      : Promise.resolve([]),
  ]);

  return NextResponse.json({
    branches: branches.map(({ sucursal }) => sucursal),
    customers,
    seller: seller ? `${seller.nombre} ${seller.apellidos ?? ""}`.trim() : "",
    products: products.map(({ precioVenta, unidadMedida, stock, marca, lotes, ...product }) => ({
      ...product,
      marca: marca?.nombre ?? null,
      vencimiento:
        lotes.find((lot) => lot.stockLotes.some((item) => Number(item.cantidad) > 0))
          ?.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
      precioVenta: Number(precioVenta),
      unidad:
        unidadMedida?.abreviatura ||
        unidadMedida?.nombre ||
        "UN",
      stockByBranch: stock.map((item) => ({
        sucursalId: item.sucursalId,
        disponible: Number(item.cantidadDisponible),
      })),
    })),
    quotes: quotes.map((quote) => ({
      ...quote,
      importe: Number(quote.importe),
      descuento: Number(quote.descuento),
      tipoCambio: Number(quote.tipoCambio),
      total: Number(quote.total),
      sucursal: { nombre: branchNames.get(quote.sucursalId ?? -1) ?? "—" },
      detalles: quote.detalles.map((detail) => ({
        ...detail,
        cantidad: Number(detail.cantidad),
        precioUnitario: Number(detail.precioUnitario),
        subtotal: Number(detail.subtotal),
      })),
    })),
  });
}

async function registrar(request: Request) {
  const access = await requirePermission("cotizaciones", "CREAR");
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
    !("branchId" in body) ||
    typeof body.branchId !== "number" ||
    !Number.isSafeInteger(body.branchId) ||
    body.branchId <= 0 ||
    !("items" in body) ||
    !Array.isArray(body.items) ||
    body.items.length === 0 ||
    body.items.length > 100
  ) {
    return NextResponse.json({ error: "Selecciona la sucursal y al menos un producto." }, { status: 400 });
  }
  if (
    ("nitCi" in body && body.nitCi !== null && typeof body.nitCi !== "string") ||
    ("customerName" in body && body.customerName !== null && typeof body.customerName !== "string") ||
    ("glosa" in body && body.glosa !== null && typeof body.glosa !== "string") ||
    ("paymentTerms" in body && body.paymentTerms !== null && typeof body.paymentTerms !== "string") ||
    ("offerValidity" in body && body.offerValidity !== null && typeof body.offerValidity !== "string") ||
    ("deliveryTerms" in body && body.deliveryTerms !== null && typeof body.deliveryTerms !== "string") ||
    ("deliveryLocation" in body && body.deliveryLocation !== null && typeof body.deliveryLocation !== "string")
  ) {
    return NextResponse.json({ error: "Los datos del cliente o las condiciones de la cotización no son válidos." }, { status: 400 });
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
      Math.round(item.quantity * 100) / 100 !== item.quantity
    ) {
      return NextResponse.json({ error: "Hay un producto o cantidad inválida." }, { status: 400 });
    }
    const quantity = (quantities.get(item.productId) ?? 0) + item.quantity;
    if (quantity > 100_000) {
      return NextResponse.json({ error: "La cantidad por producto supera el límite." }, { status: 400 });
    }
    quantities.set(item.productId, quantity);
  }

  const customerId =
    "customerId" in body && body.customerId !== null ? body.customerId : null;
  if (
    customerId !== null &&
    (typeof customerId !== "number" || !Number.isSafeInteger(customerId) || customerId <= 0)
  ) {
    return NextResponse.json({ error: "El cliente seleccionado no es válido." }, { status: 400 });
  }
  const glosa =
    "glosa" in body && typeof body.glosa === "string"
      ? body.glosa.trim().slice(0, 500) || null
      : null;
  const nitCi =
    "nitCi" in body && typeof body.nitCi === "string"
      ? body.nitCi.trim().slice(0, 50) || null
      : null;
  const customerName =
    "customerName" in body && typeof body.customerName === "string"
      ? body.customerName.trim().slice(0, 200) || null
      : null;
  const rawDiscount = "discount" in body ? body.discount : 0;
  const rawExchangeRate = "exchangeRate" in body ? body.exchangeRate : 6.96;
  if (
    typeof rawDiscount !== "number" ||
    !Number.isFinite(rawDiscount) ||
    rawDiscount < 0 ||
    rawDiscount > 1_000_000 ||
    Math.round(rawDiscount * 100) / 100 !== rawDiscount ||
    typeof rawExchangeRate !== "number" ||
    !Number.isFinite(rawExchangeRate) ||
    rawExchangeRate <= 0 ||
    rawExchangeRate > 1_000_000 ||
    Math.round(rawExchangeRate * 100) / 100 !== rawExchangeRate
  ) {
    return NextResponse.json({ error: "El descuento o el tipo de cambio no son válidos." }, { status: 400 });
  }
  const quoteConditions = {
    formaPago:
      "paymentTerms" in body && typeof body.paymentTerms === "string"
        ? body.paymentTerms.trim().slice(0, 100) || null
        : null,
    ofertaValida:
      "offerValidity" in body && typeof body.offerValidity === "string"
        ? body.offerValidity.trim().slice(0, 100) || null
        : null,
    disposicionEntrega:
      "deliveryTerms" in body && typeof body.deliveryTerms === "string"
        ? body.deliveryTerms.trim().slice(0, 200) || null
        : null,
    lugarEntrega:
      "deliveryLocation" in body && typeof body.deliveryLocation === "string"
        ? body.deliveryLocation.trim().slice(0, 250) || null
        : null,
  };

  try {
    const quote = await prisma.$transaction(
      async (transaction) => {
        const [branch, customer, products] = await Promise.all([
          transaction.sucursal.findFirst({
            where: { id: body.branchId as number, estado: 1 },
            select: { id: true, estado: true },
          }),
          customerId === null
            ? Promise.resolve(null)
            : transaction.cliente.findFirst({
                where: { id: customerId as number, estado: "ACTIVO" },
                select: { id: true, nombre: true, nitCi: true },
              }),
          transaction.producto.findMany({
            where: {
              id: { in: Array.from(quantities.keys()) },
              estado: "ACTIVO",
              soloCompra: false,
            },
            select: { id: true, nombre: true, precioVenta: true, granel: true },
          }),
        ]);
        if (!branchAccess.branchIds.includes(body.branchId as number) || !branch || branch.estado !== 1) {
          throw new QuoteError("No tienes acceso a esta sucursal.", 403);
        }
        if (customerId !== null && !customer) {
          throw new QuoteError("El cliente ya no está disponible.", 409);
        }
        if (products.length !== quantities.size) {
          throw new QuoteError("Uno o más productos ya no están disponibles.", 409);
        }

        let totalCents = 0;
        const lines = products.map((product) => {
          const quantity = quantities.get(product.id)!;
          if (!product.granel && !Number.isInteger(quantity)) {
            throw new QuoteError(`${product.nombre} solo se cotiza en unidades enteras.`, 400);
          }
          const unitPriceCents = Math.round(Number(product.precioVenta) * 100);
          const subtotalCents = Math.round(unitPriceCents * quantity);
          totalCents += subtotalCents;
          return {
            idProducto: product.id,
            cantidad: new Prisma.Decimal(quantity.toFixed(2)),
            precioUnitario: new Prisma.Decimal((unitPriceCents / 100).toFixed(2)),
            subtotal: new Prisma.Decimal((subtotalCents / 100).toFixed(2)),
          };
        });
        if (!Number.isSafeInteger(totalCents) || totalCents <= 0) {
          throw new QuoteError("El total de la cotización debe ser mayor a cero.", 400);
        }
        const discountCents = Math.round(rawDiscount * 100);
        if (discountCents > totalCents) {
          throw new QuoteError("El descuento no puede superar el importe de la cotización.", 400);
        }
        const finalTotalCents = totalCents - discountCents;

        const created = await transaction.cotizacion.create({
          data: {
            idCliente: customer?.id,
            nitCi: customer?.nitCi ?? nitCi,
            nombreCliente: customer?.nombre ?? customerName ?? "Consumidor final",
            glosa,
            importe: new Prisma.Decimal((totalCents / 100).toFixed(2)),
            descuento: new Prisma.Decimal(rawDiscount.toFixed(2)),
            total: new Prisma.Decimal((finalTotalCents / 100).toFixed(2)),
            tipoCambio: new Prisma.Decimal(rawExchangeRate.toFixed(2)),
            ...quoteConditions,
            estado: "VIGENTE",
            createdAt: fechaDelEnvio(request),
            idUsuario: access.userId,
            sucursalId: branch.id,
            detalles: { create: lines },
          },
          select: { id: true },
        });
        const number = `COT-${String(created.id).padStart(6, "0")}`;
        await transaction.cotizacion.update({
          where: { id: created.id },
          data: { nroCotizacion: number },
        });
        return {
          id: created.id,
          nroCotizacion: number,
          total: finalTotalCents / 100,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return NextResponse.json({ quote }, { status: 201 });
  } catch (error) {
    if (error instanceof QuoteError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}

export const POST = sinDuplicar(registrar);
