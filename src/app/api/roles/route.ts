import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { runLocked } from "@/lib/admin-lock";
import { permissionCatalogBySlug, permissionCategories } from "@/lib/permission-catalog";
import { prisma } from "@/lib/prisma";
import { isDatabaseUnavailableError } from "@/lib/database-errors";
import { activePermissions, canEditRole, denied, getOperator, recordAudit } from "@/lib/privileges";
import { requirePermission } from "@/lib/require-permission";

const roleSelect = {
  id: true,
  nombre: true,
  descripcion: true,
  esAdmin: true,
  estado: true,
  permisos: { where: { activo: true }, select: { idPermiso: true } },
  _count: { select: { usuarios: true } },
} as const;

export async function GET(request: Request) {
  try {
    const access = await requirePermission("usuariosyroles", "VER");
    if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

    const roleId = Number(new URL(request.url).searchParams.get("roleId"));
    if (!Number.isSafeInteger(roleId) || roleId <= 0) {
      return NextResponse.json({ error: "Selecciona un rol válido." }, { status: 400 });
    }
    const [operator, active, role] = await Promise.all([
      getOperator(access.userId),
      activePermissions(),
      prisma.rol.findUnique({ where: { id: roleId }, select: roleSelect }),
    ]);
    if (!operator) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
    if (!role) return NextResponse.json({ error: "El rol no existe." }, { status: 404 });

    const ids = new Map(active.map((permission) => [`${permission.modulo.slug}:${permission.accion}`, permission.id]));
    const assigned = new Set(role.permisos.map(({ idPermiso }) => idPermiso));
    const categorias = permissionCategories.map((category) => ({
      clave: category.key,
      nombre: category.name,
      icono: category.icon,
      descripcion: category.description,
      modulos: category.modules.flatMap((slug) => {
        const catalogModule = permissionCatalogBySlug.get(slug);
        if (!catalogModule) return [];
        const acciones = Object.entries(catalogModule.actions).flatMap(([accion, definition]) => {
          const id = ids.get(`${slug}:${accion}`);
          if (!id) return [];
          return [{
            accion,
            id_permiso: id,
            etiqueta: definition.label,
            descripcion: definition.description ?? "",
            tipo: definition.nav ? "navegacion" : "accion",
            sensible: Boolean(definition.sensitive),
            activo: assigned.has(id),
            asignable: operator.esAdmin || operator.permissionIds.has(id),
          }];
        });
        if (acciones.length === 0) return [];
        return [{
          slug,
          nombre: catalogModule.name,
          descripcion: catalogModule.description,
          id_navegacion: acciones.find(({ tipo }) => tipo === "navegacion")?.id_permiso ?? null,
          acciones,
        }];
      }),
    })).filter(({ modulos }) => modulos.length > 0);

    return NextResponse.json({
      rol: {
        id: role.id,
        nombre: role.nombre,
        estado: role.estado,
        es_admin: role.esAdmin,
        usuarios_count: role._count.usuarios,
        editable: canEditRole(operator, role, new Set(active.map(({ id }) => id))),
      },
      categorias,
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

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function parseRole(input: Record<string, unknown>) {
  const nombre = typeof input.nombre === "string" ? input.nombre.trim() : "";
  if (!nombre) return { error: "El nombre del rol es obligatorio" } as const;
  if (nombre.length > 50) return { error: "El nombre del rol no puede superar 50 caracteres." } as const;
  const descripcion = typeof input.descripcion === "string" ? input.descripcion.trim().slice(0, 250) || null : null;
  return { data: { nombre, descripcion, estado: input.estado === 0 ? 0 : 1 } } as const;
}

const rolesLock = "orbix:roles";

async function nameTaken(transaction: Prisma.TransactionClient, nombre: string, exceptId?: number) {
  return transaction.rol.findFirst({
    where: { nombre: { equals: nombre, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
}

export async function POST(request: Request) {
  const access = await requirePermission("usuariosyroles", "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const body = await readBody(request);
  if (!body) return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  const parsed = parseRole(body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const role = await runLocked(rolesLock, async (transaction) => {
    if (await nameTaken(transaction, parsed.data.nombre)) return null;
    return transaction.rol.create({
      data: { ...parsed.data, esAdmin: false },
      select: { id: true, nombre: true, estado: true },
    });
  });
  if (!role) return NextResponse.json({ error: `Ya existe un rol con el nombre "${parsed.data.nombre}".` }, { status: 409 });
  await recordAudit(request, access.userId, "roles", "CREAR_ROL", role.id, null, { nombre: role.nombre, estado: role.estado });
  return NextResponse.json({ role, message: "Rol creado correctamente" }, { status: 201 });
}

export async function PATCH(request: Request) {
  const body = await readBody(request);
  if (!body) return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  const toggling = body.action === "SET_STATE";
  const access = await requirePermission("usuariosyroles", toggling ? "ESTADO" : "EDITAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const roleId = body.roleId;
  if (typeof roleId !== "number" || !Number.isSafeInteger(roleId) || roleId <= 0) {
    return NextResponse.json({ error: "Selecciona un rol válido." }, { status: 400 });
  }
  const [operator, active, role] = await Promise.all([
    getOperator(access.userId),
    activePermissions(),
    prisma.rol.findUnique({ where: { id: roleId }, select: roleSelect }),
  ]);
  if (!operator) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  if (!role) return NextResponse.json({ error: "El rol no existe." }, { status: 404 });
  const activeIds = new Set(active.map(({ id }) => id));

  if (toggling || body.action === "UPDATE") {
    if (!canEditRole(operator, role, activeIds)) return denied("No tienes privilegios para modificar este rol.");
    let data: { nombre?: string; descripcion?: string | null; estado: number };
    if (toggling) {
      data = { estado: role.estado === 1 ? 0 : 1 };
    } else {
      const parsed = parseRole(body);
      if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
      data = parsed.data;
      if (data.estado !== role.estado && "error" in (await requirePermission("usuariosyroles", "ESTADO"))) {
        return denied("No tienes permiso para activar o desactivar roles.");
      }
    }
    // Nunca dejar el sistema sin un administrador que pueda entrar.
    if (data.estado === 0 && role.esAdmin) {
      const otherAdmins = await prisma.usuario.count({
        where: { estado: "ACTIVO", idRol: { not: role.id }, rol: { esAdmin: true, estado: 1 } },
      });
      if (otherAdmins === 0) {
        return NextResponse.json({ error: "No se puede desactivar al ultimo administrador activo." }, { status: 422 });
      }
    }
    const updated = await runLocked(rolesLock, async (transaction) => {
      if (data.nombre && (await nameTaken(transaction, data.nombre, role.id))) return null;
      return transaction.rol.update({
        where: { id: role.id },
        data,
        select: { id: true, nombre: true, estado: true },
      });
    });
    if (!updated) return NextResponse.json({ error: `Ya existe un rol con el nombre "${data.nombre}".` }, { status: 409 });
    await recordAudit(
      request,
      operator.id,
      "roles",
      toggling ? "CAMBIAR_ESTADO_ROL" : "EDITAR_ROL",
      role.id,
      { nombre: role.nombre, estado: role.estado },
      { nombre: updated.nombre, estado: updated.estado },
    );
    const message = toggling ? (updated.estado === 1 ? "Rol activado" : "Rol desactivado") : "Rol actualizado";
    return NextResponse.json({ role: updated, message });
  }

  // Guardar la matriz de permisos.
  const requested = body.permissionIds;
  if (
    !Array.isArray(requested) ||
    requested.length > 500 ||
    requested.some((id) => typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0)
  ) {
    return NextResponse.json({ error: "La lista de permisos no es válida." }, { status: 400 });
  }
  if (!canEditRole(operator, role, activeIds)) {
    return denied("No tienes privilegios para modificar los permisos de este rol.");
  }
  const selected = Array.from(new Set(requested as number[]));
  // Solo se otorgan y retiran permisos que el propio operador posee.
  if (selected.some((id) => !operator.permissionIds.has(id))) return denied("No puedes otorgar permisos que no posees.");

  let current = new Set(role.permisos.map(({ idPermiso }) => idPermiso));
  const added = selected.filter((id) => !current.has(id));
  const sensitive = active.filter(
    ({ id, accion, modulo }) => added.includes(id) && permissionCatalogBySlug.get(modulo.slug)?.actions[accion]?.sensitive,
  );
  if (sensitive.length > 0 && body.confirmarPrivilegios !== true) {
    return NextResponse.json(
      { error: "Se van a otorgar privilegios sensibles; confirme la operacion.", requiereConfirmacion: true },
      { status: 422 },
    );
  }

  const editable = Array.from(operator.permissionIds);
  await runLocked(rolesLock, async (transaction) => {
    // Otra pantalla pudo guardar mientras tanto: se compara con lo que hay ahora.
    const now = await transaction.rolPermiso.findMany({ where: { idRol: role.id, activo: true }, select: { idPermiso: true } });
    current = new Set(now.map(({ idPermiso }) => idPermiso));
    // No se borra: lo retirado queda inactivo y lo que vuelve a marcarse se reactiva.
    await transaction.rolPermiso.updateMany({ where: { idRol: role.id, idPermiso: { in: editable, notIn: selected } }, data: { activo: false } });
    await transaction.rolPermiso.updateMany({ where: { idRol: role.id, idPermiso: { in: selected } }, data: { activo: true } });
    await transaction.rolPermiso.createMany({ data: selected.map((idPermiso) => ({ idRol: role.id, idPermiso })), skipDuplicates: true });
  });
  await recordAudit(request, operator.id, "rol_permiso", "ASIGNAR_PERMISOS", role.id, null, {
    rol: role.nombre,
    total_permisos: selected.length,
    ids_otorgados: selected.filter((id) => !current.has(id)),
    ids_retirados: Array.from(current).filter((id) => operator.permissionIds.has(id) && !selected.includes(id)),
    sensibles_otorgados: sensitive.map(({ id }) => id),
  });
  return NextResponse.json({
    message: `Permisos guardados correctamente para "${role.nombre}"`,
    total: selected.length,
  });
}
