import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

type PedidoItemInput = { productId: number; quantity: number; unitCost: number; expiryDate: string | null };

function isPedidoInput(value: unknown): value is {
  supplierId: number;
  supplierName: string;
  discount: number;
  observation: string;
  items: PedidoItemInput[];
} {
  if (!value || typeof value !== "object" || !("observation" in value) ||
      !("items" in value) || !("supplierName" in value) || !("discount" in value)) return false;
  if (!(("supplierId" in value) && Number.isSafeInteger(value.supplierId) && Number(value.supplierId) > 0) &&
      typeof value.supplierName !== "string") return false;
  if (typeof value.supplierName !== "string" || value.supplierName.length > 200 ||
      typeof value.discount !== "number" || !Number.isFinite(value.discount) ||
      value.discount < 0 || value.discount > 1_000_000 ||
      Math.round(value.discount * 100) / 100 !== value.discount ||
      typeof value.observation !== "string" || value.observation.length > 500 ||
      !Array.isArray(value.items) || value.items.length === 0 || value.items.length > 100) {
    return false;
  }
  return value.items.every((item) =>
    !!item && typeof item === "object" &&
    "productId" in item && Number.isSafeInteger(item.productId) && Number(item.productId) > 0 &&
    "quantity" in item && Number.isSafeInteger(item.quantity) && Number(item.quantity) > 0 && Number(item.quantity) <= 100_000 &&
    "unitCost" in item && typeof item.unitCost === "number" && Number.isFinite(item.unitCost) &&
    item.unitCost > 0 && item.unitCost <= 1_000_000 &&
    Math.round(item.unitCost * 100) / 100 === item.unitCost &&
    (!("expiryDate" in item) || item.expiryDate === null ||
      (typeof item.expiryDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.expiryDate))),
  );
}

