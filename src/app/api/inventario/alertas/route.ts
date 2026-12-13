import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { syncStockAlerts } from "@/lib/stock-alerts";

// Registra las alertas de stock bajo y devuelve las activas de la sucursal pedida (o "todas").
export async function POST(request: Request) {
  const access = await requirePermission("inventario_lotes", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const view = new URL(request.url).searchParams.get("branchId");
  const all = view === "todas" || (!view && branchAccess.consolidated);
  const selected = branchAccess.branchIds.includes(Number(view)) ? Number(view) : branchAccess.selectedBranchId;
  const branchIds = all ? branchAccess.branchIds : selected ? [selected] : [];
  if (branchIds.length === 0) return NextResponse.json({ alerts: [] });

  const products = await prisma.producto.findMany({
    // Como CHAVIX: solo los productos con stock mínimo definido.
    where: { estado: "ACTIVO", controlInventario: true, cantMinInventario: { gt: 0 } },
    orderBy: { nombre: "asc" },
    select: {
      id: true,
      codigo: true,
      codigoBarras: true,
      nombre: true,
      ubicacion: true,
      cantMinInventario: true,
      stock: { where: { sucursalId: { in: branchIds } }, select: { sucursalId: true, cantidadDisponible: true } },
    },
  });
  const dates = await syncStockAlerts(
    branchIds,
    products.map((product) => ({ id: product.id, minimum: product.cantMinInventario!, stock: product.stock })),
  );

  return NextResponse.json({
    alerts: products.flatMap((product) => {
      const available = product.stock.reduce((sum, row) => sum + Number(row.cantidadDisponible), 0);
      if (available > product.cantMinInventario!) return [];
      return [{
        id: product.id,
        codigo: product.codigo,
        codigoBarras: product.codigoBarras,
        nombre: product.nombre,
        ubicacion: product.ubicacion,
        disponible: available,
        minimo: product.cantMinInventario!,
        fecha: dates.get(product.id)?.toISOString() ?? null,
      }];
    }),
  });
}
