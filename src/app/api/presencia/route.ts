import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { branchSelectionCookieName } from "@/lib/branch-access";
import { getCurrentIdentity } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { sessionCookieName, verifySession } from "@/lib/session";

function text(value: unknown, max: number) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
}

function secondsAgo(value: unknown) {
  return typeof value === "number" && value >= 0 ? Math.min(value, 86_400) : null;
}

/** Latido de la pantalla abierta: cada sesión guarda solo su propio estado. */
export async function POST(request: Request) {
  const identity = await getCurrentIdentity();
  const cookieStore = await cookies();
  const session = verifySession(cookieStore.get(sessionCookieName)?.value ?? "");
  if (!identity?.userActive || !session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const pantalla = text(body?.pantalla, 80);
  if (!body || !pantalla) return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });

  const now = Date.now();
  const branch = Number(cookieStore.get(branchSelectionCookieName)?.value);
  const actionAge = secondsAgo(body.accionHace);
  const action = text(body.accion, 120);
  const data = {
    usuarioId: identity.userId,
    sucursalId: Number.isSafeInteger(branch) && branch >= 0 ? branch : null,
    pantalla,
    detalle: text(body.detalle, 120),
    ultimaInteraccion: new Date(now - (secondsAgo(body.inactivoHace) ?? 0) * 1000),
    vistoEn: new Date(now),
    // Sin acción nueva se conserva la anterior.
    ...(action && actionAge !== null ? { ultimaAccion: action, ultimaAccionEn: new Date(now - actionAge * 1000) } : {}),
  };
  await prisma.presenciaSesion.upsert({
    where: { sesionId: session.sid },
    create: { sesionId: session.sid, ...data },
    update: data,
  });
  return new NextResponse(null, { status: 204 });
}
