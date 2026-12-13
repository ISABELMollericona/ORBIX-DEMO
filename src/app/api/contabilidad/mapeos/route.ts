import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const mappings = {
  ventas_ingreso: { label: "Ingresos por ventas", type: "INGRESO" },
  ventas_efectivo: { label: "Caja para ventas en efectivo", type: "ACTIVO" },
  ventas_banco: { label: "Banco para pagos electrónicos", type: "ACTIVO" },
  cuentas_por_cobrar: { label: "Cuentas por cobrar", type: "ACTIVO" },
  inventario: { label: "Inventario", type: "ACTIVO" },
  costo_ventas: { label: "Costo de ventas", type: "GASTO" },
  cuentas_por_pagar: { label: "Cuentas por pagar", type: "PASIVO" },
} as const;

type MappingKey = keyof typeof mappings;

function isMappingKey(value: string): value is MappingKey {
  return Object.prototype.hasOwnProperty.call(mappings, value);
}

export async function GET() {
  const access = await requirePermission("contabilidad_plancuentas", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const [accounts, configured] = await Promise.all([
    prisma.planCuenta.findMany({
      where: { estado: "ACTIVO", esDetalle: true },
      orderBy: { codigo: "asc" },
      select: { id: true, codigo: true, nombre: true, tipo: true },
    }),
    prisma.configuracion.findMany({
      where: { clave: { in: Object.keys(mappings) } },
      select: { clave: true, valor: true },
    }),
  ]);
  const values: Partial<Record<MappingKey, number>> = {};
  for (const row of configured) {
    if (!isMappingKey(row.clave)) continue;
    const accountId = Number(row.valor);
    if (Number.isSafeInteger(accountId) && accountId > 0) values[row.clave] = accountId;
  }
  return NextResponse.json({
    mappings: Object.entries(mappings).map(([key, mapping]) => ({
      key,
      label: mapping.label,
      type: mapping.type,
      accountId: values[key as MappingKey] ?? null,
    })),
    accounts,
  });
}

export async function PUT(request: Request) {
  const access = await requirePermission("contabilidad_plancuentas", "EDITAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("mappings" in body) || !body.mappings || typeof body.mappings !== "object") {
    return NextResponse.json({ error: "Los mapeos contables son inválidos." }, { status: 400 });
  }

  const input = body.mappings as Record<string, unknown>;
  const parsed: Array<{ key: MappingKey; id: number | null }> = [];
  for (const key of Object.keys(mappings)) {
    const value = input[key];
    if (value === null || value === "") {
      parsed.push({ key: key as MappingKey, id: null });
      continue;
    }
    const id = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
    if (!Number.isSafeInteger(id) || id <= 0) {
      return NextResponse.json({ error: `Selecciona una cuenta válida para ${mappings[key as MappingKey].label}.` }, { status: 400 });
    }
    parsed.push({ key: key as MappingKey, id });
  }

  const accountIds = Array.from(new Set(parsed.flatMap(({ id }) => id === null ? [] : [id])));
  const accounts = accountIds.length
    ? await prisma.planCuenta.findMany({
        where: { id: { in: accountIds }, estado: "ACTIVO", esDetalle: true },
        select: { id: true, tipo: true },
      })
    : [];
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  for (const { key, id } of parsed) {
    if (id === null) continue;
    if (accountById.get(id)?.tipo !== mappings[key].type && !(key === "costo_ventas" && accountById.get(id)?.tipo === "COSTO")) {
      return NextResponse.json({
        error: `La cuenta asignada a "${mappings[key].label}" debe ser de tipo ${mappings[key].type.toLowerCase()}.`,
      }, { status: 400 });
    }
  }

  await prisma.$transaction(
    parsed.map(({ key, id }) =>
      prisma.configuracion.upsert({
        where: { clave: key },
        update: { valor: id === null ? "" : String(id), grupo: "contabilidad", tipo: "account_id" },
        create: {
          clave: key,
          valor: id === null ? "" : String(id),
          grupo: "contabilidad",
          tipo: "account_id",
        },
      }),
    ),
  );
  return NextResponse.json({ ok: true });
}
