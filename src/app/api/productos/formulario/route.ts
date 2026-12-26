import { NextResponse } from "next/server";
import { getBranchPriceSettings } from "@/lib/branch-prices";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const status = <T extends { estado: string }>(item: T) => ({
  ...item,
  estado: item.estado === "1" ? "ACTIVO" : item.estado === "0" ? "INACTIVO" : item.estado,
});

/** Listas del formulario de producto y, al editar (?id=), los datos del producto. */
export async function GET(request: Request) {
  const rawId = new URL(request.url).searchParams.get("id");
  const productId = rawId === null ? null : Number(rawId);
  if (productId !== null && (!Number.isSafeInteger(productId) || productId <= 0)) {
    return NextResponse.json({ error: "El producto solicitado no es válido." }, { status: 400 });
  }
  const access = await requirePermission("productos", productId === null ? "CREAR" : "EDITAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const [product, categories, subcategories, brands, units, sinCodes, prices] = await Promise.all([
    productId === null
      ? null
      : prisma.producto.findUnique({
          where: { id: productId },
          select: {
            codigo: true, codigoBarras: true, nombre: true, nombreGenerico: true, presentacion: true,
            codigoProductoSin: true, idMarca: true, idSubcategoria: true, idCategoria: true, idUnidadMedida: true,
            controlInventario: true, favorito: true, soloCompra: true, mostrarEnTienda: true,
            precioCompra: true, precioVenta: true, margenUtilidad: true, updatedAt: true,
            cantMinInventario: true, cantMaxInventario: true, tiempoSinMovimiento: true, alertaCaducidadDias: true,
          },
        }),
    prisma.categoria.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true, estado: true } }),
    prisma.subcategoria.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true, estado: true, idCategoria: true } }),
    prisma.marca.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true, estado: true } }),
    prisma.unidadMedida.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true, estado: true } }),
    prisma.siatProductoServicio.findMany({ orderBy: { descripcion: "asc" }, select: { codigoProducto: true, descripcion: true } }),
    getBranchPriceSettings(),
  ]);
  if (productId !== null && !product) {
    return NextResponse.json({ error: "El producto no existe." }, { status: 404 });
  }

  return NextResponse.json({
    product: product && {
      ...product,
      precioCompra: Number(product.precioCompra),
      precioVenta: Number(product.precioVenta),
      margenUtilidad: product.margenUtilidad === null ? null : Number(product.margenUtilidad),
    },
    categories: categories.map(status),
    subcategories: subcategories.map(status),
    brands: brands.map(status),
    units: units.map(status),
    sinCodes: [...new Map(sinCodes.map((item) => [item.codigoProducto, { codigo: item.codigoProducto, descripcion: item.descripcion }])).values()],
    branchPricesEnabled: prices.enabled,
  });
}
