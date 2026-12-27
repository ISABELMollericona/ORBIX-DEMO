import { ipDePeticion } from "@/lib/auditoria-utils";
import { NextResponse } from "next/server";
import { sessionCookieName } from "@/lib/session";
import { cookies } from "next/headers";
import { verifySession } from "@/lib/session";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  const session = token ? verifySession(token) : null;
  if (session?.sid) {
    await prisma.sesionUsuario.updateMany({
      where: { id: session.sid, activa: true },
      data: { activa: false, revokedAt: new Date() },
    });
    await prisma.auditoriaSystem.create({
      data: { tabla: "sesiones_usuario", accion: "CERRAR_SESION", ip: ipDePeticion(request), registroId: Number(session.sub), idUsuario: Number(session.sub), datosDespues: { sessionId: session.sid } },
    });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(sessionCookieName, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
