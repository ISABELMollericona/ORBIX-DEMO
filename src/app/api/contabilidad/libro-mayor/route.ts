import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

function parseDate(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

export async function GET(request: Request) {
  const access = await requirePermission("finanzas", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const search = new URL(request.url).searchParams;
  const accountIdValue = search.get("cuentaId");
  const fromValue = search.get("desde");
  const toValue = search.get("hasta");
  if (accountIdValue && (!/^\d+$/.test(accountIdValue) || Number(accountIdValue) <= 0)) {
    return NextResponse.json({ error: "La cuenta seleccionada no es válida." }, { status: 400 });
  }
  const accounts = await prisma.planCuenta.findMany({
    where: { estado: "ACTIVO", esDetalle: true },
    orderBy: { codigo: "asc" },
    select: { id: true, codigo: true, nombre: true, naturaleza: true },
  });
  if (!accountIdValue) return NextResponse.json({ accounts, ledger: null });

  const from = parseDate(fromValue);
  const to = parseDate(toValue);
  if (!from || !to || to < from || to.getTime() - from.getTime() > 366 * 24 * 60 * 60 * 1000) {
    return NextResponse.json({ error: "Indica un rango de fechas válido de hasta 367 días." }, { status: 400 });
  }
  const accountId = Number(accountIdValue);
  const account = accounts.find((item) => item.id === accountId);
  if (!account) return NextResponse.json({ error: "La cuenta no existe, está inactiva o no admite movimientos." }, { status: 404 });

  const until = new Date(to);
  until.setUTCDate(until.getUTCDate() + 1);
  const [opening, details] = await Promise.all([
    prisma.detalleLibroDiario.aggregate({
      where: {
        idCuenta: accountId,
        asiento: { estado: "ACTIVO", fecha: { lt: from } },
      },
      _sum: { debe: true, haber: true },
    }),
    prisma.detalleLibroDiario.findMany({
      where: {
        idCuenta: accountId,
        asiento: { estado: "ACTIVO", fecha: { gte: from, lt: until } },
      },
      orderBy: [{ asiento: { fecha: "asc" } }, { id: "asc" }],
      take: 1_000,
      select: {
        id: true,
        debe: true,
        haber: true,
        glosa: true,
        asiento: {
          select: { fecha: true, nroAsiento: true, glosa: true, tipoAsiento: true, referencia: true },
        },
      },
    }),
  ]);
  const openingDebit = Number(opening._sum.debe ?? 0);
  const openingCredit = Number(opening._sum.haber ?? 0);
  const isDebitNature = account.naturaleza === "DEUDORA";
  let runningBalance = isDebitNature ? openingDebit - openingCredit : openingCredit - openingDebit;
  const ledgerLines = details.map((detail) => {
    const debit = Number(detail.debe);
    const credit = Number(detail.haber);
    runningBalance += isDebitNature ? debit - credit : credit - debit;
    return {
      id: detail.id,
      fecha: detail.asiento.fecha,
      nroAsiento: detail.asiento.nroAsiento,
      glosa: detail.glosa || detail.asiento.glosa || "—",
      tipoAsiento: detail.asiento.tipoAsiento,
      referencia: detail.asiento.referencia,
      debe: debit,
      haber: credit,
      saldo: runningBalance,
    };
  });

  return NextResponse.json({
    accounts,
    ledger: {
      account,
      from,
      to,
      openingDebit,
      openingCredit,
      openingBalance: isDebitNature ? openingDebit - openingCredit : openingCredit - openingDebit,
      debitTotal: ledgerLines.reduce((sum, line) => sum + line.debe, 0),
      creditTotal: ledgerLines.reduce((sum, line) => sum + line.haber, 0),
      closingBalance: runningBalance,
      truncated: ledgerLines.length === 1_000,
      lines: ledgerLines,
    },
  });
}
