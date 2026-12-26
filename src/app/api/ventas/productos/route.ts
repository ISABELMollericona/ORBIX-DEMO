import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchPrices } from "@/lib/branch-prices";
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

  const searchParams = new URL(request.url).searchParams;
  const barcode = searchParams.get("barcode")?.trim().slice(0, 100) ?? "";
  const search = searchParams.get("q")?.trim().slice(0, 100) ?? "";
  const configurationRows = await prisma.configuracion.findMany({
    where: {
      clave: {
        in: [
          "factura_descuento_por_producto", "factura_mostrar_precio_compra", "siat_tipo_cambio",
          "nombre_comercial", "razon_social", "nit", "direccion", "telefono",
          "empresa_nombre_negocio", "empresa_nombre", "empresa_nit", "empresa_direccion", "empresa_telefono",
        ],
      },
    },
    select: { clave: true, valor: true },
  });
  const configuration = new Map(configurationRows.map((row) => [row.clave, row.valor]));
  // El alias antiguo solo vale si la clave nueva no existe: vacío guardado = vacío.
  const setting = (key: string, legacy: string) => configuration.get(key) ?? configuration.get(legacy) ?? "";
  const salesConfig = {
    productDiscountEnabled: configuration.get("factura_descuento_por_producto") === "1",
    purchasePriceEnabled: configuration.get("factura_mostrar_precio_compra") === "1",
    exchangeRate: Number(configuration.get("siat_tipo_cambio")) > 0 ? Number(configuration.get("siat_tipo_cambio")) : 1,
    company: {
      nombre: setting("nombre_comercial", "empresa_nombre_negocio") || setting("razon_social", "empresa_nombre"),
      nit: setting("nit", "empresa_nit"),
      direccion: setting("direccion", "empresa_direccion"),
      telefono: setting("telefono", "empresa_telefono"),
    },
  };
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

  const products = await prisma.producto.findMany({
    where: {
      estado: "ACTIVO",
      soloCompra: false,
      ...(ids.length
        ? { id: { in: ids } }
        : barcode
          ? { codigoBarras: barcode }
          : {
              OR: columns[searchParams.get("column") ?? ""] ?? [
                ...Object.values(columns).flat(),
                { ubicacion: insensitive },
              ],
            }),
    },
    orderBy: { nombre: "asc" },
    take: barcode ? 1 : 100,
    select: {
      id: true,
      codigo: true,
      codigoBarras: true,
      nombre: true,
      nombreGenerico: true,
      presentacion: true,
      ubicacion: true,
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
      categoria: {
        select: { nombre: true },
      },
      stock: {
        where: { sucursalId: cashier.sucursalId },
        select: { cantidadDisponible: true },
      },
      lotes: {
        where: { sucursalId: cashier.sucursalId, estado: "ACTIVO" },
        orderBy: { fechaVencimiento: "asc" },
        select: {
          id: true,
          numeroLote: true,
          fechaVencimiento: true,
          stockLotes: { select: { cantidad: true } },
        },
      },
    },
  });

  const branchPrices = await getBranchPrices(cashier.sucursalId, products.map(({ id }) => id));

  return NextResponse.json({
    products: products.map((product) => ({
      ...product,
      precioVenta: branchPrices.get(product.id) ?? Number(product.precioVenta),
      precioCompra: Number(product.precioCompra),
      peso: product.peso ? Number(product.peso) : null,
      volumen: product.volumen ? Number(product.volumen) : null,
      nombreGenerico: product.nombreGenerico,
      presentacion: product.presentacion,
      marca: product.marca?.nombre ?? null,
      categoria: product.subcategoria?.categoria?.nombre ?? product.categoria?.nombre ?? null,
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
      lotes: product.lotes
        .map((lote) => ({
          id: lote.id,
          numero: lote.numeroLote,
          vence: lote.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
          cantidad: lote.stockLotes.reduce((total, stock) => total + Number(stock.cantidad), 0),
        }))
        .filter((lote) => lote.cantidad > 0),
    })),
    salesConfig,
  });
}
