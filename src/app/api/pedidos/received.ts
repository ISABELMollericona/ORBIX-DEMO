import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// Cuánto se recibió de cada pedido. No se guarda aparte: se calcula con las compras
// que se registraron desde el pedido (su ingreso lleva la nota «Pedido #N») y que no están anuladas.

type Client = Prisma.TransactionClient | typeof prisma;
export type Received = Map<number, number>; // producto → cantidad

export const orderNoteFor = (orderId: number) => `Pedido #${orderId}`;

export async function receivedByOrder(client: Client, orderIds: number[]) {
  const result = new Map<number, Received>();
  if (!orderIds.length) return result;
  const movements = await client.movimientoInventario.findMany({
    where: { subtipo: "COMPRA", observacion: { in: orderIds.map(orderNoteFor) } },
    select: { observacion: true, documentoReferencia: true },
  });
  const orderByPurchase = new Map<number, number>();
  for (const movement of movements) {
    const purchaseId = Number(movement.documentoReferencia?.slice("Compra #".length));
    const orderId = Number(movement.observacion?.slice("Pedido #".length));
    if (Number.isSafeInteger(purchaseId) && purchaseId > 0) orderByPurchase.set(purchaseId, orderId);
  }
  if (!orderByPurchase.size) return result;
  const details = await client.detalleCompra.findMany({
    where: { activo: true, idCompra: { in: [...orderByPurchase.keys()] }, compra: { estado: { not: "ANULADA" } } },
    select: { idCompra: true, idProducto: true, cantidad: true },
  });
  for (const detail of details) {
    const orderId = orderByPurchase.get(detail.idCompra)!;
    const received = result.get(orderId) ?? new Map<number, number>();
    received.set(detail.idProducto, (received.get(detail.idProducto) ?? 0) + Number(detail.cantidad));
    result.set(orderId, received);
  }
  return result;
}

type OrderLine = { idProducto: number; cantidad: number };

/** Lo que falta de cada línea, en el mismo orden (un producto repetido se descuenta una sola vez). */
export function pendingByLine(lines: OrderLine[], received: Received | undefined) {
  const available = new Map(received);
  return lines.map((line) => {
    const taken = Math.min(line.cantidad, available.get(line.idProducto) ?? 0);
    available.set(line.idProducto, (available.get(line.idProducto) ?? 0) - taken);
    return line.cantidad - taken;
  });
}

export const isComplete = (lines: OrderLine[], received: Received | undefined) =>
  pendingByLine(lines, received).every((pending) => pending <= 0);
