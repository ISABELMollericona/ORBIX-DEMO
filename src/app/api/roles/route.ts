import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { permissionActions } from "@/lib/permission-catalog";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const result = await requireAdmin();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "La base de datos no está configurada." }, { status: 503 });
  }

  const roleId = Number(new URL(request.url).searchParams.get("roleId"));
  if (!Number.isSafeInteger(roleId) || roleId <= 0) {
    return NextResponse.json({ error: "Selecciona un rol válido." }, { status: 400 });
  }

  const [role, permissions, rolePermissions] = await Promise.all([
    prisma.rol.findFirst({
      where: { id: roleId, estado: 1 },
      select: { id: true, esAdmin: true },
    }),
    prisma.permiso.findMany({
      where: { estado: 1, modulo: { estado: 1 } },
      orderBy: [{ modulo: { orden: "asc" } }, { accion: "asc" }],
      select: {
        id: true,
        accion: true,
        modulo: { select: { id: true, slug: true, nombre: true, orden: true } },
      },
    }),
    prisma.rolPermiso.findMany({
      where: { idRol: roleId },
      select: { idPermiso: true },
    }),
  ]);
  if (!role) return NextResponse.json({ error: "El rol no existe o está inactivo." }, { status: 404 });

  const modules = new Map<number, {
    id: number;
    slug: string;
    nombre: string;
    orden: number;
    permissions: { id: number; accion: string }[];
  }>();
  for (const permission of permissions) {
    const modulo = modules.get(permission.modulo.id) ?? {
      ...permission.modulo,
      permissions: [],
    };
    modulo.permissions.push({ id: permission.id, accion: permission.accion });
    modules.set(permission.modulo.id, modulo);
  }

  return NextResponse.json({
    role,
    modules: Array.from(modules.values()),
    actions: permissionActions,
    permissionIds: rolePermissions.map(({ idPermiso }) => idPermiso),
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
    body.nombre.trim().length > 80
  ) {
    return NextResponse.json({ error: "El nombre del rol debe tener entre 2 y 80 caracteres." }, { status: 400 });
  }
  const name = body.nombre.trim();
  const existing = await prisma.rol.findFirst({ where: { nombre: name }, select: { id: true } });
  if (existing) return NextResponse.json({ error: "Ya existe un rol con ese nombre." }, { status: 409 });

  const description =
    "descripcion" in body && typeof body.descripcion === "string"
      ? body.descripcion.trim().slice(0, 250) || null
      : null;
  const role = await prisma.rol.create({
    data: { nombre: name, descripcion: description, esAdmin: false, estado: 1 },
    select: { id: true, nombre: true, descripcion: true, esAdmin: true },
  });
  return NextResponse.json({ role }, { status: 201 });
}

export async function PATCH(request: Request) {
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
    !("roleId" in body) ||
    typeof body.roleId !== "number" ||
    !Number.isSafeInteger(body.roleId) ||
    body.roleId <= 0 ||
    !("permissionIds" in body) ||
    !Array.isArray(body.permissionIds) ||
    body.permissionIds.length > 500 ||
    body.permissionIds.some((id) => typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) ||
    new Set(body.permissionIds).size !== body.permissionIds.length
  ) {
    return NextResponse.json({ error: "El rol o la lista de permisos no es válida." }, { status: 400 });
  }

  const role = await prisma.rol.findFirst({
    where: { id: body.roleId, estado: 1, esAdmin: false },
    select: { id: true },
  });
  if (!role) return NextResponse.json({ error: "El rol no existe o no puede modificarse." }, { status: 404 });

  const permissionIds = body.permissionIds as number[];
  const permissions = permissionIds.length
    ? await prisma.permiso.findMany({
        where: { id: { in: permissionIds }, estado: 1, modulo: { estado: 1 } },
        select: { id: true },
      })
    : [];
  if (permissions.length !== permissionIds.length) {
    return NextResponse.json({ error: "Uno o más permisos no existen o están inactivos." }, { status: 400 });
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.rolPermiso.deleteMany({ where: { idRol: role.id } });
    if (permissionIds.length) {
      await transaction.rolPermiso.createMany({
        data: permissionIds.map((idPermiso) => ({ idRol: role.id, idPermiso })),
      });
    }
  });
  return NextResponse.json({ ok: true, roleId: role.id, permissionCount: permissionIds.length });
}
