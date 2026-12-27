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

/** Fecha de un movimiento: la elegida en el formulario y, si no se eligió, la de registro. */
export function movementDate({ fechaDocumento, createdAt }: { fechaDocumento: Date | null; createdAt: Date }) {
  if (!fechaDocumento) return createdAt;
  const day = fechaDocumento.toISOString().slice(0, 10);
  const registered = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(createdAt);
  // El mismo día conserva la hora de registro, para que el orden no cambie.
  return day === registered ? createdAt : new Date(`${day}T12:00:00-04:00`);
}

/** Condición para buscar movimientos por esa misma fecha. */
export function movementDateWhere(from: string, to?: string): Prisma.MovimientoInventarioWhereInput {
  return {
    OR: [
      { fechaDocumento: { gte: new Date(`${from}T00:00:00.000Z`), ...(to ? { lte: new Date(`${to}T00:00:00.000Z`) } : {}) } },
      { fechaDocumento: null, createdAt: { gte: new Date(`${from}T00:00:00.000-04:00`), ...(to ? { lte: new Date(`${to}T23:59:59.999-04:00`) } : {}) } },
    ],
  };
}
