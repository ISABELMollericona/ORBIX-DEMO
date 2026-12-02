import { randomUUID } from "node:crypto";
import { compare } from "bcryptjs";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSession, sessionCookieName } from "@/lib/session";
import { verifyTotp } from "@/lib/mfa";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  if (
    !body ||
    typeof body !== "object" ||
    !("identifier" in body) ||
    !("password" in body) ||
    typeof body.identifier !== "string" ||
    typeof body.password !== "string" ||
    body.identifier.trim().length === 0 ||
    body.password.length === 0 ||
    body.identifier.length > 255 ||
    body.password.length > 1024
  ) {
    return NextResponse.json({ error: "Completa usuario y contraseña." }, { status: 400 });
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { error: "Configura PostgreSQL en Neon antes de iniciar sesión." },
      { status: 503 },
    );
  }

  if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) {
    return NextResponse.json(
      { error: "Configura AUTH_SECRET con al menos 32 caracteres." },
      { status: 503 },
    );
  }

  const identifier = body.identifier.trim().toLowerCase();
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim().slice(0, 100) ?? null;
  const agent = request.headers.get("user-agent")?.slice(0, 300) ?? null;
  const user = await prisma.usuario.findFirst({
    where: {
      OR: [{ username: identifier }, { email: identifier }],
      estado: "ACTIVO",
    },
    select: { id: true, username: true, password: true, mfaEnabled: true, mfaSecret: true, lockedUntil: true, failedLoginCount: true },
  });

  const validPassword = user ? await compare(body.password, user.password) : false;
  if (user?.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    await prisma.intentoLogin.create({ data: { usuarioId: user.id, identifier, ip, exitoso: false, motivo: "CUENTA_BLOQUEADA" } });
    return NextResponse.json({ error: "La cuenta está temporalmente bloqueada. Inténtalo más tarde." }, { status: 423 });
  }
  if (!user || !validPassword) {
    if (user) {
      const failedCount = user.failedLoginCount + 1;
      await prisma.usuario.update({
        where: { id: user.id },
        data: {
          failedLoginCount: failedCount,
          lastFailedAt: new Date(),
          lockedUntil: failedCount >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null,
        },
      });
      await prisma.intentoLogin.create({ data: { usuarioId: user.id, identifier, ip, exitoso: false, motivo: "CREDENCIALES_INVALIDAS" } });
    } else {
      await prisma.intentoLogin.create({ data: { identifier, ip, exitoso: false, motivo: "USUARIO_NO_EXISTENTE" } });
    }
    return NextResponse.json(
      { error: "Usuario o contraseña incorrectos." },
      { status: 401 },
    );
  }

  if (user.mfaEnabled) {
    const mfaCode = "mfaCode" in body && typeof body.mfaCode === "string" ? body.mfaCode.trim() : "";
    if (!user.mfaSecret || !verifyTotp(user.mfaSecret, mfaCode)) {
      await prisma.intentoLogin.create({ data: { usuarioId: user.id, identifier, ip, exitoso: false, motivo: "MFA_INVALIDO" } });
      return NextResponse.json({ error: "Código MFA inválido.", mfaRequired: true }, { status: 401 });
    }
  }

  const sessionId = randomUUID();
  const expiresAt = new Date(Date.now() + 60 * 60 * 8 * 1000);
  await prisma.$transaction([
    prisma.usuario.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null, lastFailedAt: null } }),
    prisma.sesionUsuario.create({ data: { id: sessionId, usuarioId: user.id, ip, agente: agent, activa: true, expiresAt } }),
    prisma.intentoLogin.create({ data: { usuarioId: user.id, identifier, ip, exitoso: true, motivo: "LOGIN_EXITOSO" } }),
    prisma.auditoriaSystem.create({ data: { tabla: "usuarios", accion: "INICIAR_SESION", registroId: user.id, idUsuario: user.id, datosDespues: { ip, sessionId } } }),
  ]);

  const response = NextResponse.json({ ok: true });
  response.cookies.set(sessionCookieName, createSession(user.id, user.username, sessionId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return response;
}
