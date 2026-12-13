import type { Prisma } from "@prisma/client";

// Proveedor de una compra, con las reglas de CHAVIX (ComprasController::guardarCompra):
// el elegido; si no, se busca por nombre fiscal o NIT; y si solo hay nombre nuevo, se crea.
export async function resolvePurchaseSupplier(
  transaction: Prisma.TransactionClient,
  body: object,
) {
  const text = (key: string, max: number) => {
    const value = (body as Record<string, unknown>)[key];
    return typeof value === "string" ? value.trim().slice(0, max) : "";
  };
  const requestedId = Number((body as Record<string, unknown>).supplierId);
  const nit = text("supplierNit", 50);
  const name = text("supplierName", 200);
  const select = { id: true, nombreFiscal: true, numeroDocumento: true } as const;

  let supplier = Number.isSafeInteger(requestedId) && requestedId > 0
    ? await transaction.proveedor.findUnique({ where: { id: requestedId }, select })
    : null;
  let created = false;
  if (!supplier && name) supplier = await transaction.proveedor.findFirst({ where: { nombreFiscal: name }, select });
  if (!supplier && nit) supplier = await transaction.proveedor.findFirst({ where: { numeroDocumento: nit }, select });
  if (!supplier && name) {
    supplier = await transaction.proveedor.create({
      data: { tipoDocumento: "NIT", numeroDocumento: nit || "0", nombreFiscal: name, estado: "ACTIVO" },
      select,
    });
    created = true;
  }

  return {
    id: supplier?.id ?? null,
    nit: nit || supplier?.numeroDocumento || "",
    name: name || supplier?.nombreFiscal || "",
    created,
  };
}
