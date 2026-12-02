import { getCurrentUserId } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { databaseUnavailableMessage, isDatabaseUnavailableError } from "@/lib/database-errors";

export async function requireAdmin() {
  if (!process.env.DATABASE_URL) {
    return { error: "La base de datos no está configurada.", status: 503 } as const;
  }

  try {
    const userId = await getCurrentUserId();
    if (!userId) return { error: "No autorizado.", status: 401 } as const;

    const user = await prisma.usuario.findFirst({
      where: { id: userId, estado: "ACTIVO" },
      select: { id: true, rol: { select: { esAdmin: true } } },
    });
    if (!user) return { error: "Usuario inactivo.", status: 401 } as const;
    if (!user.rol.esAdmin) return { error: "Se requieren permisos de administrador.", status: 403 } as const;
    return { user } as const;
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.error("No se pudo verificar el acceso de administrador por una falla de conexión con la base de datos.", error);
    return { error: databaseUnavailableMessage, status: 503 } as const;
  }
}
