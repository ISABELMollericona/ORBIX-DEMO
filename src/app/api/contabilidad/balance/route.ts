import { NextResponse } from "next/server";
import { dayEnd, dayStart } from "@/lib/analysis-scope";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

// Balance de sumas y saldos, como balanceSumasYSaldos de CHAVIX.
export async function GET(request: Request) {
  const access = await requirePermission("contabilidad_libromayor", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const search = new URL(request.url).searchParams;
  const branches = await getBranchAccess(access.userId);
  const branchId = branches?.consolidated ? { in: branches.branchIds } : branches?.selectedBranchId ?? 1;
  const accounts = await prisma.planCuenta.findMany({
    where: { estado: "ACTIVO", esDetalle: true },
    orderBy: { codigo: "asc" },
    select: { id: true, codigo: true, nombre: true, tipo: true },
  });
  const totals = await prisma.detalleLibroDiario.groupBy({
    by: ["idCuenta"],
    where: {
      activo: true,
      asiento: {
        sucursalId: branchId,
        estado: { not: "ANULADO" },
        fecha: { gte: dayStart(search.get("desde")), lte: dayEnd(search.get("hasta")) },
      },
    },
    _sum: { debe: true, haber: true },
  });
  const byAccount = new Map(totals.map((row) => [row.idCuenta, row._sum]));

  const balance = accounts.flatMap((account) => {
    const sums = byAccount.get(account.id);
    const debe = Number(sums?.debe ?? 0);
    const haber = Number(sums?.haber ?? 0);
    if (debe === 0 && haber === 0) return [];
    return [{
      ...account,
      totalDebe: debe,
      totalHaber: haber,
      saldoDeudor: Math.max(0, Math.round((debe - haber) * 100) / 100),
      saldoAcreedor: Math.max(0, Math.round((haber - debe) * 100) / 100),
    }];
  });
  return NextResponse.json({ balance });
}
