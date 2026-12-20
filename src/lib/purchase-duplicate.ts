import type { Prisma } from "@prisma/client";

// Números que se escriben cuando la compra no tiene factura: no identifican nada.
const withoutNumber = ["", "0", "-", "s/n", "sn"];

/**
 * Compra activa con la misma factura del mismo proveedor. Si ambas traen código de
 * autorización y son distintos, son facturas diferentes aunque repitan el número.
 */
export async function findDuplicatePurchase(
  transaction: Prisma.TransactionClient,
  input: {
    invoiceNumber: string;
    authorizationCode: string | null;
    supplierId: number | null;
    supplierName: string;
    supplierNit: string;
    exceptId?: number;
  },
) {
  const number = input.invoiceNumber.trim();
  if (withoutNumber.includes(number.toLowerCase())) return null;
  const sameSupplier: Prisma.CompraWhereInput[] = [];
  if (input.supplierId) sameSupplier.push({ idProveedor: input.supplierId });
  if (input.supplierName) sameSupplier.push({ razonSocial: { equals: input.supplierName, mode: "insensitive" } });
  if (input.supplierNit && input.supplierNit !== "0") sameSupplier.push({ nitProveedor: input.supplierNit });

  return transaction.compra.findFirst({
    where: {
      nroFactura: { equals: number, mode: "insensitive" },
      estado: { equals: "ACTIVA", mode: "insensitive" },
      ...(input.exceptId ? { id: { not: input.exceptId } } : {}),
      AND: [
        sameSupplier.length ? { OR: sameSupplier } : { idProveedor: null },
        input.authorizationCode
          ? { OR: [{ codigoAutorizacion: null }, { codigoAutorizacion: input.authorizationCode }] }
          : {},
      ],
    },
    select: { id: true },
  });
}

export const duplicatePurchaseMessage = (invoiceNumber: string, purchaseId: number) =>
  `La factura N° ${invoiceNumber} de ese proveedor ya está registrada (compra #${purchaseId}).`;
