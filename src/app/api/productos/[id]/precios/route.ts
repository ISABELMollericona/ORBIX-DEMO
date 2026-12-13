import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchPriceSettings } from "@/lib/branch-prices";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/privileges";
import { requirePermission } from "@/lib/require-permission";

type RouteContext = { params: Promise<{ id: string }> };

async function findProduct({ params }: RouteContext) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return prisma.producto.findUnique({ where: { id }, select: { id: true, nombre: true, precioVenta: true } });
}

export async function GET(_request: Request, context: RouteContext) {
  const access = await requirePermission("catalogo_productos", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const product = await findProduct(context);
  if (!product) return NextResponse.json({ error: "El producto no existe." }, { status: 404 });

  const settings = await getBranchPriceSettings();
  const [branches, own] = await Promise.all([
    prisma.sucursal.findMany({
      where: { id: { in: settings.branchIds }, estado: 1, tipo: { not: "ALMACEN" } },
      orderBy: { id: "asc" },
      select: { id: true, nombre: true },
    }),
    prisma.precioProductoSucursal.findMany({ where: { productoId: product.id } }),
  ]);
  const prices = new Map(own.map((row) => [row.sucursalId, Number(row.precioVenta)]));
  return NextResponse.json({
    enabled: settings.enabled,
    generalPrice: Number(product.precioVenta),
    branches: branches.map((branch) => ({ ...branch, price: prices.get(branch.id) ?? null })),
  });
}

/** Guarda los precios propios. Un precio vacío quita el propio (vuelve al general). */
export async function PUT(request: Request, context: RouteContext) {
  const access = await requirePermission("catalogo_productos", "EDITAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const product = await findProduct(context);
  if (!product) return NextResponse.json({ error: "El producto no existe." }, { status: 404 });

  let rows: unknown;
  try {
    rows = ((await request.json()) as { prices?: unknown }).prices;
  } catch {
    rows = null;
  }
  const valid = Array.isArray(rows) && rows.every((row: { branchId?: unknown; price?: unknown }) =>
    Number.isSafeInteger(row?.branchId) &&
    (row.price === null || (typeof row.price === "number" && Number.isFinite(row.price) && row.price >= 0 && row.price <= 1_000_000)),
  );
  if (!valid) return NextResponse.json({ error: "Los precios no son válidos." }, { status: 400 });

  const settings = await getBranchPriceSettings();
  const changes = (rows as { branchId: number; price: number | null }[]).filter(({ branchId }) => settings.branchIds.includes(branchId));
  await prisma.$transaction(
    changes.map(({ branchId, price }) => {
      const key = { productoId: product.id, sucursalId: branchId };
      if (price === null) return prisma.precioProductoSucursal.deleteMany({ where: key });
      const precioVenta = new Prisma.Decimal(price.toFixed(2));
      return prisma.precioProductoSucursal.upsert({
        where: { productoId_sucursalId: key },
        update: { precioVenta },
        create: { ...key, precioVenta },
      });
    }),
  );
  await recordAudit(request, access.userId, "producto_precios_sucursal", "EDITAR_PRECIOS_SUCURSAL", product.id, null, { precios: changes });
  return NextResponse.json({ message: "Precios por sucursal guardados." });
}
