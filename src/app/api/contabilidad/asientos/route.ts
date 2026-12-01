import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

class JournalEntryError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "JournalEntryError";
  }
}

type JournalLineInput = { accountId: number; debit: number; credit: number };
type JournalInput = {
  date: string;
  description: string;
  reference: string | null;
  lines: JournalLineInput[];
};

function isJournalInput(value: unknown): value is JournalInput {
  if (!value || typeof value !== "object") return false;
  if (
    !("date" in value) ||
    typeof value.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value.date) ||
    !("description" in value) ||
    typeof value.description !== "string" ||
    value.description.trim().length < 3 ||
    value.description.trim().length > 500 ||
    !("reference" in value) ||
    (value.reference !== null &&
      (typeof value.reference !== "string" || value.reference.trim().length > 120)) ||
    !("lines" in value) ||
    !Array.isArray(value.lines) ||
    value.lines.length < 2 ||
    value.lines.length > 100
  ) {
    return false;
  }
  return value.lines.every((line) => {
    if (!line || typeof line !== "object") return false;
    return (
      "accountId" in line &&
      typeof line.accountId === "number" &&
      Number.isSafeInteger(line.accountId) &&
      line.accountId > 0 &&
      "debit" in line &&
      typeof line.debit === "number" &&
      Number.isFinite(line.debit) &&
      line.debit >= 0 &&
      line.debit <= 1_000_000_000 &&
      Math.round(line.debit * 100) / 100 === line.debit &&
      "credit" in line &&
      typeof line.credit === "number" &&
      Number.isFinite(line.credit) &&
      line.credit >= 0 &&
      line.credit <= 1_000_000_000 &&
      Math.round(line.credit * 100) / 100 === line.credit &&
      ((line.debit > 0 && line.credit === 0) || (line.credit > 0 && line.debit === 0))
    );
  });
}

export async function GET() {
  const access = await requirePermission("finanzas", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const entries = await prisma.libroDiario.findMany({
    orderBy: [{ fecha: "desc" }, { id: "desc" }],
    take: 100,
    include: {
      detalles: {
        orderBy: { id: "asc" },
        select: {
          id: true,
          debe: true,
          haber: true,
          glosa: true,
          cuenta: { select: { id: true, codigo: true, nombre: true } },
        },
      },
    },
  });
  return NextResponse.json({
    entries: entries.map((entry) => ({
      ...entry,
      detalles: entry.detalles.map((line) => ({
        ...line,
        debe: Number(line.debe),
        haber: Number(line.haber),
      })),
    })),
  });
}

export async function POST(request: Request) {
  const access = await requirePermission("finanzas", "CREAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!isJournalInput(body)) {
    return NextResponse.json({ error: "Completa fecha, glosa y al menos dos líneas contables válidas." }, { status: 400 });
  }

  const debitCents = body.lines.reduce((sum, line) => sum + Math.round(line.debit * 100), 0);
  const creditCents = body.lines.reduce((sum, line) => sum + Math.round(line.credit * 100), 0);
  if (
    !Number.isSafeInteger(debitCents) ||
    !Number.isSafeInteger(creditCents) ||
    debitCents <= 0 ||
    debitCents !== creditCents
  ) {
    return NextResponse.json({ error: "El asiento debe cuadrar: la suma del debe debe ser igual al haber." }, { status: 400 });
  }
  const entryDate = new Date(`${body.date}T12:00:00-04:00`);
  if (Number.isNaN(entryDate.getTime()) || entryDate.toISOString().slice(0, 10) !== body.date) {
    return NextResponse.json({ error: "La fecha del asiento no existe." }, { status: 400 });
  }

  try {
    const entry = await prisma.$transaction(
      async (transaction) => {
        const accountIds = Array.from(new Set(body.lines.map((line) => line.accountId)));
        const accounts = await transaction.planCuenta.findMany({
          where: { id: { in: accountIds }, estado: "ACTIVO", esDetalle: true },
          select: { id: true },
        });
        if (accounts.length !== accountIds.length) {
          throw new JournalEntryError(
            "Una o más cuentas no existen, están inactivas o no admiten movimientos.",
            400,
          );
        }
        const created = await transaction.libroDiario.create({
          data: {
            fecha: entryDate,
            glosa: body.description.trim(),
            tipoAsiento: "MANUAL",
            referencia: body.reference?.trim() || null,
            detalles: {
              create: body.lines.map((line) => ({
                idCuenta: line.accountId,
                debe: new Prisma.Decimal(line.debit.toFixed(2)),
                haber: new Prisma.Decimal(line.credit.toFixed(2)),
                glosa: body.description.trim(),
              })),
            },
          },
          select: { id: true, fecha: true, glosa: true },
        });
        return {
          ...created,
          debit: debitCents / 100,
          credit: creditCents / 100,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return NextResponse.json({ entry }, { status: 201 });
  } catch (error) {
    if (error instanceof JournalEntryError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return NextResponse.json({ error: "El libro diario cambió. Actualiza la página e inténtalo otra vez." }, { status: 409 });
    }
    throw error;
  }
}
