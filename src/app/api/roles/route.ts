import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import {
  isPermissionActionAllowed,
  permissionActions,
  permissionCatalog,
  permissionCatalogBySlug,
} from "@/lib/permission-catalog";
import { prisma } from "@/lib/prisma";
import { isDatabaseUnavailableError } from "@/lib/database-errors";

export async function GET(request: Request) {
  try {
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
      area: string;
      description: string;
      permissions: { id: number; accion: string; label: string }[];
    }>();
    const validPermissionIds = new Set<number>();
    for (const permission of permissions) {
      const catalogModule = permissionCatalogBySlug.get(permission.modulo.slug);
      if (!catalogModule?.actions.includes(permission.accion as typeof catalogModule.actions[number])) continue;

      const modulo = modules.get(permission.modulo.id) ?? {
        ...permission.modulo,
        nombre: catalogModule.name,
        area: catalogModule.area,
        description: catalogModule.description,
        permissions: [],
      };
        modulo.permissions.push({
          id: permission.id,
          accion: permission.accion,
          label: catalogModule.actionLabels?.[permission.accion as keyof typeof catalogModule.actionLabels] ??
            permissionActions.find(({ slug }) => slug === permission.accion)?.name ??
            permission.accion,
        });
      modules.set(permission.modulo.id, modulo);
      validPermissionIds.add(permission.id);
    }

    const actionOrder = new Map<string, number>(
      permissionActions.map(({ slug }, index) => [slug, index] as const),
    );
    for (const moduleData of modules.values()) {
      moduleData.permissions.sort(
        (left, right) => (actionOrder.get(left.accion) ?? 99) - (actionOrder.get(right.accion) ?? 99),
      );
    }

    return NextResponse.json({
      role,
      modules: permissionCatalog
        .map((catalogModule) => Array.from(modules.values()).find(({ slug }) => slug === catalogModule.slug))
        .filter((module) => module !== undefined),
      actions: permissionActions,
      permissionIds: rolePermissions
        .map(({ idPermiso }) => idPermiso)
        .filter((idPermiso) => validPermissionIds.has(idPermiso)),
    });
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.error("No se pudieron cargar los permisos del rol.", error);
    return NextResponse.json(
      { error: "No se pudo conectar con la base de datos. Verifica la conexión y vuelve a intentarlo." },
      { status: 503 },
    );
  }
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
    body.nombre.trim().length > 80 ||
    ("estado" in body && body.estado !== 0 && body.estado !== 1)
  ) {
    return NextResponse.json(
      { error: "Revisa nombre, descripción y estado del rol." },
      { status: 400 },
    );
  }
  const name = body.nombre.trim();
  const existing = await prisma.rol.findFirst({ where: { nombre: name }, select: { id: true } });
  if (existing) return NextResponse.json({ error: "Ya existe un rol con ese nombre." }, { status: 409 });

  const description =
    "descripcion" in body && typeof body.descripcion === "string"
      ? body.descripcion.trim().slice(0, 250) || null
      : null;
  const roleState = "estado" in body && (body.estado === 0 || body.estado === 1)
    ? body.estado
    : 1;
  const role = await prisma.rol.create({
    data: {
      nombre: name,
      descripcion: description,
      esAdmin: false,
      estado: roleState,
    },
    select: { id: true, nombre: true, descripcion: true, esAdmin: true, estado: true },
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
    body &&
    typeof body === "object" &&
    "action" in body &&
    body.action === "UPDATE"
  ) {
    const input = body as Record<string, unknown>;
    const roleId = input.roleId;
    const roleName = input.nombre;
    const roleState = input.estado;
    const roleDescription = input.descripcion;
    if (
      typeof roleId !== "number" ||
      !Number.isSafeInteger(roleId) ||
      roleId <= 0 ||
      typeof roleName !== "string" ||
      roleName.trim().length < 2 ||
      roleName.trim().length > 80 ||
      (roleState !== 0 && roleState !== 1) ||
      (roleDescription !== undefined && roleDescription !== null && typeof roleDescription !== "string") ||
      (typeof roleDescription === "string" && roleDescription.length > 250)
    ) {
      return NextResponse.json({ error: "Revisa nombre, descripción y estado del rol." }, { status: 400 });
    }

    const role = await prisma.rol.findFirst({
      where: { id: roleId, esAdmin: false },
      select: { id: true },
    });
    if (!role) return NextResponse.json({ error: "El rol no existe o no puede modificarse." }, { status: 404 });

    const name = roleName.trim();
    const duplicate = await prisma.rol.findFirst({
      where: { id: { not: role.id }, nombre: name },
      select: { id: true },
    });
    if (duplicate) return NextResponse.json({ error: "Ya existe un rol con ese nombre." }, { status: 409 });

    const updated = await prisma.rol.update({
      where: { id: role.id },
      data: {
        nombre: name,
        descripcion: typeof roleDescription === "string" ? roleDescription.trim().slice(0, 250) || null : null,
        estado: roleState,
      },
      select: { id: true, nombre: true, descripcion: true, esAdmin: true, estado: true },
    });
    return NextResponse.json({ role: updated });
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
    where: { id: body.roleId, estado: 1 },
    select: { id: true },
  });
  if (!role) return NextResponse.json({ error: "El rol no existe o no puede modificarse." }, { status: 404 });

  const permissionIds = body.permissionIds as number[];
  const permissions = permissionIds.length
    ? await prisma.permiso.findMany({
        where: { id: { in: permissionIds }, estado: 1, modulo: { estado: 1 } },
        select: { id: true, accion: true, modulo: { select: { slug: true } } },
      })
    : [];
  if (
    permissions.length !== permissionIds.length ||
    permissions.some(({ accion, modulo }) => !isPermissionActionAllowed(modulo.slug, accion))
  ) {
    return NextResponse.json(
      { error: "Uno o más permisos no existen, están inactivos o no corresponden a su módulo." },
      { status: 400 },
    );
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
