import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { closeSessionsQuery } from "@/lib/open-sessions";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/require-admin";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export async function GET() {
  const access = await requireAdmin();
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const [users, roles, permissions, modules, duplicateGroups, activeUsersWithoutBranches, auditRecords, sessions, loginAttempts] = await Promise.all([
    prisma.usuario.findMany({
      orderBy: { nombre: "asc" },
      select: {
        id: true,
        nombre: true,
        username: true,
        email: true,
        estado: true,
        rol: { select: { id: true, nombre: true, esAdmin: true, estado: true } },
        sucursales: { where: { activo: true }, select: { sucursalId: true } },
        createdAt: true,
        updatedAt: true,
      },
    }),
    prisma.rol.findMany({
      orderBy: { nombre: "asc" },
      select: {
        id: true,
        nombre: true,
        descripcion: true,
        esAdmin: true,
        estado: true,
        permisos: { where: { activo: true }, select: { idPermiso: true } },
        usuarios: { select: { id: true } },
      },
    }),
    prisma.permiso.findMany({
      where: { estado: 1 },
      select: { id: true, accion: true, idModulo: true },
    }),
    prisma.modulo.findMany({
      where: { estado: 1 },
      orderBy: { orden: "asc" },
      select: { id: true, nombre: true, slug: true, permisos: { select: { id: true } } },
    }),
    prisma.permiso.groupBy({
      by: ["idModulo", "accion"],
      where: { estado: 1 },
      _count: { _all: true },
    }),
    prisma.usuario.findMany({
      where: { estado: "ACTIVO", sucursales: { none: { activo: true } } },
      select: { id: true, nombre: true, username: true },
    }),
    prisma.auditoriaSystem.findMany({
      where: { tabla: { in: ["usuarios", "roles", "usuario", "seguridad", "sesiones_usuario"] } },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, tabla: true, accion: true, registroId: true, datosAntes: true, datosDespues: true, idUsuario: true, createdAt: true },
    }),
    prisma.sesionUsuario.findMany({
      where: { activa: true, expiresAt: { gt: new Date() }, usuario: { estado: "ACTIVO" } },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, usuarioId: true, ip: true, agente: true, activa: true, expiresAt: true, revokedAt: true, createdAt: true, usuario: { select: { nombre: true, username: true } } },
    }),
    prisma.intentoLogin.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, usuarioId: true, identifier: true, ip: true, exitoso: true, motivo: true, createdAt: true },
    }),
  ]);

  const usersByRole = users.filter((user) => user.estado === "ACTIVO");
  const usersWithoutActiveRole = usersByRole.filter((user) => user.rol.estado !== 1);
  const rolesWithoutPermissions = roles.filter((role) => role.estado === 1 && !role.esAdmin && role.permisos.length === 0);
  const modulesWithoutPermissions = modules.filter((module) => module.permisos.length === 0);
  const duplicatePermissions = duplicateGroups.filter((group) => group._count._all > 1);
  const activeUsers = users.filter((user) => user.estado === "ACTIVO");
  const inactiveUsers = users.filter((user) => user.estado !== "ACTIVO");
  const adminUsers = users.filter((user) => user.rol.esAdmin && user.estado === "ACTIVO");

  const issueCount =
    usersWithoutActiveRole.length +
    activeUsersWithoutBranches.length +
    rolesWithoutPermissions.length +
    modulesWithoutPermissions.length +
    duplicatePermissions.length;
  const level = issueCount === 0 ? "ALTO" : issueCount <= 3 ? "MEDIO" : "BAJO";

  return NextResponse.json({
    serverTime: new Date().toISOString(),
    level,
    issueCount,
    summary: {
      activeUsers: activeUsers.length,
      inactiveUsers: inactiveUsers.length,
      adminUsers: adminUsers.length,
      roles: roles.filter((role) => role.estado === 1).length,
      permissions: permissions.length,
      modules: modules.length,
    },
    checks: {
      usersWithoutActiveRole: {
        status: usersWithoutActiveRole.length === 0 ? "OK" : "RIESGO",
        items: usersWithoutActiveRole.map((user) => ({ id: user.id, nombre: user.nombre, username: user.username })),
      },
      usersWithoutBranches: {
        status: activeUsersWithoutBranches.length === 0 ? "OK" : "RIESGO",
        items: activeUsersWithoutBranches,
      },
      rolesWithoutPermissions: {
        status: rolesWithoutPermissions.length === 0 ? "OK" : "RIESGO",
        items: rolesWithoutPermissions.map((role) => ({ id: role.id, nombre: role.nombre })),
      },
      modulesWithoutPermissions: {
        status: modulesWithoutPermissions.length === 0 ? "OK" : "RIESGO",
        items: modulesWithoutPermissions.map((module) => ({ id: module.id, nombre: module.nombre, slug: module.slug })),
      },
      duplicatePermissions: {
        status: duplicatePermissions.length === 0 ? "OK" : "RIESGO",
        items: duplicatePermissions.map((group) => ({ moduleId: group.idModulo, action: group.accion, count: group._count._all })),
      },
    },
    users: users.map((user) => ({
      id: user.id,
      nombre: user.nombre,
      username: user.username,
      email: user.email,
      estado: user.estado,
      role: user.rol,
      branchesCount: user.sucursales.length,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    })),
    auditRecords,
    sessions,
    loginAttempts,
  });
}

