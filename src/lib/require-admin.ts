import { getCurrentUserId } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";

export async function requireAdmin() {
  if (!process.env.DATABASE_URL) {
    return { error: "La base de datos no está configurada.", status: 503 } as const;
  }

  const userId = await getCurrentUserId();
  if (!userId) return { error: "No autorizado.", status: 401 } as const;

  const user = await prisma.usuario.findFirst({
    where: { id: userId, estado: "ACTIVO" },
    select: { id: true, rol: { select: { esAdmin: true } } },
  });
  if (!user) return { error: "Usuario inactivo.", status: 401 } as const;
  if (!user.rol.esAdmin) return { error: "Se requieren permisos de administrador.", status: 403 } as const;
  return { user } as const;
}
