import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requirePermission("productos", "EDITAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const { id: rawId } = await params;
  const productId = Number(rawId);
  if (!Number.isSafeInteger(productId) || productId <= 0) {
    return NextResponse.json({ error: "El producto solicitado no es válido." }, { status: 400 });
  }

  const [product, subcategories, brands, units] = await Promise.all([
    prisma.producto.findUnique({
      where: { id: productId },
      select: {
        id: true,
        codigo: true,
        codigoBarras: true,
        nombre: true,
        nombreGenerico: true,
        presentacion: true,
        alertaCaducidadDias: true,
        ubicacion: true,
        precioCompra: true,
        precioVenta: true,
        margenUtilidad: true,
        codigoProductoSin: true,
        codigoActividadSin: true,
        cantMinInventario: true,
        cantMaxInventario: true,
        cantMinPedido: true,
        idSubcategoria: true,
        idMarca: true,
        idUnidadMedida: true,
        estado: true,
        createdAt: true,
        updatedAt: true,
        granel: true,
        perecedero: true,
        controlInventario: true,
        subcategoria: {
          select: {
            nombre: true,
            estado: true,
            categoria: { select: { nombre: true, estado: true } },
          },
        },
        marca: { select: { nombre: true } },
        unidadMedida: { select: { nombre: true, abreviatura: true } },
      },
    }),
    prisma.subcategoria.findMany({
      where: { OR: [{ estado: "ACTIVO" }, { productos: { some: { id: productId } } }] },
      orderBy: [{ categoria: { nombre: "asc" } }, { nombre: "asc" }],
      select: {
        id: true,
        nombre: true,
        estado: true,
        categoria: { select: { nombre: true, estado: true } },
      },
    }),
    prisma.marca.findMany({
      where: { OR: [{ estado: "ACTIVO" }, { productos: { some: { id: productId } } }] },
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, estado: true },
    }),
    prisma.unidadMedida.findMany({
      where: { OR: [{ estado: "ACTIVO" }, { productos: { some: { id: productId } } }] },
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, abreviatura: true, estado: true },
    }),
  ]);
  if (!product) {
    return NextResponse.json({ error: "El producto no existe." }, { status: 404 });
  }

  return NextResponse.json({
    product: {
      ...product,
      precioCompra: Number(product.precioCompra),
      precioVenta: Number(product.precioVenta),
      margenUtilidad: product.margenUtilidad === null ? null : Number(product.margenUtilidad),
      disponible: 0,
    },
    subcategories,
    brands,
    units,
  });
}
