import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export async function GET(request: Request) {
  const access = await requirePermission("inventario", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const params = new URL(request.url).searchParams;
  const rawBranchId = params.get("branchId");
  const [user, memberships] = await Promise.all([
    prisma.usuario.findFirst({
      where: { id: access.userId, estado: "ACTIVO" },
      select: { id: true },
    }),
    prisma.sucursalUsuario.findMany({
      where: { usuarioId: access.userId, sucursal: { estado: 1 } },
      orderBy: { sucursal: { nombre: "asc" } },
      select: { sucursal: { select: { id: true, nombre: true } } },
    }),
  ]);
  if (!user) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const branches = memberships.map(({ sucursal }) => sucursal);
  let selectedBranchId = branches[0]?.id ?? null;
  if (rawBranchId !== null) {
    const requestedBranchId = Number(rawBranchId);
    if (!Number.isSafeInteger(requestedBranchId) || requestedBranchId <= 0) {
      return NextResponse.json({ error: "Sucursal inválida." }, { status: 400 });
    }
    if (!branches.some((branch) => branch.id === requestedBranchId)) {
      return NextResponse.json({ error: "No tienes acceso a esta sucursal." }, { status: 403 });
    }
    selectedBranchId = requestedBranchId;
  }
  if (selectedBranchId === null) {
    return NextResponse.json({
      branches,
      selectedBranchId: null,
      products: [],
      movements: [],
      summary: { products: 0, lowStock: 0, outOfStock: 0, units: 0, costValue: 0 },
    });
  }

  const since = new Date();
  since.setDate(since.getDate() - 30);
  const [products, movementGroups] = await Promise.all([
    prisma.producto.findMany({
      where: { estado: "ACTIVO", controlInventario: true },
      orderBy: { nombre: "asc" },
      take: 2_000,
      select: {
        id: true,
        codigo: true,
        codigoBarras: true,
        nombre: true,
        precioCompra: true,
        cantMinInventario: true,
        cantMinPedido: true,
        stock: {
          where: { sucursalId: selectedBranchId },
          select: { cantidadDisponible: true },
        },
      },
    }),
    prisma.movimientoInventario.groupBy({
      by: ["tipo"],
      where: { sucursalId: selectedBranchId, createdAt: { gte: since } },
      _sum: { cantidad: true },
      _count: { _all: true },
    }),
  ]);

  const rows = products.map((product) => {
    const available = product.stock.reduce(
      (sum, stock) => sum + Number(stock.cantidadDisponible),
      0,
    );
    const minimum = product.cantMinInventario ?? 0;
    return {
      id: product.id,
      codigo: product.codigo,
      codigoBarras: product.codigoBarras,
      nombre: product.nombre,
      disponible: available,
      minimo: minimum,
      cantidadPedido: product.cantMinPedido ?? minimum,
      precioCompra: Number(product.precioCompra),
      valorInventario: available * Number(product.precioCompra),
      severity: available <= 0 ? "SIN_STOCK" : available <= minimum ? "BAJO" : "NORMAL",
    };
  });
  const alerts = rows
    .filter((product) => product.severity !== "NORMAL")
    .sort((left, right) => left.disponible - right.disponible || left.nombre.localeCompare(right.nombre));
  const summary = rows.reduce(
    (result, product) => {
      result.units += product.disponible;
      result.costValue += product.valorInventario;
      if (product.severity !== "NORMAL") result.lowStock++;
      if (product.severity === "SIN_STOCK") result.outOfStock++;
      return result;
    },
    { products: rows.length, lowStock: 0, outOfStock: 0, units: 0, costValue: 0 },
  );
  const movements = movementGroups.map((movement) => ({
    tipo: movement.tipo,
    count: movement._count._all,
    quantity: Number(movement._sum.cantidad ?? 0),
  }));

  return NextResponse.json({
    branches,
    selectedBranchId,
    summary,
    alerts,
    products: rows.sort((left, right) => right.valorInventario - left.valorInventario),
    movements,
  });
}
