import { cookies } from "next/headers";
import { sessionCookieName, verifySession } from "@/lib/session";
import { prisma } from "@/lib/prisma";

export async function getCurrentUserId() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (!token) return null;

  const session = verifySession(token);
  if (!session) return null;

  const userId = Number(session.sub);
  if (!Number.isSafeInteger(userId) || userId <= 0) return null;
  const stored = await prisma.sesionUsuario.findFirst({
    where: { id: session.sid, usuarioId: userId, activa: true, expiresAt: { gt: new Date() }, revokedAt: null },
    select: { id: true },
  });
  return stored ? userId : null;
}
