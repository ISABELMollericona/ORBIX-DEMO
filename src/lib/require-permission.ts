import { getCurrentIdentity } from "@/lib/current-user";
import { resolvePermission } from "@/lib/permission-catalog";
import { databaseUnavailableMessage, isDatabaseUnavailableError } from "@/lib/database-errors";

export async function requirePermission(moduleSlug: string | readonly string[], action: string) {
  const moduleSlugs = typeof moduleSlug === "string" ? [moduleSlug] : moduleSlug;
  const pairs = moduleSlugs.flatMap((slug) => resolvePermission(slug, action));
  if (pairs.length === 0) {
    console.error(`Permission check is not defined for ${moduleSlugs.join(",")} / ${action}.`);
    return { error: "El permiso solicitado no está configurado para este módulo.", status: 403 } as const;
  }

  if (!process.env.DATABASE_URL) {
    return { error: "La base de datos no está configurada.", status: 503 } as const;
  }

  try {
    const identity = await getCurrentIdentity();
    if (!identity) return { error: "No autorizado.", status: 401 } as const;

    if (!identity.userActive || !identity.roleActive) return { error: "Usuario inactivo.", status: 401 } as const;
    if (!identity.esAdmin && !pairs.some(([slug, accion]) => identity.permissions.has(`${slug}:${accion}`))) {
      return { error: "No tienes permiso para realizar esta acción.", status: 403 } as const;
    }
    return { userId: identity.userId } as const;
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.error("No se pudo verificar el permiso por una falla de conexión con la base de datos.", error);
    return { error: databaseUnavailableMessage, status: 503 } as const;
  }
}
