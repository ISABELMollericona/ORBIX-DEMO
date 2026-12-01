import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const editableKeys = [
  "razon_social",
  "nombre_comercial",
  "nit",
  "direccion",
  "telefono",
  "municipio",
  "codigo_sucursal",
  "codigo_punto_venta",
  "correo_facturacion",
] as const;

export async function GET() {
  const access = await requirePermission("configuraciones", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const rows = await prisma.configuracion.findMany({
    where: { clave: { in: [...editableKeys] } },
    orderBy: { clave: "asc" },
  });
  const values = Object.fromEntries(editableKeys.map((key) => [key, ""]));
  for (const row of rows) values[row.clave] = row.valor;
  return NextResponse.json({ values });
}

export async function PUT(request: Request) {
  const access = await requirePermission("configuraciones", "EDITAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud invalida." }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Solicitud invalida." }, { status: 400 });
  }
  const operations = editableKeys.flatMap((key) => {
    const value = (body as Record<string, unknown>)[key];
    if (typeof value !== "string") return [];
    const trimmed = value.trim();
    if (trimmed.length > 500) return [];
    return [
      prisma.configuracion.upsert({
        where: { clave: key },
        update: { valor: trimmed },
        create: { clave: key, valor: trimmed, grupo: "empresa", tipo: "text" },
      }),
    ];
  });
  await prisma.$transaction(operations);
  return NextResponse.json({ ok: true });
}
