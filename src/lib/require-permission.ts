import { getCurrentUserId } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";

export async function requirePermission(moduleSlug: string, action: string) {
  if (!process.env.DATABASE_URL) {
    return { error: "La base de datos no está configurada.", status: 503 } as const;
  }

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
                modulo: { slug: moduleSlug, estado: 1 },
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
}
