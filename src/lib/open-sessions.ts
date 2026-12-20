import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { sessionCookieName, verifySession } from "@/lib/session";

/** Cierra las sesiones abiertas de un usuario, menos la de quien está haciendo el cambio. */
export async function closeSessionsQuery(userId: number) {
  const token = (await cookies()).get(sessionCookieName)?.value;
  const currentId = token ? verifySession(token)?.sid : undefined;
  return () =>
    prisma.sesionUsuario.updateMany({
      where: { usuarioId: userId, activa: true, ...(currentId ? { id: { not: currentId } } : {}) },
      data: { activa: false, revokedAt: new Date() },
    });
}
