import { cookies } from "next/headers";
import { cache } from "react";
import { sessionCookieName, verifySession } from "@/lib/session";
import { loadSessionIdentity } from "@/lib/session-identity";

// Sesión, usuario, rol y permisos salen en una sola consulta; al dibujar una pantalla
// que pregunta por varios permisos, se consulta una sola vez.
const identityOf = cache(loadSessionIdentity);

export async function getCurrentIdentity() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (!token) return null;

  const session = verifySession(token);
  if (!session) return null;

  const userId = Number(session.sub);
  if (!Number.isSafeInteger(userId) || userId <= 0) return null;
  return identityOf(userId, session.sid);
}

export async function getCurrentUserId() {
  return (await getCurrentIdentity())?.userId ?? null;
}
