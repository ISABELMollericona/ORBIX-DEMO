import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";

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

  const search = new URL(request.url).searchParams.get("q")?.trim().slice(0, 100) ?? "";
  if (search.length > 0 && search.length < 2) return NextResponse.json({ products: [] });

  const products = await prisma.producto.findMany({
    where: {
      estado: "ACTIVO",
      soloCompra: false,
      OR: [
        { nombre: { contains: search, mode: "insensitive" } },
        { codigo: { contains: search, mode: "insensitive" } },
        { codigoBarras: { contains: search, mode: "insensitive" } },
      ],
    },
    orderBy: { nombre: "asc" },
    take: 100,
    select: {
      id: true,
      codigo: true,
      codigoBarras: true,
      nombre: true,
      nombreGenerico: true,
      presentacion: true,
      peso: true,
      volumen: true,
      precioVenta: true,
      precioCompra: true,
      granel: true,
      controlInventario: true,
      perecedero: true,
      marca: { select: { nombre: true } },
      subcategoria: {
        select: { nombre: true, categoria: { select: { nombre: true } } },
      },
      stock: {
        where: { sucursalId: cashier.sucursalId },
        select: { cantidadDisponible: true },
      },
      lotes: {
        where: { sucursalId: cashier.sucursalId, estado: "ACTIVO" },
        orderBy: { fechaVencimiento: "asc" },
        select: {
          numeroLote: true,
          fechaVencimiento: true,
          stockLotes: { select: { cantidad: true } },
        },
      },
    },
  });

  return NextResponse.json({
    products: products.map((product) => ({
      ...product,
      precioVenta: Number(product.precioVenta),
      precioCompra: Number(product.precioCompra),
      peso: product.peso ? Number(product.peso) : null,
      volumen: product.volumen ? Number(product.volumen) : null,
      nombreGenerico: product.nombreGenerico,
      presentacion: product.presentacion,
      marca: product.marca?.nombre ?? null,
      categoria: product.subcategoria?.categoria?.nombre ?? null,
      subcategoria: product.subcategoria?.nombre ?? null,
      disponible: product.stock.reduce(
        (total, stock) => total + Number(stock.cantidadDisponible),
        0,
      ),
      vencimiento:
        product.lotes.find((lote) =>
          lote.fechaVencimiento &&
          lote.stockLotes.reduce((total, stock) => total + Number(stock.cantidad), 0) > 0,
        )?.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
      lote:
        product.lotes.find((lote) =>
          lote.stockLotes.reduce((total, stock) => total + Number(stock.cantidad), 0) > 0,
        )?.numeroLote ?? "SIN LOTE",
      stock: undefined,
      lotes: undefined,
    })),
  });
}
