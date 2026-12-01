import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

class OrderMutationError extends Error {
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
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const order = await prisma.pedido.findUnique({
    where: { id },
    include: {
      detalles: true,
    },
  });
  if (!order) return NextResponse.json({ error: "Pedido no encontrado." }, { status: 404 });
  return NextResponse.json({
    order: {
      ...order,
      total: Number(order.total),
      descuento: Number(order.descuento),
      detalles: order.detalles.map((detail) => ({
        idProducto: detail.idProducto,
        cantidad: detail.cantidad,
        precioUnitario: Number(detail.precioUnitario),
        subtotal: Number(detail.subtotal),
        fechaVencimiento: detail.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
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
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("items" in body) || !Array.isArray(body.items)) {
    return NextResponse.json({ error: "Incluye al menos un producto." }, { status: 400 });
  }
  try {
    const result = await prisma.$transaction(async (transaction) => {
      const order = await transaction.pedido.findUnique({ where: { id } });
      if (!order) throw new OrderMutationError("Pedido no encontrado.", 404);
      if (order.estado !== "PENDIENTE") throw new OrderMutationError("Solo se pueden editar pedidos pendientes.", 409);

      let subtotalCents = 0;
      const details = [];
      const items = body.items as unknown[];
      for (const item of items) {
        if (!item || typeof item !== "object" || !("productId" in item) || !("quantity" in item) || !("unitCost" in item)) {
          throw new OrderMutationError("Hay una línea inválida.", 400);
        }
        if (typeof item.productId !== "number" || !Number.isSafeInteger(item.productId) || item.productId <= 0 ||
            typeof item.quantity !== "number" || !Number.isSafeInteger(item.quantity) || item.quantity <= 0 ||
            typeof item.unitCost !== "number" || !Number.isFinite(item.unitCost) || item.unitCost <= 0) {
          throw new OrderMutationError("Hay una cantidad o costo inválido.", 400);
        }
        const unitCents = Math.round(item.unitCost * 100);
        const quantity = item.quantity;
        subtotalCents += unitCents * quantity;
        details.push({
          idProducto: item.productId,
          cantidad: quantity,
          precioUnitario: new Prisma.Decimal((unitCents / 100).toFixed(2)),
          subtotal: new Prisma.Decimal((unitCents * quantity / 100).toFixed(2)),
          fechaVencimiento: "expiryDate" in item && typeof item.expiryDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.expiryDate)
            ? new Date(`${item.expiryDate}T12:00:00.000Z`)
            : null,
        });
      }
      const supplierName = "supplierName" in body && typeof body.supplierName === "string" ? body.supplierName.trim().slice(0, 200) : order.proveedor;
      const discount = "discount" in body && typeof body.discount === "number" ? body.discount : 0;
      if (discount < 0 || Math.round(discount * 100) / 100 !== discount) throw new OrderMutationError("El descuento no es válido.", 400);
      const payableCents = Math.max(0, subtotalCents - Math.round(discount * 100));
      await transaction.detallePedido.deleteMany({ where: { idPedido: id } });
      await transaction.detallePedido.createMany({ data: details.map((detail) => ({ ...detail, idPedido: id })) });
      await transaction.pedido.update({
        where: { id },
        data: {
          proveedor: supplierName || order.proveedor,
          observacion: "observation" in body && typeof body.observation === "string" ? body.observation.trim().slice(0, 500) || null : order.observacion,
          descuento: new Prisma.Decimal((Math.round(discount * 100) / 100).toFixed(2)),
          total: new Prisma.Decimal((payableCents / 100).toFixed(2)),
        },
      });
      return { id, total: payableCents / 100 };
    });
    return NextResponse.json({ order: result });
  } catch (error) {
    if (error instanceof OrderMutationError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requirePermission("compras", "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id: idValue } = await context.params;
  const id = Number(idValue);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const order = await prisma.pedido.findUnique({
    where: { id },
    include: { detalles: true },
  });
  if (!order) return NextResponse.json({ error: "Pedido no encontrado." }, { status: 404 });
  if (order.estado !== "PENDIENTE") return NextResponse.json({ error: "Solo se puede convertir un pedido pendiente." }, { status: 409 });
  await prisma.pedido.update({ where: { id }, data: { estado: "CONVERTIDO" } });
  return NextResponse.json({
    success: true,
    purchaseDraft: {
      supplierId: order.idProveedor,
      supplierName: order.proveedor,
      observation: order.observacion,
      discount: Number(order.descuento),
      items: order.detalles.map((detail) => ({
        productId: detail.idProducto,
        quantity: detail.cantidad,
        unitCost: Number(detail.precioUnitario),
        expiryDate: detail.fechaVencimiento?.toISOString().slice(0, 10) ?? "",
      })),
    },
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requirePermission("compras", "ELIMINAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id: idValue } = await context.params;
  const id = Number(idValue);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const order = await prisma.pedido.findUnique({ where: { id } });
  if (!order) return NextResponse.json({ error: "Pedido no encontrado." }, { status: 404 });
  if (order.estado !== "PENDIENTE") {
    return NextResponse.json({ error: "Solo se pueden anular pedidos pendientes." }, { status: 409 });
  }
  await prisma.pedido.update({ where: { id }, data: { estado: "ANULADO" } });
  return NextResponse.json({ success: true, orderId: id });
}
