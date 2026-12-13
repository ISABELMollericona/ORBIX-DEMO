import { NextResponse } from "next/server";
import { branchPricesEnabledKey, branchPricesListKey, getBranchPriceSettings } from "@/lib/branch-prices";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/privileges";
import { requirePermission } from "@/lib/require-permission";

const activeBranches = () =>
  prisma.sucursal.findMany({
    where: { estado: 1, tipo: { not: "ALMACEN" } },
    orderBy: { id: "asc" },
    select: { id: true, nombre: true },
  });

export async function GET() {
  const access = await requirePermission("configuraciones", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const [settings, branches] = await Promise.all([getBranchPriceSettings(), activeBranches()]);
  return NextResponse.json({ ...settings, branches });
}

export async function PUT(request: Request) {
  const access = await requirePermission("configuraciones", "EDITAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  let body: { enabled?: unknown; branchIds?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (typeof body?.enabled !== "boolean" || !Array.isArray(body.branchIds)) {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  const valid = new Set((await activeBranches()).map(({ id }) => id));
  const branchIds = Array.from(new Set(body.branchIds)).filter((id): id is number => typeof id === "number" && valid.has(id));
  const entries = [
    { clave: branchPricesEnabledKey, valor: body.enabled ? "1" : "0", tipo: "boolean" },
    { clave: branchPricesListKey, valor: JSON.stringify(branchIds), tipo: "json" },
  ];
  await prisma.$transaction(
    entries.map(({ clave, valor, tipo }) =>
      prisma.configuracion.upsert({
        where: { clave },
        update: { valor },
        create: { clave, valor, tipo, grupo: "multisucursal" },
      }),
    ),
  );
  await recordAudit(request, access.userId, "configuraciones", "EDITAR_PRECIOS_SUCURSAL", 0, null, {
    habilitado: body.enabled,
    sucursales: branchIds,
  });
  return NextResponse.json({ message: "Guardado." });
}
