import { NextResponse } from "next/server";
import { permissionCatalogBySlug } from "@/lib/permission-catalog";
import { prisma } from "@/lib/prisma";

// Misma política de privilegios que CHAVIX (UsuariosRolesController).

export type Operator = {
  id: number;
  roleId: number;
  esAdmin: boolean;
  permissionIds: Set<number>;
};

/** IDs de los permisos activos que pertenecen al catálogo. */
export async function activePermissions() {
  const permissions = await prisma.permiso.findMany({
    where: { estado: 1, modulo: { estado: 1 } },
    select: { id: true, accion: true, modulo: { select: { slug: true } } },
  });
  return permissions.filter(
    ({ accion, modulo }) => Boolean(permissionCatalogBySlug.get(modulo.slug)?.actions[accion]),
  );
}

export async function getOperator(userId: number): Promise<Operator | null> {
  const user = await prisma.usuario.findUnique({
    where: { id: userId },
    select: {
      id: true,
      idRol: true,
      rol: { select: { esAdmin: true, estado: true, permisos: { where: { activo: true }, select: { idPermiso: true } } } },
    },
  });
  if (!user) return null;
  const all = (await activePermissions()).map(({ id }) => id);
  const own = new Set(user.rol.estado === 1 ? user.rol.permisos.map(({ idPermiso }) => idPermiso) : []);
  return {
    id: user.id,
    roleId: user.idRol,
    esAdmin: user.rol.esAdmin,
    permissionIds: new Set(user.rol.esAdmin ? all : all.filter((id) => own.has(id))),
  };
}

type RoleForPolicy = { id: number; esAdmin: boolean; permisos: { idPermiso: number }[] };

/** Nunca un rol administrador ni uno con permisos que el operador no posee. */
export function canAssignRole(operator: Operator, role: RoleForPolicy, active: Set<number>) {
  if (operator.esAdmin) return true;
  if (role.esAdmin) return false;
  return role.permisos.every(({ idPermiso }) => !active.has(idPermiso) || operator.permissionIds.has(idPermiso));
}

/** No el propio rol, ni uno con más privilegios. */
export function canEditRole(operator: Operator, role: RoleForPolicy, active: Set<number>) {
  if (operator.esAdmin) return true;
  if (role.id === operator.roleId) return false;
  return canAssignRole(operator, role, active);
}

export async function isLastActiveAdmin(userId: number) {
  const target = await prisma.usuario.findUnique({
    where: { id: userId },
    select: { estado: true, rol: { select: { esAdmin: true } } },
  });
  if (!target?.rol.esAdmin || target.estado !== "ACTIVO") return false;
  const admins = await prisma.usuario.count({ where: { estado: "ACTIVO", rol: { esAdmin: true } } });
  return admins <= 1;
}

export function denied(message: string) {
  return NextResponse.json({ error: message, codigo: "PRIVILEGIOS_INSUFICIENTES" }, { status: 403 });
}

export async function recordAudit(
  request: Request,
  userId: number,
  tabla: string,
  accion: string,
  registroId: number,
  datosAntes: object | null,
  datosDespues: object | null,
) {
  try {
    await prisma.auditoriaSystem.create({
      data: {
        tabla,
        accion,
        registroId,
        idUsuario: userId,
        ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim().slice(0, 100) ?? null,
        ...(datosAntes ? { datosAntes } : {}),
        ...(datosDespues ? { datosDespues } : {}),
      },
    });
  } catch (error) {
    console.error("No se pudo registrar la auditoría.", error);
  }
}
