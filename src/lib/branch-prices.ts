import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// Precios de venta por sucursal, con las mismas reglas que CHAVIX (App\Support\Sucursales).
export const branchPricesEnabledKey = "precios_sucursal_habilitado";
export const branchPricesListKey = "precios_sucursal_lista";

type Client = Prisma.TransactionClient | typeof prisma;

export async function getBranchPriceSettings(client: Client = prisma) {
  const rows = await client.configuracion.findMany({
    where: { clave: { in: [branchPricesEnabledKey, branchPricesListKey] } },
    select: { clave: true, valor: true },
  });
  const values = new Map(rows.map((row) => [row.clave, row.valor]));
  let branchIds: number[] = [];
  try {
    const list: unknown = JSON.parse(values.get(branchPricesListKey) ?? "[]");
    if (Array.isArray(list)) branchIds = list.filter((id): id is number => Number.isSafeInteger(id));
  } catch {
    branchIds = [];
  }
  return { enabled: values.get(branchPricesEnabledKey) === "1", branchIds };
}

/** Precios propios de la sucursal. Vacío si la sucursal no usa precio propio (vale el general). */
export async function getBranchPrices(branchId: number | null, productIds: number[], client: Client = prisma) {
  const prices = new Map<number, number>();
  if (!branchId || productIds.length === 0) return prices;
  const settings = await getBranchPriceSettings(client);
  if (!settings.enabled || !settings.branchIds.includes(branchId)) return prices;
  const branch = await client.sucursal.findUnique({ where: { id: branchId }, select: { tipo: true } });
  if (!branch || branch.tipo === "ALMACEN") return prices;
  const rows = await client.precioProductoSucursal.findMany({
    where: { activo: true, sucursalId: branchId, productoId: { in: productIds } },
    select: { productoId: true, precioVenta: true },
  });
  for (const row of rows) prices.set(row.productoId, Number(row.precioVenta));
  return prices;
}
