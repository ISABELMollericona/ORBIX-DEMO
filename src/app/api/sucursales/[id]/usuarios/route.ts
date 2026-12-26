import { NextResponse } from "next/server";
import { runLocked } from "@/lib/admin-lock";
import { branchAccessModeKey } from "@/lib/branch-access";
import { cashierNames, openCashRegisters } from "@/lib/open-cash";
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
      where: { sucursalId, activo: true },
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

  // Misma clave que al crear o editar sucursales.
  const blocked = await runLocked("orbix:sucursales", async (transaction) => {
    const setting = await transaction.configuracion.findUnique({ where: { clave: branchAccessModeKey }, select: { valor: true } });
    // En modo libre la asignación no limita dónde se vende.
    if (setting?.valor !== "libre") {
      const removed = await transaction.sucursalUsuario.findMany({
        where: { sucursalId, activo: true, usuarioId: { notIn: userIds } },
        select: { usuarioId: true },
      });
      const registers = removed.length
        ? await openCashRegisters(transaction, {
            sucursalId,
            idUsuario: { in: removed.map(({ usuarioId }) => usuarioId) },
            usuario: { rol: { esAdmin: false } },
          })
        : [];
      if (registers.length) return cashierNames(registers);
    }
    // No se borra: quien se quita queda inactivo y quien vuelve se reactiva.
    // Los usuarios inactivos no salen en la lista, así que conservan su asignación.
    await transaction.sucursalUsuario.updateMany({ where: { sucursalId, usuarioId: { notIn: userIds }, usuario: { estado: "ACTIVO" } }, data: { activo: false } });
    await transaction.sucursalUsuario.updateMany({ where: { sucursalId, usuarioId: { in: userIds } }, data: { activo: true } });
    if (userIds.length > 0) {
      await transaction.sucursalUsuario.createMany({
        data: userIds.map((usuarioId) => ({ sucursalId, usuarioId })),
        skipDuplicates: true,
      });
    }
    return null;
  });
  if (blocked) {
    return NextResponse.json(
      { error: `No se guardó: ${blocked} tiene la caja abierta en esta sucursal. Debe cerrarla antes de quitarle la sucursal.` },
      { status: 409 },
    );
  }
  return NextResponse.json({ ok: true, assignedCount: userIds.length });
}
