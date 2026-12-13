import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

/** «Asignar código de impuestos» del menú de productos. */
export async function PATCH(request: Request) {
  const access = await requirePermission("productos", "EDITAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const body = (await request.json().catch(() => null)) as { productId?: unknown; codigoProductoSin?: unknown } | null;
  const productId = body?.productId;
  const code = body?.codigoProductoSin;
  if (!Number.isSafeInteger(productId) || !Number.isSafeInteger(code) || (code as number) <= 0) {
    return NextResponse.json({ error: "Error al asignar el código." }, { status: 400 });
  }
  const entry = await prisma.siatProductoServicio.findFirst({ where: { codigoProducto: code as number } });
  if (!entry) return NextResponse.json({ error: "El código no está en el catálogo SIN." }, { status: 400 });
  const updated = await prisma.producto.updateMany({
    where: { id: productId as number },
    data: { codigoProductoSin: entry.codigoProducto, codigoActividadSin: entry.codigoActividad },
  });
  if (!updated.count) return NextResponse.json({ error: "El producto no existe." }, { status: 404 });
  return NextResponse.json({ message: "Código de impuestos asignado correctamente." });
}
