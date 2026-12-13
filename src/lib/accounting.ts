import { Prisma } from "@prisma/client";
import { cookies } from "next/headers";
import { branchSelectionCookieName } from "@/lib/branch-access";

type TransactionClient = Omit<
  Prisma.TransactionClient,
  "$executeRaw" | "$executeRawUnsafe" | "$queryRaw" | "$queryRawUnsafe" | "$runCommandRaw"
>;

// Códigos fijos de CHAVIX (ContabilidadAutomaticaService y su plan de cuentas inicial).
const accountCodes = {
  ventas_efectivo: "1.1.01", // Caja
  ventas_banco: "1.1.01", // CHAVIX lleva a Caja cualquier forma de pago
  cuentas_por_cobrar: "1.1.04",
  inventario: "1.1.05",
  credito_fiscal: "1.1.07",
  cuentas_por_pagar: "2.1.01",
  debito_fiscal: "2.1.02",
  ventas_ingreso: "4.1.01",
  devoluciones_ventas: "4.1.02",
  costo_ventas: "6.1.01",
} as const;

type AccountKey = keyof typeof accountCodes;

// "Mapeo contable" (extra de ORBIX): si hay una cuenta elegida y válida, reemplaza al código fijo.
const mappingTypes: Partial<Record<AccountKey, string>> = {
  ventas_ingreso: "INGRESO",
  ventas_efectivo: "ACTIVO",
  ventas_banco: "ACTIVO",
  cuentas_por_cobrar: "ACTIVO",
  inventario: "ACTIVO",
  cuentas_por_pagar: "PASIVO",
  costo_ventas: "GASTO",
};

type AccountingLine = {
  accountKey: AccountKey;
  debit?: Prisma.Decimal;
  credit?: Prisma.Decimal;
  gloss?: string;
};

// IVA 13 % incluido en el total, como CHAVIX: base = total / 1.13 e IVA = total - base.
export function splitVat(total: Prisma.Decimal) {
  const base = total.dividedBy("1.13").toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  return { base, vat: total.minus(base) };
}

/** Cuentas, mapeo y sucursal de trabajo. Se puede leer una vez y usar en varios asientos. */
export async function loadJournalContext(client: TransactionClient, keys: AccountKey[] = Object.keys(accountCodes) as AccountKey[]) {
  const mappings = await client.configuracion.findMany({
    where: { clave: { in: keys } },
    select: { clave: true, valor: true },
  });
  const mappedIds = new Map(mappings.map((mapping) => [mapping.clave, Number(mapping.valor)]));
  const accounts = await client.planCuenta.findMany({
    where: {
      estado: "ACTIVO",
      OR: [
        { codigo: { in: keys.map((key) => accountCodes[key]) } },
        { id: { in: Array.from(mappedIds.values()).filter((id) => Number.isSafeInteger(id) && id > 0) } },
      ],
    },
    select: { id: true, codigo: true, tipo: true, esDetalle: true },
  });
  // El asiento queda en la sucursal en la que se está trabajando, como en CHAVIX.
  const selectedBranch = Number((await cookies()).get(branchSelectionCookieName)?.value);
  const branch = selectedBranch > 0
    ? await client.sucursal.findFirst({ where: { id: selectedBranch, estado: 1 }, select: { id: true } })
    : null;
  return { mappedIds, accounts, branchId: branch?.id ?? 1 };
}

// Como en CHAVIX, la contabilidad automática no es crítica: si falta una cuenta,
// la operación se guarda igual y solo se omite el asiento (no se escribe nada).
export async function createAutomaticJournalEntry(
  transaction: TransactionClient,
  input: {
    date?: Date;
    description: string;
    reference: string;
    lines: AccountingLine[];
  },
  context?: Awaited<ReturnType<typeof loadJournalContext>>,
) {
  const zero = new Prisma.Decimal(0);
  const lines = input.lines.filter((line) => line.debit?.gt(0) || line.credit?.gt(0));
  const debitTotal = lines.reduce((sum, line) => sum.plus(line.debit ?? zero), zero);
  const creditTotal = lines.reduce((sum, line) => sum.plus(line.credit ?? zero), zero);
  if (debitTotal.lte(0) || !debitTotal.equals(creditTotal)) {
    console.error(`Sin asiento contable para ${input.reference}: importes en cero o descuadrados.`);
    return null;
  }

  const keys = Array.from(new Set(lines.map((line) => line.accountKey)));
  const { mappedIds, accounts, branchId } = context ?? await loadJournalContext(transaction, keys);
  const accountFor = (key: AccountKey) =>
    accounts.find((account) => account.id === mappedIds.get(key) && account.esDetalle
      // CHAVIX tiene cuentas de tipo COSTO además de GASTO.
      && (account.tipo === mappingTypes[key] || (key === "costo_ventas" && account.tipo === "COSTO")))
    ?? accounts.find((account) => account.codigo === accountCodes[key]);

  const missing = keys.filter((key) => !accountFor(key)).map((key) => accountCodes[key]);
  if (missing.length > 0) {
    console.warn(`Sin asiento contable para ${input.reference}: faltan las cuentas ${missing.join(", ")}.`);
    return null;
  }

  // Dos formas de pago que caen en la misma cuenta quedan en una sola línea.
  const merged = new Map<string, { idCuenta: number; debe: Prisma.Decimal; haber: Prisma.Decimal; glosa: string }>();
  for (const line of lines) {
    const idCuenta = accountFor(line.accountKey)!.id;
    const side = line.debit?.gt(0) ? "D" : "H";
    const current = merged.get(`${idCuenta}${side}`);
    merged.set(`${idCuenta}${side}`, {
      idCuenta,
      debe: (current?.debe ?? zero).plus(line.debit ?? zero),
      haber: (current?.haber ?? zero).plus(line.credit ?? zero),
      glosa: current?.glosa ?? line.gloss ?? input.description,
    });
  }

  const entry = await transaction.libroDiario.create({
    data: {
      fecha: input.date ?? new Date(),
      glosa: input.description,
      tipoAsiento: "DIARIO",
      estado: "APROBADO",
      sucursalId: branchId,
      referencia: input.reference,
    },
    select: { id: true, numero: true },
  });
  // Aparte y sin releer el asiento: un viaje menos a la base.
  await transaction.detalleLibroDiario.createMany({
    data: Array.from(merged.values(), (detail) => ({ ...detail, idAsiento: entry.id })),
  });
  return entry;
}

export function decimalAmount(cents: number) {
  return new Prisma.Decimal((cents / 100).toFixed(2));
}
