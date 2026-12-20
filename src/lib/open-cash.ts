import type { Prisma } from "@prisma/client";

// Una venta usa la sucursal de la caja abierta: antes de quitar una sucursal hay que cerrarla.
// Las cajas de usuarios desactivados no cuentan, porque ya no pueden vender.
export async function openCashRegisters(transaction: Prisma.TransactionClient, where: Prisma.CajaSesionWhereInput = {}) {
  return transaction.cajaSesion.findMany({
    where: { AND: [{ estado: "ABIERTA", usuario: { estado: "ACTIVO" } }, where] },
    select: { idUsuario: true, sucursalId: true, usuario: { select: { nombre: true, rol: { select: { esAdmin: true } } } } },
  });
}

export function cashierNames(registers: { usuario: { nombre: string } }[]) {
  return [...new Set(registers.map(({ usuario }) => usuario.nombre))].join(", ");
}