export async function GET() {
  const access = await requirePermission("compras", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const [orders, suppliers, products] = await Promise.all([
    prisma.pedido.findMany({
      orderBy: { fechaPedido: "desc" },
      take: 100,
      select: {
        id: true,
        nroPedido: true,
        idProveedor: true,
        fechaPedido: true,
        fechaEntrega: true,
        estado: true,
        total: true,
        descuento: true,
        proveedor: true,
        observacion: true,
        detalles: {
          select: { idProducto: true, cantidad: true, precioUnitario: true, subtotal: true, fechaVencimiento: true },
        },
      },
    }),
    prisma.proveedor.findMany({
      where: { estado: "ACTIVO" },
      orderBy: { nombreFiscal: "asc" },
      take: 500,
      select: { id: true, nombreFiscal: true },
    }),
    prisma.producto.findMany({
      where: { estado: "ACTIVO" },
      orderBy: { nombre: "asc" },
      take: 1_000,
      select: { id: true, codigo: true, nombre: true, precioCompra: true },
    }),
  ]);
  const productNames = new Map(products.map((product) => [product.id, product.nombre]));
  const supplierNames = new Map(suppliers.map((supplier) => [supplier.id, supplier.nombreFiscal]));

  return NextResponse.json({
    suppliers,
    products: products.map((product) => ({ ...product, precioCompra: Number(product.precioCompra) })),
    orders: orders.map((order) => ({
      ...order,
      proveedor: order.proveedor?.trim() ||
        (order.idProveedor ? supplierNames.get(order.idProveedor) ?? "Proveedor no disponible" : "Sin proveedor"),
      total: Number(order.total),
      descuento: Number(order.descuento),
      detalles: order.detalles.map((detail) => ({
        ...detail,
        producto: productNames.get(detail.idProducto) ?? `Producto #${detail.idProducto}`,
        precioUnitario: Number(detail.precioUnitario),
        subtotal: Number(detail.subtotal),
        fechaVencimiento: detail.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
      })),
    })),
  });
}

export async function POST(request: Request) {
  const access = await requirePermission("compras", "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!isPedidoInput(body)) {
    return NextResponse.json({ error: "Proveedor, productos, cantidades y costos válidos son obligatorios." }, { status: 400 });
  }

  const productsById = new Map<number, { quantity: number; unitCostCents: number; expiryDate: string | null }>();
  for (const item of body.items) {
    const previous = productsById.get(item.productId);
    if (previous && previous.unitCostCents !== Math.round(item.unitCost * 100)) {
      return NextResponse.json({ error: "Un producto no puede tener dos costos distintos en el pedido." }, { status: 400 });
    }
    const quantity = (previous?.quantity ?? 0) + item.quantity;
    if (quantity > 100_000) {
      return NextResponse.json({ error: "La cantidad por producto excede el límite." }, { status: 400 });
    }
    productsById.set(item.productId, {
      quantity,
      unitCostCents: Math.round(item.unitCost * 100),
      expiryDate: "expiryDate" in item && typeof item.expiryDate === "string" ? item.expiryDate : null,
    });
  }

  try {
    const order = await prisma.$transaction(async (transaction) => {
      const supplierId = "supplierId" in body && typeof body.supplierId === "number" ? body.supplierId : 0;
      const [user, supplier, products] = await Promise.all([
        transaction.usuario.findFirst({ where: { id: access.userId, estado: "ACTIVO" }, select: { id: true } }),
        supplierId
          ? transaction.proveedor.findFirst({
              where: { id: supplierId, estado: "ACTIVO" },
              select: { id: true, nombreFiscal: true },
            })
          : Promise.resolve(null),
        transaction.producto.findMany({
          where: { id: { in: Array.from(productsById.keys()) }, estado: "ACTIVO" },
          select: { id: true, nombre: true },
        }),
      ]);
      if (!user) return { error: "El usuario ya no está activo.", status: 401 } as const;
      if (supplierId && !supplier) return { error: "El proveedor no está activo.", status: 404 } as const;
      if (products.length !== productsById.size) {
        return { error: "Uno o más productos ya no están disponibles.", status: 409 } as const;
      }

      const lines = products.map((product) => {
        const detail = productsById.get(product.id)!;
        const subtotalCents = detail.quantity * detail.unitCostCents;
        return { product, quantity: detail.quantity, unitCostCents: detail.unitCostCents, subtotalCents, expiryDate: detail.expiryDate };
      });
      const totalCents = lines.reduce((sum, line) => sum + line.subtotalCents, 0);
      if (!Number.isSafeInteger(totalCents) || totalCents > 999_999_999_999) {
        return { error: "El total del pedido supera el límite permitido.", status: 400 } as const;
      }
      const payableCents = Math.max(0, totalCents - Math.round(body.discount * 100));
      const payable = new Prisma.Decimal((payableCents / 100).toFixed(2));
      const supplierName = body.supplierName.trim() ||
        supplier?.nombreFiscal ||
        "Sin proveedor";
      const created = await transaction.pedido.create({
        data: {
          idProveedor: supplier?.id ?? null,
          proveedor: supplierName,
          idUsuario: user.id,
          estado: "PENDIENTE",
          observacion: body.observation.trim() || null,
          total: payable,
          descuento: new Prisma.Decimal(body.discount.toFixed(2)),
          detalles: {
            create: lines.map((line) => ({
              idProducto: line.product.id,
              cantidad: line.quantity,
              precioUnitario: new Prisma.Decimal((line.unitCostCents / 100).toFixed(2)),
              subtotal: new Prisma.Decimal((line.subtotalCents / 100).toFixed(2)),
              fechaVencimiento: line.expiryDate ? new Date(`${line.expiryDate}T12:00:00.000Z`) : null,
            })),
          },
        },
        select: { id: true, fechaPedido: true },
      });
      const orderNumber = `PED-${String(created.id).padStart(6, "0")}`;
      await transaction.pedido.update({ where: { id: created.id }, data: { nroPedido: orderNumber } });
      return {
        order: {
          id: created.id,
          nroPedido: orderNumber,
          proveedor: supplierName,
          fechaPedido: created.fechaPedido,
          estado: "PENDIENTE",
          total: Number(payable),
          descuento: body.discount,
          observacion: body.observation.trim() || null,
          detalles: lines.map((line) => ({
            idProducto: line.product.id,
            producto: line.product.nombre,
            cantidad: line.quantity,
            precioUnitario: line.unitCostCents / 100,
            subtotal: line.subtotalCents / 100,
            fechaVencimiento: line.expiryDate,
          })),
        },
      } as const;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if ("error" in order) return NextResponse.json({ error: order.error }, { status: order.status });
    return NextResponse.json(order, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return NextResponse.json({ error: "Los datos cambiaron durante el pedido. Recarga e inténtalo nuevamente." }, { status: 409 });
    }
    throw error;
  }
}
