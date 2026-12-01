import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/require-admin";
import { requirePermission } from "@/lib/require-permission";

export async function GET() {
  const access = await requirePermission("sucursales", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;
  const user = await prisma.usuario.findFirst({
    where: { id: userId, estado: "ACTIVO" },
    select: { id: true, rol: { select: { esAdmin: true } } },
  });
  if (!user) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const memberships = await prisma.sucursalUsuario.findMany({
    where: user.rol.esAdmin ? undefined : { usuarioId: userId },
    orderBy: { sucursal: { nombre: "asc" } },
    select: {
      sucursal: {
        select: {
          id: true,
          nombre: true,
          tipo: true,
          municipio: true,
          direccion: true,
          telefono: true,
          estado: true,
        },
      },
    },
  });
  return NextResponse.json({
    branches: memberships.map(({ sucursal }) => sucursal),
  });
}

export async function POST(request: Request) {
  const result = await requireAdmin();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "La base de datos no está configurada." }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (
    !body ||
    typeof body !== "object" ||
    !("nombre" in body) ||
    typeof body.nombre !== "string" ||
    body.nombre.trim().length < 2 ||
    body.nombre.trim().length > 120
  ) {
    return NextResponse.json({ error: "El nombre debe tener entre 2 y 120 caracteres." }, { status: 400 });
  }
  const branchName = body.nombre.trim();
  const type = "tipo" in body && body.tipo === "ALMACEN" ? "ALMACEN" : "SUCURSAL";
  const optionalText = (key: string, limit: number) => {
    const value = key in body ? body[key as keyof typeof body] : undefined;
    return typeof value === "string" ? value.trim().slice(0, limit) || null : null;
  };

  const branch = await prisma.$transaction(async (transaction) => {
    const created = await transaction.sucursal.create({
      data: {
        nombre: branchName,
        tipo: type,
        municipio: optionalText("municipio", 120),
        direccion: optionalText("direccion", 250),
        telefono: optionalText("telefono", 40),
        estado: 1,
      },
      select: { id: true, nombre: true, tipo: true, municipio: true, direccion: true, telefono: true },
    });
    await transaction.sucursalUsuario.create({
      data: { usuarioId: result.user.id, sucursalId: created.id },
    });
    return created;
  });
  return NextResponse.json({ branch }, { status: 201 });
}
