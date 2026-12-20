import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// Para las listas con miles de productos: la marca y las existencias se piden a la vez que los
// productos, en lugar de una detrás de otra (cada ida a la base en la nube se nota).

export async function brandNames() {
  const brands = await prisma.marca.findMany({ select: { id: true, nombre: true } });
  return new Map(brands.map((brand) => [brand.id, brand.nombre]));
}

/** Existencia disponible por producto, sumando las sucursales indicadas. */
export async function availableStock(sucursalId: number | Prisma.IntFilter) {
  const rows = await prisma.stock.groupBy({
    by: ["idProducto"],
    where: { sucursalId },
    _sum: { cantidadDisponible: true },
  });
  return new Map(rows.map((row) => [row.idProducto, Number(row._sum.cantidadDisponible ?? 0)]));
}
