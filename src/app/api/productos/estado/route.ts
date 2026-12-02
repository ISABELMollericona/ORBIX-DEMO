import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";

export async function PATCH(request: Request) {
  const access = await requirePermission("productos", "ELIMINAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    !("productId" in body) ||
    typeof body.productId !== "number" ||
    !Number.isSafeInteger(body.productId) ||
    body.productId <= 0
  ) {
    return NextResponse.json({ error: "El producto seleccionado no es válido." }, { status: 400 });
  }

  const product = await prisma.producto.findUnique({
    where: { id: body.productId },
    select: { id: true, estado: true },
  });
  if (!product) {
    return NextResponse.json({ error: "El producto no existe." }, { status: 404 });
  }

  const isActive = product.estado === "ACTIVO" || product.estado === "1";
  const nextStatus = isActive ? "INACTIVO" : "ACTIVO";
  const updated = await prisma.producto.updateMany({
    where: { id: product.id, estado: product.estado },
    data: { estado: nextStatus },
  });
  if (!updated.count) {
    return NextResponse.json({ error: "El estado del producto cambió. Actualiza el catálogo e inténtalo de nuevo." }, { status: 409 });
  }

  return NextResponse.json({ productId: product.id, estado: nextStatus });
}
