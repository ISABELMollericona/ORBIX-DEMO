import { NextResponse } from "next/server";
import { dayEnd, dayStart } from "@/lib/analysis-scope";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export async function GET(request: Request) {
  const access = await requirePermission("contabilidad_libromayor", "VER");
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
    select: { id: true, codigo: true, nombre: true, naturaleza: true, tipo: true },
  });
  if (!accountIdValue) return NextResponse.json({ accounts, ledger: null });

  // Las fechas son opcionales, como en CHAVIX; los días se cuentan en hora de Bolivia.
  const from = dayStart(fromValue);
  const to = dayEnd(toValue);
  const branches = await getBranchAccess(access.userId);
  const sucursalId = branches?.consolidated ? { in: branches.branchIds } : branches?.selectedBranchId ?? 1;
  const accountId = Number(accountIdValue);
  const account = accounts.find((item) => item.id === accountId);
  if (!account) return NextResponse.json({ error: "La cuenta no existe, está inactiva o no admite movimientos." }, { status: 404 });

  const [opening, details] = await Promise.all([
    from
      ? prisma.detalleLibroDiario.aggregate({
          where: { activo: true, idCuenta: accountId, asiento: { sucursalId, estado: { not: "ANULADO" }, fecha: { lt: from } } },
          _sum: { debe: true, haber: true },
        })
      : { _sum: { debe: null, haber: null } },
    prisma.detalleLibroDiario.findMany({
      where: {
        activo: true,
        idCuenta: accountId,
        asiento: { sucursalId, estado: { not: "ANULADO" }, fecha: { gte: from, lte: to } },
      },
      orderBy: [{ asiento: { fecha: "asc" } }, { id: "asc" }],
      select: {
        id: true,
        debe: true,
        haber: true,
        glosa: true,
        asiento: {
          select: { fecha: true, numero: true, glosa: true, tipoAsiento: true, referencia: true },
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
      nroAsiento: String(detail.asiento.numero),
      asientoGlosa: detail.asiento.glosa ?? "",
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
      truncated: false,
      lines: ledgerLines,
    },
  });
}
