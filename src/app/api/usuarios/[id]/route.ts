import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { closeSessionsQuery } from "@/lib/open-sessions";
import { prisma } from "@/lib/prisma";
import { activePermissions, canAssignRole, denied, getOperator, isLastActiveAdmin, recordAudit } from "@/lib/privileges";
import { requirePermission } from "@/lib/require-permission";
import { parseUserInput } from "../user-input";

type RouteContext = { params: Promise<{ id: string }> };

const policyRole = { select: { id: true, esAdmin: true, permisos: { where: { activo: true }, select: { idPermiso: true } } } } as const;

export async function PATCH(request: Request, { params }: RouteContext) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Selecciona un usuario válido." }, { status: 400 });
  }

  let input: Record<string, unknown>;
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("invalid");
    input = body as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  // Activar o desactivar es un permiso aparte del de editar.
  const access = await requirePermission("usuariosyroles", input.action === "SET_STATE" ? "ESTADO" : "EDITAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const [operator, active, target] = await Promise.all([
    getOperator(access.userId),
    activePermissions(),
    prisma.usuario.findUnique({
      where: { id },
      select: { id: true, idRol: true, estado: true, rol: policyRole },
    }),
  ]);
  if (!operator) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  if (!target) return NextResponse.json({ error: "El usuario no existe." }, { status: 404 });
  const activeIds = new Set(active.map(({ id: permissionId }) => permissionId));
  const canManage = canAssignRole(operator, target.rol, activeIds);

  if (input.action === "SET_STATE") {
    if (input.estado !== "ACTIVO" && input.estado !== "INACTIVO") {
      return NextResponse.json({ error: "El estado del usuario no es válido." }, { status: 400 });
    }
    if (id === operator.id) {
      return NextResponse.json({ error: "No puedes desactivar tu propio usuario." }, { status: 422 });
    }
    if (!canManage) return denied("No tienes privilegios para modificar a este usuario.");
    if (input.estado === "INACTIVO" && (await isLastActiveAdmin(id))) {
      return NextResponse.json({ error: "No se puede desactivar al ultimo administrador activo." }, { status: 422 });
    }
    const user = await prisma.usuario.update({
      where: { id },
      data: { estado: input.estado },
      select: { id: true, estado: true },
    });
    // Al desactivar, y también al reactivar, para que no revivan sesiones antiguas.
    if (user.estado !== target.estado) await (await closeSessionsQuery(id))();
    await recordAudit(request, operator.id, "usuarios", "CAMBIAR_ESTADO_USUARIO", id, { estado: target.estado }, { estado: user.estado });
    return NextResponse.json({ user, message: user.estado === "ACTIVO" ? "Usuario activado" : "Usuario desactivado" });
  }

  const parsed = await parseUserInput(input, false);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { data } = parsed;

  if (id === operator.id && data.estado === "INACTIVO") {
    return NextResponse.json({ error: "No puedes desactivar tu propio usuario." }, { status: 422 });
  }
  if (!canManage) return denied("No tienes privilegios para modificar a este usuario.");
  if ((data.estado === "ACTIVO") !== (target.estado === "ACTIVO") && "error" in (await requirePermission("usuariosyroles", "ESTADO"))) {
    return denied("No tienes permiso para activar o desactivar usuarios.");
  }
  const changesRole = data.roleId !== target.idRol;
  if (changesRole && id === operator.id) return denied("No puedes cambiar tu propio rol.");
  if ((changesRole || data.estado === "INACTIVO") && (await isLastActiveAdmin(id))) {
    return NextResponse.json({ error: "No se puede quitar o desactivar al ultimo administrador activo." }, { status: 422 });
  }
  if (changesRole) {
    const role = await prisma.rol.findFirst({ where: { id: data.roleId, estado: 1 }, ...policyRole });
    if (!role) return NextResponse.json({ error: "El rol no está disponible." }, { status: 400 });
    if (!canAssignRole(operator, role, activeIds)) {
      return denied("No puedes asignar un rol con privilegios superiores a los tuyos.");
    }
  }
  const duplicate = await prisma.usuario.findFirst({
    where: { id: { not: id }, OR: [{ username: data.username }, { email: data.email }] },
    select: { id: true },
  });
  if (duplicate) return NextResponse.json({ error: "El usuario o correo ya está registrado." }, { status: 409 });

  const password = data.password ? await bcrypt.hash(data.password, 12) : undefined;
  try {
    const user = await prisma.usuario.update({
      where: { id },
      data: {
        nombre: data.nombre,
        apellidos: data.apellidos,
        ci: data.ci || null,
        username: data.username,
        email: data.email,
        telefono: data.telefono,
        idRol: data.roleId,
        estado: data.estado,
        ...(password ? { password } : {}),
      },
      select: { id: true, username: true, idRol: true, estado: true },
    });
    if (password || user.estado !== target.estado) await (await closeSessionsQuery(id))();
    await recordAudit(request, operator.id, "usuarios", "EDITAR_USUARIO", id, { id_rol: target.idRol }, {
      username: user.username,
      id_rol: user.idRol,
      estado: user.estado,
      contrasena_modificada: Boolean(password),
    });
    return NextResponse.json({ user, message: "Usuario actualizado correctamente" });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "El usuario o correo ya está registrado." }, { status: 409 });
    }
    throw error;
  }
}
