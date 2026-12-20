import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requirePermission("cotizaciones", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id: idValue } = await context.params;
  const id = Number(idValue);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Cotización inválida." }, { status: 400 });
  }
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const quote = await prisma.cotizacion.findFirst({
    where: { id, sucursalId: { in: branchAccess.branchIds } },
    include: {
      detalles: {
        include: {
          producto: {
            select: {
              id: true,
              codigo: true,
              codigoBarras: true,
              nombre: true,
              precioVenta: true,
              granel: true,
              controlInventario: true,
            },
          },
        },
      },
    },
  });
  if (!quote) return NextResponse.json({ error: "Cotización no encontrada." }, { status: 404 });
  return NextResponse.json({
    quote: {
      ...quote,
      importe: Number(quote.importe),
      descuento: Number(quote.descuento),
      tipoCambio: Number(quote.tipoCambio),
      total: Number(quote.total),
      detalles: quote.detalles.map((detail) => ({
        productId: detail.idProducto,
        quantity: Number(detail.cantidad),
        unitPrice: Number(detail.precioUnitario),
        subtotal: Number(detail.subtotal),
        product: {
          ...detail.producto,
          precioVenta: Number(detail.producto.precioVenta),
          disponible: 0,
        },
      })),
    },
  });
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requirePermission("cotizaciones", "EDITAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id: idValue } = await context.params;
  const id = Number(idValue);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Cotización inválida." }, { status: 400 });
  }
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  // Se cambia solo si sigue vigente, en un mismo paso: así no la convierten dos personas.
  const converted = await prisma.cotizacion.updateMany({
    where: { id, sucursalId: { in: branchAccess.branchIds }, estado: "VIGENTE" },
    data: { estado: "CONVERTIDA" },
  });
  if (!converted.count) return NextResponse.json({ error: "La cotización ya no está disponible." }, { status: 409 });
  return NextResponse.json({ success: true, quoteId: id });
}
