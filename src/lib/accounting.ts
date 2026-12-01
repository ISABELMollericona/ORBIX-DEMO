import { Prisma } from "@prisma/client";

type TransactionClient = Omit<
  Prisma.TransactionClient,
  "$executeRaw" | "$executeRawUnsafe" | "$queryRaw" | "$queryRawUnsafe" | "$runCommandRaw"
>;

type AccountingLine = {
  accountKey: "ventas_ingreso" | "ventas_efectivo" | "ventas_banco" | "cuentas_por_cobrar" | "inventario" | "costo_ventas" | "cuentas_por_pagar";
  debit: Prisma.Decimal;
  credit: Prisma.Decimal;
};

const accountKeys = [
  "ventas_ingreso",
  "ventas_efectivo",
  "ventas_banco",
  "cuentas_por_cobrar",
  "inventario",
  "costo_ventas",
  "cuentas_por_pagar",
] as const;

export async function createMappedJournalEntry(
  transaction: TransactionClient,
  input: {
    date?: Date;
    description: string;
    reference?: string | null;
    lines: AccountingLine[];
  },
) {
  const requiredKeys = Array.from(new Set(input.lines.map((line) => line.accountKey)));
  const mappings = await transaction.configuracion.findMany({
    where: { clave: { in: Array.from(accountKeys) } },
    select: { clave: true, valor: true },
  });
  const mappingByKey = new Map(
    mappings.map((mapping) => [mapping.clave, Number(mapping.valor)]),
  );
  const accountIds = requiredKeys
    .map((key) => mappingByKey.get(key))
    .filter((id): id is number => Number.isSafeInteger(id) && (id ?? 0) > 0);
  if (accountIds.length !== requiredKeys.length) return null;

  const accounts = await transaction.planCuenta.findMany({
    where: { id: { in: accountIds }, estado: "ACTIVO", esDetalle: true },
    select: { id: true },
  });
  if (accounts.length !== accountIds.length) return null;

  const debitCents = input.lines.reduce(
    (sum, line) => sum + Math.round(line.debit.toNumber() * 100),
    0,
  );
  const creditCents = input.lines.reduce(
    (sum, line) => sum + Math.round(line.credit.toNumber() * 100),
    0,
  );
  if (debitCents <= 0 || debitCents !== creditCents) return null;

  const mappingAccountId = (key: AccountingLine["accountKey"]) => mappingByKey.get(key)!;
  return transaction.libroDiario.create({
    data: {
      fecha: input.date ?? new Date(),
      glosa: input.description,
      tipoAsiento: "AUTOMATICO",
      referencia: input.reference ?? null,
      detalles: {
        create: input.lines.map((line) => ({
          idCuenta: mappingAccountId(line.accountKey),
          debe: line.debit,
          haber: line.credit,
          glosa: input.description,
        })),
      },
    },
    select: { id: true, nroAsiento: true },
  });
}

export function decimalAmount(cents: number) {
  return new Prisma.Decimal((cents / 100).toFixed(2));
}
