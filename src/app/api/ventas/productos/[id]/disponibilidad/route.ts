import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { getBranchPrices } from "@/lib/branch-prices";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requirePermission("ventas", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const { id: rawId } = await params;
  const productId = Number(rawId);
  if (!Number.isSafeInteger(productId) || productId <= 0) {
    return NextResponse.json({ error: "El producto solicitado no es válido." }, { status: 400 });
  }

  const cashier = await prisma.cajaSesion.findFirst({
    where: { idUsuario: access.userId, estado: "ABIERTA" },
    orderBy: { fechaApertura: "desc" },
    select: { sucursalId: true },
  });
  if (!cashier) {
    return NextResponse.json({ error: "Abre una caja antes de consultar disponibilidad." }, { status: 409 });
  }

  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const allowedBranchIds = [...new Set([
    ...branchAccess.branchIds,
    ...(cashier.sucursalId ? [cashier.sucursalId] : []),
  ])];
  if (!allowedBranchIds.length) {
    return NextResponse.json({ error: "No tienes sucursales activas asignadas." }, { status: 403 });
  }

  const [branches, product] = await Promise.all([
    prisma.sucursal.findMany({
      where: { id: { in: allowedBranchIds }, estado: 1 },
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, tipo: true },
    }),
    prisma.producto.findFirst({
      where: { id: productId, estado: "ACTIVO" },
      select: {
        id: true,
        nombre: true,
        codigo: true,
        codigoBarras: true,
        precioVenta: true,
        stock: {
          where: { sucursalId: { in: allowedBranchIds } },
          select: { sucursalId: true, cantidadDisponible: true },
        },
        lotes: {
          where: {
            sucursalId: { in: allowedBranchIds },
            estado: "ACTIVO",
          },
          orderBy: [{ fechaVencimiento: "asc" }, { id: "asc" }],
          select: {
            id: true,
            sucursalId: true,
            numeroLote: true,
            fechaVencimiento: true,
            stockLotes: { select: { cantidad: true } },
          },
        },
      },
    }),
  ]);
  if (!product) {
    return NextResponse.json({ error: "El producto no está activo o no existe." }, { status: 404 });
  }

  const ubicaciones = branches.map((branch) => {
    const stock = product.stock
      .filter((entry) => entry.sucursalId === branch.id)
      .reduce((total, entry) => total + Number(entry.cantidadDisponible), 0);
    const lotes = product.lotes
      .filter((lot) => lot.sucursalId === branch.id)
      .map((lot) => ({
        id: lot.id,
        numero: lot.numeroLote,
        vence: lot.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
        cantidad: lot.stockLotes.reduce((total, entry) => total + Number(entry.cantidad), 0),
      }))
      .filter((lot) => lot.cantidad > 0);
    return {
      id: branch.id,
      nombre: branch.nombre,
      tipo: branch.tipo,
      disponible: stock,
      lotes,
    };
  });

  const branchPrices = await getBranchPrices(cashier.sucursalId, [product.id]);

  return NextResponse.json({
    producto: {
      id: product.id,
      nombre: product.nombre,
      codigo: product.codigo,
      codigoBarras: product.codigoBarras,
      precioVenta: branchPrices.get(product.id) ?? Number(product.precioVenta),
    },
    ubicaciones,
    stockTotal: ubicaciones.reduce((total, branch) => total + branch.disponible, 0),
  });
}
