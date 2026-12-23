import { getCurrentIdentity } from "@/lib/current-user";
import { databaseUnavailableMessage, isDatabaseUnavailableError } from "@/lib/database-errors";

export async function requireAdmin() {
  if (!process.env.DATABASE_URL) {
    return { error: "La base de datos no está configurada.", status: 503 } as const;
  }

  try {
    const identity = await getCurrentIdentity();
    if (!identity) return { error: "No autorizado.", status: 401 } as const;
    if (!identity.userActive) return { error: "Usuario inactivo.", status: 401 } as const;
    if (!identity.esAdmin) return { error: "Se requieren permisos de administrador.", status: 403 } as const;
    return { user: { id: identity.userId, rol: { esAdmin: identity.esAdmin } } } as const;
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.error("No se pudo verificar el acceso de administrador por una falla de conexión con la base de datos.", error);
    return { error: databaseUnavailableMessage, status: 503 } as const;
  }
}
