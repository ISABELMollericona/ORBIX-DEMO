import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { isPedidoItemArray, isValidDateOnly, isValidOrderDiscount } from "@/lib/purchase-orders";
import { isComplete, receivedByOrder } from "../received";
import { conflictMessage, isTransactionConflict, runInventoryTransaction } from "@/lib/inventory-transaction";

class OrderMutationError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requirePermission("compras_pedidos", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id: idValue } = await context.params;
  const id = Number(idValue);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const order = await prisma.pedido.findUnique({
    where: { id },
    include: {
      detalles: { where: { activo: true } },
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
  const access = await requirePermission("compras_pedidos", "EDITAR");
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
  if (!body || typeof body !== "object" || Array.isArray(body) || !("items" in body)) {
    return NextResponse.json({ error: "Incluye al menos un producto." }, { status: 400 });
  }
  const items = body.items;
  if (!isPedidoItemArray(items)) {
    return NextResponse.json({ error: "Incluye al menos un producto válido." }, { status: 400 });
  }
  if ("supplierId" in body &&
      (typeof body.supplierId !== "number" || !Number.isSafeInteger(body.supplierId) || body.supplierId < 0)) {
    return NextResponse.json({ error: "Proveedor inválido." }, { status: 400 });
  }
  if ("supplierName" in body &&
      (typeof body.supplierName !== "string" || body.supplierName.trim().length > 200)) {
    return NextResponse.json({ error: "El nombre del proveedor no es válido." }, { status: 400 });
  }
  if ("observation" in body &&
      (typeof body.observation !== "string" || body.observation.length > 500)) {
    return NextResponse.json({ error: "La observación no es válida." }, { status: 400 });
  }
  // Versión que la persona tenía abierta: evita pisar lo que guardó otra.
  const version = "updatedAt" in body && typeof body.updatedAt === "string" ? new Date(body.updatedAt).getTime() : null;
  try {
    const result = await runInventoryTransaction(async (transaction) => {
      const order = await transaction.pedido.findUnique({ where: { id } });
      if (!order) throw new OrderMutationError("Pedido no encontrado.", 404);
      if (order.estado !== "PENDIENTE") throw new OrderMutationError("Solo se pueden editar pedidos pendientes.", 409);
      if (version !== null && order.updatedAt.getTime() !== version) {
        throw new OrderMutationError("Otra persona modificó este pedido. Recarga la página para ver cómo quedó.", 409);
      }
      // Primero se toma el pedido, así dos ediciones no reemplazan sus líneas a la vez.
      const locked = await transaction.pedido.updateMany({ where: { id, estado: "PENDIENTE" }, data: { estado: "PENDIENTE" } });
      if (locked.count !== 1) throw new OrderMutationError("Solo se pueden editar pedidos pendientes.", 409);

      let subtotalCents = 0;
      const details = [];
      const requestedSupplierId =
        "supplierId" in body && typeof body.supplierId === "number"
          ? body.supplierId
          : null;
      const supplier = requestedSupplierId && requestedSupplierId > 0
        ? await transaction.proveedor.findFirst({
            where: { id: requestedSupplierId, estado: "ACTIVO" },
            select: { id: true },
          })
        : null;
      if (requestedSupplierId && requestedSupplierId > 0 && !supplier) {
        throw new OrderMutationError("El proveedor no está activo.", 404);
      }
      const productIds = [...new Set(items.map((item) => item.productId))];
      const activeProducts = await transaction.producto.findMany({
        where: { id: { in: productIds }, estado: "ACTIVO" },
        select: { id: true },
      });
      if (activeProducts.length !== productIds.length) {
        throw new OrderMutationError("Uno o más productos ya no están disponibles.", 409);
      }
      for (const item of items) {
        const unitCents = Math.round(item.unitCost * 100);
        const quantity = item.quantity;
        subtotalCents += unitCents * quantity;
        details.push({
          idProducto: item.productId,
          cantidad: quantity,
          precioUnitario: new Prisma.Decimal((unitCents / 100).toFixed(2)),
          subtotal: new Prisma.Decimal((unitCents * quantity / 100).toFixed(2)),
          fechaVencimiento: item.expiryDate && isValidDateOnly(item.expiryDate)
            ? new Date(`${item.expiryDate}T12:00:00.000Z`)
            : null,
        });
      }
      const supplierName = "supplierName" in body && typeof body.supplierName === "string"
        ? body.supplierName.trim()
        : order.proveedor;
      const discount = "discount" in body ? body.discount : 0;
      if (!isValidOrderDiscount(discount)) throw new OrderMutationError("El descuento no es válido.", 400);
      if (!Number.isSafeInteger(subtotalCents) || subtotalCents > 999_999_999_999) {
        throw new OrderMutationError("El total del pedido supera el límite permitido.", 400);
      }
      const discountCents = Math.round(discount * 100);
      if (discountCents > subtotalCents) throw new OrderMutationError("El descuento no puede superar el subtotal del pedido.", 400);
      const payableCents = subtotalCents - discountCents;
      await transaction.detallePedido.updateMany({ where: { idPedido: id, activo: true }, data: { activo: false } });
      await transaction.detallePedido.createMany({ data: details.map((detail) => ({ ...detail, idPedido: id })) });
      const saved = await transaction.pedido.update({
        where: { id },
        select: { updatedAt: true },
        data: {
          // Un proveedor inactivo no está en la lista (llega 0): si el nombre no cambió, se conserva el enlace.
          ...(requestedSupplierId !== null && !(requestedSupplierId === 0 && supplierName === order.proveedor)
            ? { idProveedor: supplier?.id ?? null }
            : {}),
          // Vaciar el proveedor (opcional) también se guarda.
          proveedor: supplierName || "Sin proveedor",
          observacion: "observation" in body && typeof body.observation === "string" ? body.observation.trim().slice(0, 500) || null : order.observacion,
          descuento: new Prisma.Decimal((Math.round(discount * 100) / 100).toFixed(2)),
          total: new Prisma.Decimal((payableCents / 100).toFixed(2)),
        },
      });
      // Si lo ya recibido cubre el pedido como quedó, deja de estar pendiente.
      const received = (await receivedByOrder(transaction, [id])).get(id);
      if (received && isComplete(details, received)) {
        await transaction.pedido.update({ where: { id }, data: { estado: "CONVERTIDO" } });
      }
      return { id, total: payableCents / 100, updatedAt: saved.updatedAt };
    });
    return NextResponse.json({ order: result });
  } catch (error) {
    if (error instanceof OrderMutationError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (isTransactionConflict(error)) return NextResponse.json({ error: conflictMessage }, { status: 409 });
    throw error;
  }
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requirePermission("compras_pedidos", "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id: idValue } = await context.params;
  const id = Number(idValue);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const order = await prisma.pedido.findUnique({
    where: { id },
    include: { detalles: { where: { activo: true } } },
  });
  if (!order) return NextResponse.json({ error: "Pedido no encontrado." }, { status: 404 });
  if (order.estado !== "PENDIENTE") return NextResponse.json({ error: "Solo se puede convertir un pedido pendiente." }, { status: 409 });
  const updated = await prisma.pedido.updateMany({
    where: { id, estado: "PENDIENTE" },
    data: { estado: "CONVERTIDO" },
  });
  if (updated.count !== 1) return NextResponse.json({ error: "El pedido ya fue procesado." }, { status: 409 });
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
  const access = await requirePermission("compras_pedidos", "EDITAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id: idValue } = await context.params;
  const id = Number(idValue);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const updated = await prisma.pedido.updateMany({
    where: { id, estado: "PENDIENTE" },
    data: { estado: "ANULADO" },
  });
  if (updated.count !== 1) {
    const exists = await prisma.pedido.findUnique({ where: { id }, select: { id: true } });
    if (!exists) return NextResponse.json({ error: "Pedido no encontrado." }, { status: 404 });
    return NextResponse.json({ error: "Solo se pueden anular pedidos pendientes." }, { status: 409 });
  }
  return NextResponse.json({ success: true, orderId: id });
}
