import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { isDatabaseUnavailableError } from "@/lib/database-errors";
import { activePermissions, canAssignRole, canEditRole, denied, getOperator, recordAudit } from "@/lib/privileges";
import { permissionTotal } from "@/lib/permission-catalog";
import { requirePermission } from "@/lib/require-permission";
import { parseUserInput } from "./user-input";

export async function GET() {
  try {
    const access = await requirePermission("usuariosyroles", "VER");
    if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

    const [operator, active, users, roles] = await Promise.all([
      getOperator(access.userId),
      activePermissions(),
      prisma.usuario.findMany({
        orderBy: { id: "desc" },
        take: 500,
        select: {
          id: true,
          nombre: true,
          apellidos: true,
          ci: true,
          username: true,
          email: true,
          telefono: true,
          estado: true,
          createdAt: true,
          rol: { select: { id: true, nombre: true } },
        },
      }),
      prisma.rol.findMany({
        orderBy: { id: "asc" },
        select: {
          id: true,
          nombre: true,
          descripcion: true,
          esAdmin: true,
          estado: true,
          permisos: { where: { activo: true }, select: { idPermiso: true } },
          _count: { select: { usuarios: true } },
        },
      }),
    ]);
    if (!operator) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
    const activeIds = new Set(active.map(({ id }) => id));

    return NextResponse.json({
      users,
      roles: roles.map(({ _count, permisos, ...role }) => ({
        ...role,
        usersCount: _count.usuarios,
        permissionCount: role.esAdmin
          ? permissionTotal
          : permisos.filter(({ idPermiso }) => activeIds.has(idPermiso)).length,
        editable: canEditRole(operator, { ...role, permisos }, activeIds),
        assignable: canAssignRole(operator, { ...role, permisos }, activeIds),
      })),
    });
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.error("No se pudo cargar la administración de usuarios.", error);
    return NextResponse.json(
      { error: "No se pudo conectar con la base de datos. Verifica la conexión y vuelve a intentarlo." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const access = await requirePermission("usuariosyroles", "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const parsed = await parseUserInput(request, true);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { data } = parsed;

  const [operator, active, role, duplicate, branchAccess] = await Promise.all([
    getOperator(access.userId),
    activePermissions(),
    prisma.rol.findFirst({
      where: { id: data.roleId, estado: 1 },
      select: { id: true, esAdmin: true, permisos: { where: { activo: true }, select: { idPermiso: true } } },
    }),
    prisma.usuario.findFirst({
      where: { OR: [{ username: data.username }, { email: data.email }] },
      select: { id: true },
    }),
    getBranchAccess(access.userId),
  ]);
  if (!operator || !branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  if (!role) return NextResponse.json({ error: "El rol no está disponible." }, { status: 400 });
  if (duplicate) return NextResponse.json({ error: "El usuario o correo ya está registrado." }, { status: 409 });
  if (!canAssignRole(operator, role, new Set(active.map(({ id }) => id)))) {
    return denied("No puedes asignar un rol con privilegios superiores a los tuyos.");
  }

  const password = await bcrypt.hash(data.password || data.ci, 12);
  // Como en CHAVIX, un usuario nuevo opera en la sucursal actual; las demás se asignan en Sucursales.
  const branchId = branchAccess.mode === "asignacion" ? branchAccess.selectedBranchId : null;

  try {
    const user = await prisma.usuario.create({
      data: {
        nombre: data.nombre,
        apellidos: data.apellidos,
        ci: data.ci || null,
        username: data.username,
        email: data.email,
        telefono: data.telefono,
        password,
        idRol: role.id,
        estado: data.estado,
        ...(branchId ? { sucursales: { create: [{ sucursal: { connect: { id: branchId } } }] } } : {}),
      },
      select: { id: true, username: true, idRol: true, estado: true },
    });
    await recordAudit(request, access.userId, "usuarios", "CREAR_USUARIO", user.id, null, {
      username: user.username,
      id_rol: user.idRol,
      estado: user.estado,
      contrasena_modificada: Boolean(data.password),
    });
    return NextResponse.json({ user, message: "Usuario creado correctamente" }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "El usuario o correo ya está registrado." }, { status: 409 });
    }
    throw error;
  }
}
