import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { prisma } from "@/lib/prisma";

type RouteContext = { params: Promise<{ id: string }> };

function isIdList(value: unknown): value is number[] {
  return Array.isArray(value) &&
    value.every((id) => typeof id === "number" && Number.isSafeInteger(id) && id > 0) &&
    new Set(value).size === value.length;
}

function getUserIds(value: unknown): number[] | null {
  if (!value || typeof value !== "object" || !("userIds" in value) || !isIdList(value.userIds)) {
    return null;
  }
  return value.userIds;
}

export async function GET(_request: Request, { params }: RouteContext) {
  const access = await requireAdmin();
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "La base de datos no está configurada." }, { status: 503 });
  }

  const sucursalId = Number((await params).id);
  if (!Number.isSafeInteger(sucursalId) || sucursalId <= 0) {
    return NextResponse.json({ error: "Selecciona una sucursal válida." }, { status: 400 });
  }
  const branch = await prisma.sucursal.findUnique({ where: { id: sucursalId }, select: { id: true } });
  if (!branch) return NextResponse.json({ error: "La sucursal no existe." }, { status: 404 });

  const [users, memberships] = await Promise.all([
    prisma.usuario.findMany({
      where: { estado: "ACTIVO" },
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, username: true },
    }),
    prisma.sucursalUsuario.findMany({
      where: { sucursalId },
      select: { usuarioId: true },
    }),
  ]);
  const assignedIds = new Set(memberships.map(({ usuarioId }) => usuarioId));
  return NextResponse.json({
    users: users.map((user) => ({ ...user, assigned: assignedIds.has(user.id) })),
  });
}

export async function PUT(request: Request, { params }: RouteContext) {
  const access = await requireAdmin();
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "La base de datos no está configurada." }, { status: 503 });
  }

  const sucursalId = Number((await params).id);
  if (!Number.isSafeInteger(sucursalId) || sucursalId <= 0) {
    return NextResponse.json({ error: "Selecciona una sucursal válida." }, { status: 400 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  const userIds = getUserIds(body);
  if (userIds === null) {
    return NextResponse.json({ error: "La lista de usuarios no es válida." }, { status: 400 });
  }

  const branch = await prisma.sucursal.findUnique({
    where: { id: sucursalId },
    select: { id: true, estado: true },
  });
  if (!branch) return NextResponse.json({ error: "La sucursal no existe." }, { status: 404 });
  if (branch.estado !== 1) return NextResponse.json({ error: "No se puede asignar usuarios a una sucursal inactiva." }, { status: 409 });

  const users = userIds.length
    ? await prisma.usuario.findMany({
        where: { id: { in: userIds }, estado: "ACTIVO" },
        select: { id: true },
      })
    : [];
  if (users.length !== userIds.length) {
    return NextResponse.json({ error: "Uno o más usuarios no están activos." }, { status: 400 });
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.sucursalUsuario.deleteMany({ where: { sucursalId } });
    if (userIds.length > 0) {
      await transaction.sucursalUsuario.createMany({
        data: userIds.map((usuarioId) => ({ sucursalId, usuarioId })),
      });
    }
  });
  return NextResponse.json({ ok: true, assignedCount: userIds.length });
}