export async function POST(request: Request) {
  const access = await requireAdmin();
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!isRecord(body) || typeof body.action !== "string" || typeof body.userId !== "number" ||
      !Number.isSafeInteger(body.userId) || body.userId <= 0) {
    return NextResponse.json({ error: "Completa la acción y el usuario objetivo." }, { status: 400 });
  }
  if (!["ACTIVAR", "INACTIVAR", "RESTABLECER_PASSWORD", "REVOCAR_SESION"].includes(body.action)) {
    return NextResponse.json({ error: "La acción de seguridad no es válida." }, { status: 400 });
  }
  if (body.action === "RESTABLECER_PASSWORD") {
    if (typeof body.password !== "string" || body.password.length < 12 ||
        Buffer.byteLength(body.password, "utf8") > 72) {
      return NextResponse.json({ error: "La contraseña temporal debe tener entre 12 y 72 bytes UTF-8." }, { status: 400 });
    }
  }
  if (body.action === "REVOCAR_SESION") {
    if (typeof body.sessionId !== "string" || body.sessionId.length < 1 || body.sessionId.length > 100) {
      return NextResponse.json({ error: "Sesión inválida." }, { status: 400 });
    }
  }

  const actorId = access.user.id;
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim().slice(0, 100) ?? null;
  if (body.userId === actorId && body.action === "INACTIVAR") {
    return NextResponse.json({ error: "No puedes desactivar tu propia cuenta." }, { status: 400 });
  }

  try {
    if (body.action === "REVOCAR_SESION") {
      const session = await prisma.sesionUsuario.findFirst({
        where: { id: body.sessionId as string, usuarioId: body.userId as number, activa: true },
        select: { id: true },
      });
      if (!session) throw new SecurityActionError("La sesión no existe o ya fue revocada.", 409);
      await prisma.$transaction([
        prisma.sesionUsuario.update({
          where: { id: session.id },
          data: { activa: false, revokedAt: new Date() },
        }),
        prisma.auditoriaSystem.create({
          data: {
            tabla: "sesiones_usuario",
            ip,
            accion: "REVOCAR_SESION",
            registroId: body.userId as number,
            idUsuario: access.user.id,
            datosDespues: { sessionId: session.id },
          },
        }),
      ]);
      return NextResponse.json({ ok: true, result: { action: body.action, sessionId: session.id } });
    }
    const closeSessions = await closeSessionsQuery(body.userId as number);
    const result = await prisma.$transaction(async (transaction) => {
      const target = await transaction.usuario.findUnique({
        where: { id: body.userId as number },
        select: { id: true, nombre: true, username: true, estado: true, rol: { select: { esAdmin: true } } },
      });
      if (!target) throw new SecurityActionError("El usuario no existe.", 404);
      if (target.rol.esAdmin && body.action === "INACTIVAR") {
        throw new SecurityActionError("No se puede desactivar una cuenta administrativa.", 409);
      }

      if (body.action === "ACTIVAR" || body.action === "INACTIVAR") {
        const estado = body.action === "ACTIVAR" ? "ACTIVO" : "INACTIVO";
        if (target.estado === estado) {
          throw new SecurityActionError(`La cuenta ya está ${estado === "ACTIVO" ? "activa" : "inactiva"}.`, 409);
        }
        await transaction.usuario.update({
          where: { id: target.id },
          data: { estado },
        });
        await transaction.auditoriaSystem.create({
          data: {
            tabla: "usuarios",
            ip,
            accion: body.action,
            registroId: target.id,
            idUsuario: actorId,
            datosAntes: { estado: target.estado },
            datosDespues: { estado },
          },
        });
        return { action: body.action, userId: target.id, estado };
      }

      const password = await bcrypt.hash(body.password as string, 12);
      await transaction.usuario.update({
        where: { id: target.id },
        data: { password },
      });
      await transaction.auditoriaSystem.create({
        data: {
          tabla: "usuarios",
          accion: "RESTABLECER_PASSWORD",
          ip,
          registroId: target.id,
          idUsuario: actorId,
          datosAntes: { passwordChanged: false },
          datosDespues: { passwordChanged: true },
        },
      });
      return { action: body.action, userId: target.id };
    });
    // Cambio de estado o de contraseña: quien ya estaba dentro tiene que volver a entrar.
    await closeSessions();
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    if (error instanceof SecurityActionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}

class SecurityActionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
