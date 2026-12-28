import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";
import { otherBranchCashier, otherBranchMessage } from "@/lib/cashier-branch";
import { leerConfiguracionVenta, leerProductosVenta } from "./consulta";

export async function GET(request: Request) {
  const access = await requirePermission("ventas", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;

  const cashier = await prisma.cajaSesion.findFirst({
    where: { idUsuario: userId, estado: "ABIERTA" },
    orderBy: { fechaApertura: "desc" },
    select: { sucursalId: true },
  });
  if (!cashier) {
    return NextResponse.json({ error: "Abre una caja antes de iniciar una venta." }, { status: 409 });
  }

  if (otherBranchCashier(request, cashier.sucursalId)) {
    return NextResponse.json({ error: otherBranchMessage }, { status: 409 });
  }

  const searchParams = new URL(request.url).searchParams;
  const barcode = searchParams.get("barcode")?.trim().slice(0, 100) ?? "";
  const search = searchParams.get("q")?.trim().slice(0, 100) ?? "";
  const salesConfig = await leerConfiguracionVenta();
  const ids = (searchParams.get("ids") ?? "")
    .split(",")
    .map(Number)
    .filter((id) => Number.isSafeInteger(id) && id > 0)
    .slice(0, 100);
  const insensitive = { contains: search, mode: "insensitive" as const };
  const columns: Record<string, Prisma.ProductoWhereInput[]> = {
    codigo: [{ codigo: insensitive }, { codigoBarras: insensitive }],
    nombre_comercial: [{ nombre: insensitive }],
    nombre_generico: [{ nombreGenerico: insensitive }],
    presentacion: [{ presentacion: insensitive }],
    marca: [{ marca: { nombre: insensitive } }],
  };
  if (!barcode && search.length > 0 && search.length < 2) {
    return NextResponse.json({ products: [], salesConfig });
  }

  const products = await leerProductosVenta(
    cashier.sucursalId,
    ids.length
      ? { id: { in: ids } }
      : barcode
        ? { codigoBarras: barcode }
        : {
            OR: columns[searchParams.get("column") ?? ""] ?? [
              ...Object.values(columns).flat(),
              { ubicacion: insensitive },
            ],
          },
    barcode ? 1 : 100,
  );

  return NextResponse.json({ products, salesConfig });
}
