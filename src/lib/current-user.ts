import { cookies } from "next/headers";
import { sessionCookieName, verifySession } from "@/lib/session";

export async function getCurrentUserId() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (!token) return null;

  const session = verifySession(token);
  if (!session) return null;

  const userId = Number(session.sub);
  return Number.isSafeInteger(userId) && userId > 0 ? userId : null;
}
