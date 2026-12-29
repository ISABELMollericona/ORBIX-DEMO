// Lo que el punto de venta lee de productos y configuración: lo usan la búsqueda y la copia sin internet.
import type { Prisma } from "@prisma/client";
import { getBranchPrices } from "@/lib/branch-prices";
import { prisma } from "@/lib/prisma";

export async function leerConfiguracionVenta() {
  const rows = await prisma.configuracion.findMany({
    where: {
      clave: {
        in: [
          "factura_descuento_por_producto", "factura_mostrar_precio_compra", "siat_tipo_cambio", "vender_vencidos",
          "nombre_comercial", "razon_social", "nit", "direccion", "telefono",
          "empresa_nombre_negocio", "empresa_nombre", "empresa_nit", "empresa_direccion", "empresa_telefono",
        ],
      },
    },
    select: { clave: true, valor: true },
  });
  const configuration = new Map(rows.map((row) => [row.clave, row.valor]));
  // El alias antiguo solo vale si la clave nueva no existe: vacío guardado = vacío.
  const setting = (key: string, legacy: string) => configuration.get(key) ?? configuration.get(legacy) ?? "";
  return {
    productDiscountEnabled: configuration.get("factura_descuento_por_producto") === "1",
    purchasePriceEnabled: configuration.get("factura_mostrar_precio_compra") === "1",
    sellExpired: configuration.get("vender_vencidos") === "1",
    exchangeRate: Number(configuration.get("siat_tipo_cambio")) > 0 ? Number(configuration.get("siat_tipo_cambio")) : 1,
    company: {
      nombre: setting("nombre_comercial", "empresa_nombre_negocio") || setting("razon_social", "empresa_nombre"),
      nit: setting("nit", "empresa_nit"),
      direccion: setting("direccion", "empresa_direccion"),
      telefono: setting("telefono", "empresa_telefono"),
    },
  };
}

export async function leerProductosVenta(
  sucursalId: number | null,
  where: Prisma.ProductoWhereInput,
  take?: number,
) {
  const sellExpired = (await prisma.configuracion.findUnique({ where: { clave: "vender_vencidos" } }))?.valor === "1";
  const products = await prisma.producto.findMany({
    where: { estado: "ACTIVO", soloCompra: false, ...where },
    orderBy: { nombre: "asc" },
    take,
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
        where: { sucursalId },
        select: { cantidadDisponible: true },
      },
      lotes: {
        where: { sucursalId, estado: { in: sellExpired ? ["ACTIVO", "VENCIDO"] : ["ACTIVO"] } },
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

  const branchPrices = await getBranchPrices(sucursalId, products.map(({ id }) => id));

  return products.map((product) => {
    const lotes = product.lotes
      .map((lote) => ({
        id: lote.id,
        numero: lote.numeroLote,
        vence: lote.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
        cantidad: lote.stockLotes.reduce((total, stock) => total + Number(stock.cantidad), 0),
      }))
      .filter((lote) => lote.cantidad > 0);
    return {
      ...product,
      precioVenta: branchPrices.get(product.id) ?? Number(product.precioVenta),
      precioCompra: Number(product.precioCompra),
      peso: product.peso ? Number(product.peso) : null,
      volumen: product.volumen ? Number(product.volumen) : null,
      marca: product.marca?.nombre ?? null,
      categoria: product.subcategoria?.categoria?.nombre ?? product.categoria?.nombre ?? null,
      subcategoria: product.subcategoria?.nombre ?? null,
      disponible: product.stock.reduce((total, stock) => total + Number(stock.cantidadDisponible), 0),
      vencimiento: lotes.find((lote) => lote.vence)?.vence ?? null,
      lote: lotes[0]?.numero ?? "SIN LOTE",
      stock: undefined,
      lotes,
    };
  });
}
