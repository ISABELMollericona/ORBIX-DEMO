import { getCurrentUserId } from "@/lib/current-user";
import { isPermissionActionAllowed } from "@/lib/permission-catalog";
import { prisma } from "@/lib/prisma";
import { databaseUnavailableMessage, isDatabaseUnavailableError } from "@/lib/database-errors";

export async function requirePermission(moduleSlug: string | readonly string[], action: string) {
  const moduleSlugs = typeof moduleSlug === "string" ? [moduleSlug] : moduleSlug;
  if (!moduleSlugs.some((slug) => isPermissionActionAllowed(slug, action))) {
    console.error(`Permission check is not defined for ${moduleSlugs.join(",")} / ${action}.`);
    return { error: "El permiso solicitado no está configurado para este módulo.", status: 403 } as const;
  }

  if (!process.env.DATABASE_URL) {
    return { error: "La base de datos no está configurada.", status: 503 } as const;
  }

  try {
    const userId = await getCurrentUserId();
    if (!userId) return { error: "No autorizado.", status: 401 } as const;

    const user = await prisma.usuario.findFirst({
      where: { id: userId, estado: "ACTIVO", rol: { estado: 1 } },
      select: {
        id: true,
        rol: {
          select: {
            esAdmin: true,
            permisos: {
              where: {
                permiso: {
                  accion: action,
                  estado: 1,
                  modulo: {
                    slug: typeof moduleSlug === "string" ? moduleSlug : { in: [...moduleSlug] },
                    estado: 1,
                  },
                },
              },
              select: { idPermiso: true },
              take: 1,
            },
          },
        },
      },
    });

    if (!user) return { error: "Usuario inactivo.", status: 401 } as const;
    if (!user.rol.esAdmin && user.rol.permisos.length === 0) {
      return { error: "No tienes permiso para realizar esta acción.", status: 403 } as const;
    }
    return { userId: user.id } as const;
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.error("No se pudo verificar el permiso por una falla de conexión con la base de datos.", error);
    return { error: databaseUnavailableMessage, status: 503 } as const;
  }
}
