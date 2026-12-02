import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { isDatabaseUnavailableError } from "@/lib/database-errors";
import { isPedidoItemArray, isValidOrderDiscount, type PedidoItemInput } from "@/lib/purchase-orders";

function isPedidoInput(value: unknown): value is {
  supplierId?: number;
  supplierName: string;
  discount: number;
  observation: string;
  items: PedidoItemInput[];
} {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      !("observation" in value) || !("items" in value) ||
      !("supplierName" in value) || !("discount" in value)) return false;
  if (typeof value.supplierName !== "string" || value.supplierName.trim().length > 200 ||
      typeof value.observation !== "string" || value.observation.length > 500 ||
      !isValidOrderDiscount(value.discount) ||
      !isPedidoItemArray(value.items) ||
      ("supplierId" in value && value.supplierId !== undefined &&
        (!Number.isSafeInteger(value.supplierId) || Number(value.supplierId) < 0))) return false;
  return value.supplierName.trim().length > 0 ||
    ("supplierId" in value && typeof value.supplierId === "number" && value.supplierId > 0);
}

async function loadOrderPageData() {
  const access = await requirePermission("compras", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const [orders, suppliers, branchAccess] = await Promise.all([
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
    getBranchAccess(access.userId),
  ]);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const membership = branchAccess.selectedBranchId
    ? { sucursal: { id: branchAccess.selectedBranchId } }
    : null;
  const products = await prisma.producto.findMany({
    where: { estado: "ACTIVO" },
    orderBy: { nombre: "asc" },
    take: 1_000,
    select: {
      id: true,
      codigo: true,
      codigoBarras: true,
      nombre: true,
      precioCompra: true,
      marca: { select: { nombre: true } },
      stock: {
        where: { sucursalId: membership?.sucursal.id ?? -1 },
        select: { cantidadDisponible: true },
      },
    },
  });
  const productNames = new Map(products.map((product) => [product.id, product.nombre]));
  const supplierNames = new Map(suppliers.map((supplier) => [supplier.id, supplier.nombreFiscal]));

  return NextResponse.json({
    suppliers,
    products: products.map((product) => ({
      id: product.id,
      codigo: product.codigo,
      codigoBarras: product.codigoBarras,
      nombre: product.nombre,
      precioCompra: Number(product.precioCompra),
      marca: product.marca?.nombre ?? null,
      existencia: membership
        ? product.stock.reduce((sum, stock) => sum + Number(stock.cantidadDisponible), 0)
        : null,
    })),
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

export async function GET() {
  try {
    return await loadOrderPageData();
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.error("No se pudieron cargar los pedidos de compra.", error);
    return NextResponse.json(
      { error: "No se pudo conectar con la base de datos. Verifica la conexión y vuelve a intentarlo." },
      { status: 503 },
    );
  }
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

  const productsById = new Map<number, number>();
  for (const item of body.items) {
    const quantity = (productsById.get(item.productId) ?? 0) + item.quantity;
    if (quantity > 100_000) {
      return NextResponse.json({ error: "La cantidad por producto excede el límite." }, { status: 400 });
    }
    productsById.set(item.productId, quantity);
  }

  try {
    const order = await prisma.$transaction(async (transaction) => {
      const supplierId = body.supplierId ?? 0;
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

      const productsByIdMap = new Map(products.map((product) => [product.id, product]));
      const lines = body.items.map((item) => {
        const product = productsByIdMap.get(item.productId)!;
        const unitCostCents = Math.round(item.unitCost * 100);
        const subtotalCents = item.quantity * unitCostCents;
        return {
          product,
          quantity: item.quantity,
          unitCostCents,
          subtotalCents,
          expiryDate: item.expiryDate,
        };
      });
      const totalCents = lines.reduce((sum, line) => sum + line.subtotalCents, 0);
      if (!Number.isSafeInteger(totalCents) || totalCents > 999_999_999_999) {
        return { error: "El total del pedido supera el límite permitido.", status: 400 } as const;
      }
      const discountCents = Math.round(body.discount * 100);
      if (discountCents > totalCents) {
        return { error: "El descuento no puede superar el subtotal del pedido.", status: 400 } as const;
      }
      const payableCents = totalCents - discountCents;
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
          idProveedor: supplier?.id ?? null,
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
