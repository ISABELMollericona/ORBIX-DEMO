import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { availableStock, brandNames } from "@/app/api/inventario/lookups";
import { pendingByLine, receivedByOrder } from "./received";
import { getBranchPrices } from "@/lib/branch-prices";
import { requirePermission } from "@/lib/require-permission";
import { isDatabaseUnavailableError } from "@/lib/database-errors";
import { isPedidoItemArray, isValidOrderDiscount, type PedidoItemInput } from "@/lib/purchase-orders";
import { conflictMessage, isTransactionConflict, runInventoryTransaction } from "@/lib/inventory-transaction";
import { fechaDelEnvio, sinDuplicar } from "@/lib/offline/servidor";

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
  return true;
}

async function loadOrderPageData(view: string) {
  const access = await requirePermission("compras_pedidos", "VER");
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
        updatedAt: true,
        detalles: {
          where: { activo: true },
          select: { idProducto: true, cantidad: true, precioUnitario: true, subtotal: true, fechaVencimiento: true },
        },
      },
    }),
    prisma.proveedor.findMany({
      where: { estado: "ACTIVO" },
      orderBy: { nombreFiscal: "asc" },
      select: { id: true, nombreFiscal: true, numeroDocumento: true, telefono: true, direccion: true },
    }),
    getBranchAccess(access.userId),
  ]);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  // «Ver datos de:»: una sucursal o todas sumadas.
  const requestedBranch = Number(view);
  const viewBranchIds = view === "todas" || (!view && branchAccess.consolidated)
    ? branchAccess.branchIds
    : [branchAccess.branchIds.includes(requestedBranch) ? requestedBranch : branchAccess.selectedBranchId ?? -1];
  const [products, companyRows, brands, stock, received] = await Promise.all([
    prisma.producto.findMany({
      where: { estado: "ACTIVO" },
      orderBy: { nombre: "asc" },
      select: {
        id: true,
        codigo: true,
        codigoBarras: true,
        nombre: true,
        precioCompra: true,
        precioVenta: true,
        idMarca: true,
      },
    }),
    prisma.configuracion.findMany({
      where: { clave: { in: ["razon_social", "nit", "telefono", "direccion"] } },
      select: { clave: true, valor: true },
    }),
    brandNames(),
    availableStock({ in: viewBranchIds }),
    receivedByOrder(prisma, orders.filter((order) => order.estado === "PENDIENTE").map((order) => order.id)),
  ]);
  const branchPrices = await getBranchPrices(branchAccess.selectedBranchId, products.map((product) => product.id));
  const company = new Map(companyRows.map((row) => [row.clave, row.valor ?? ""]));
  const productNames = new Map(products.map((product) => [product.id, product.nombre]));
  const supplierNames = new Map(suppliers.map((supplier) => [supplier.id, supplier.nombreFiscal]));

  return NextResponse.json({
    suppliers,
    branches: branchAccess.branches.map(({ id, nombre }) => ({ id, nombre })),
    selectedBranch: branchAccess.consolidated ? null : branchAccess.selectedBranchId,
    company: {
      name: company.get("razon_social") || "ORBIX",
      nit: company.get("nit") ?? "",
      phone: company.get("telefono") ?? "",
      address: company.get("direccion") ?? "",
    },
    products: products.map((product) => ({
      id: product.id,
      codigo: product.codigo,
      codigoBarras: product.codigoBarras,
      nombre: product.nombre,
      precioCompra: Number(product.precioCompra),
      precioVenta: branchPrices.get(product.id) ?? Number(product.precioVenta),
      marca: (product.idMarca && brands.get(product.idMarca)) || null,
      existencia: stock.get(product.id) ?? 0,
    })),
    orders: orders.map((order) => {
      // Lo que todavía no llegó de cada línea (igual a lo pedido si no hubo entregas).
      const pending = pendingByLine(order.detalles, received.get(order.id));
      return {
      ...order,
      proveedor: order.proveedor?.trim() ||
        (order.idProveedor ? supplierNames.get(order.idProveedor) ?? "Proveedor no disponible" : "Sin proveedor"),
      total: Number(order.total),
      descuento: Number(order.descuento),
      detalles: order.detalles.map((detail, index) => ({
        ...detail,
        producto: productNames.get(detail.idProducto) ?? `Producto #${detail.idProducto}`,
        precioUnitario: Number(detail.precioUnitario),
        subtotal: Number(detail.subtotal),
        fechaVencimiento: detail.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
        pendiente: order.estado === "PENDIENTE" ? pending[index] : 0,
      })),
    };
    }),
  });
}

export async function GET(request: Request) {
  try {
    return await loadOrderPageData(new URL(request.url).searchParams.get("branch") ?? "");
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.error("No se pudieron cargar los pedidos de compra.", error);
    return NextResponse.json(
      { error: "No se pudo conectar con la base de datos. Verifica la conexión y vuelve a intentarlo." },
      { status: 503 },
    );
  }
}

async function registrar(request: Request) {
  const access = await requirePermission("compras_pedidos", "CREAR");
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
    const order = await runInventoryTransaction(async (transaction) => {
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
          fechaPedido: fechaDelEnvio(request),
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
      const saved = await transaction.pedido.update({ where: { id: created.id }, data: { nroPedido: orderNumber }, select: { updatedAt: true } });
      return {
        order: {
          id: created.id,
          idProveedor: supplier?.id ?? null,
          nroPedido: orderNumber,
          updatedAt: saved.updatedAt,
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
    });

    if ("error" in order) return NextResponse.json({ error: order.error }, { status: order.status });
    return NextResponse.json(order, { status: 201 });
  } catch (error) {
    if (isTransactionConflict(error)) return NextResponse.json({ error: conflictMessage }, { status: 409 });
    throw error;
  }
}

export const POST = sinDuplicar(registrar);
