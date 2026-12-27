import { prisma } from "@/lib/prisma";

type AlertProduct = {
  id: number;
  minimum: number;
  stock: { sucursalId: number | null; cantidadDisponible: unknown }[];
};

/**
 * Mantiene la tabla alertas_stock_bajo (leida = false es una alerta ACTIVA):
 * abre una por producto y sucursal al llegar al mínimo y la cierra al reponer.
 * La fecha es la del movimiento que dejó el stock en el mínimo, si existe.
 * Devuelve la fecha de la alerta activa más antigua de cada producto.
 */
export async function syncStockAlerts(branchIds: number[], products: AlertProduct[]) {
  const low = new Map<string, { productId: number; branchId: number; stock: number; minimum: number }>();
  // En "Todas" no se abren alertas donde el producto nunca estuvo, pero las ya abiertas se conservan.
  const unseen = new Set<string>();
  for (const branchId of branchIds) {
    for (const product of products) {
      const stock = product.stock
        .filter((row) => row.sucursalId === branchId)
        .reduce((sum, row) => sum + Number(row.cantidadDisponible), 0);
      // Sin fila de stock, el producto nunca estuvo en esa sucursal: solo alerta si es la única consultada.
      const known = branchIds.length === 1 || product.stock.some((row) => row.sucursalId === branchId);
      if (known && stock <= product.minimum) {
        low.set(`${product.id}:${branchId}`, { productId: product.id, branchId, stock, minimum: product.minimum });
      } else if (!known) {
        unseen.add(`${product.id}:${branchId}`);
      }
    }
  }

  const [active, movements] = await Promise.all([
    prisma.alertaStockBajo.findMany({ where: { leida: false, sucursalId: { in: branchIds } } }),
    prisma.movimientoInventario.findMany({
      where: { sucursalId: { in: branchIds }, idProducto: { in: [...new Set([...low.values()].map((item) => item.productId))] } },
      orderBy: { createdAt: "desc" },
      take: 10_000,
      select: { idProducto: true, sucursalId: true, stockAnterior: true, stockPosterior: true, createdAt: true },
    }),
  ]);

  // Último cruce hacia el mínimo (los movimientos vienen del más reciente al más antiguo).
  const crossed = new Map<string, Date>();
  for (const movement of movements) {
    const key = `${movement.idProducto}:${movement.sucursalId}`;
    const item = low.get(key);
    if (!item || crossed.has(key) || movement.stockAnterior === null || movement.stockPosterior === null) continue;
    if (Number(movement.stockAnterior) > item.minimum && Number(movement.stockPosterior) <= item.minimum) {
      crossed.set(key, movement.createdAt);
    }
  }

  const open = new Map(active.map((alert) => [`${alert.idProducto}:${alert.sucursalId}`, alert]));
  const closed: number[] = [];
  const updates = [];
  for (const [key, alert] of open) {
    const item = low.get(key);
    const again = crossed.get(key);
    if (!item && unseen.has(key)) continue;
    // Se cierra si ya se repuso, o si se repuso y volvió a bajar desde la última consulta.
    if (!item || (again && again > alert.createdAt)) {
      closed.push(alert.id);
      open.delete(key);
    } else if (Number(alert.stockActual) !== item.stock || alert.stockMinimo !== item.minimum) {
      updates.push(prisma.alertaStockBajo.update({
        where: { id: alert.id },
        data: { stockActual: item.stock, stockMinimo: item.minimum },
      }));
    }
  }
  const created = [...low]
    .filter(([key]) => !open.has(key))
    .map(([key, item]) => ({
      idProducto: item.productId,
      sucursalId: item.branchId,
      stockActual: item.stock,
      stockMinimo: item.minimum,
      createdAt: crossed.get(key) ?? new Date(),
    }));

  if (closed.length || updates.length || created.length) {
    await prisma.$transaction([
      ...(closed.length ? [prisma.alertaStockBajo.updateMany({ where: { id: { in: closed } }, data: { leida: true } })] : []),
      ...updates,
      // skipDuplicates: dos consultas simultáneas no duplican la alerta (índice único parcial).
      ...(created.length ? [prisma.alertaStockBajo.createMany({ data: created, skipDuplicates: true })] : []),
    ]);
  }

  const dates = new Map<number, Date>();
  for (const alert of [...open.values(), ...created]) {
    const current = dates.get(alert.idProducto);
    if (!current || alert.createdAt < current) dates.set(alert.idProducto, alert.createdAt);
  }
  return dates;
}
