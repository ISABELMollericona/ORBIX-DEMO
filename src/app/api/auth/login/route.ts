import { randomUUID } from "node:crypto";
import { compare } from "bcryptjs";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSession, rememberedSessionSeconds, sessionCookieName, sessionSeconds } from "@/lib/session";

// Igual que CHAVIX: 5 intentos fallidos por minuto para cada usuario + IP.
const maxAttempts = 5;
const attemptWindowMs = 60_000;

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
    select: { id: true, username: true, password: true },
  });

  // El intento se anota antes de comprobar la contraseña, para que las peticiones
  // simultáneas también cuenten para el límite.
  const attempt = await prisma.intentoLogin.create({
    data: { usuarioId: user?.id, identifier, ip, exitoso: false, motivo: user ? "CREDENCIALES_INVALIDAS" : "USUARIO_NO_EXISTENTE" },
  });
  const since = new Date(attempt.createdAt.getTime() - attemptWindowMs);
  const lastSuccess = await prisma.intentoLogin.findFirst({
    where: { identifier, ip, exitoso: true, createdAt: { gt: since } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  const recent = await prisma.intentoLogin.findMany({
    where: { identifier, ip, exitoso: false, createdAt: { gt: lastSuccess?.createdAt ?? since } },
    orderBy: { createdAt: "asc" },
    select: { createdAt: true },
    take: maxAttempts + 1,
  });
  if (recent.length > maxAttempts) {
    // Los intentos rechazados no alargan la espera.
    await prisma.intentoLogin.delete({ where: { id: attempt.id } });
    const seconds = Math.max(1, Math.ceil((recent[0].createdAt.getTime() + attemptWindowMs - Date.now()) / 1000));
    return NextResponse.json(
      { error: `Demasiados intentos fallidos. Intente de nuevo en ${seconds} segundos.` },
      { status: 429, headers: { "Retry-After": String(seconds) } },
    );
  }

  const validPassword = user ? await compare(body.password, user.password) : false;
  if (!user || !validPassword) {
    return NextResponse.json(
      { error: "Usuario o contraseña incorrectos." },
      { status: 401 },
    );
  }

  const sessionId = randomUUID();
  const seconds = "remember" in body && body.remember === true ? rememberedSessionSeconds : sessionSeconds;
  const expiresAt = new Date(Date.now() + seconds * 1000);
  await prisma.$transaction([
    prisma.sesionUsuario.create({ data: { id: sessionId, usuarioId: user.id, ip, agente: agent, activa: true, expiresAt } }),
    prisma.intentoLogin.update({ where: { id: attempt.id }, data: { exitoso: true, motivo: "LOGIN_EXITOSO" } }),
    prisma.auditoriaSystem.create({ data: { tabla: "usuarios", accion: "INICIAR_SESION", registroId: user.id, idUsuario: user.id, datosDespues: { ip, sessionId } } }),
  ]);

  const response = NextResponse.json({ ok: true });
  response.cookies.set(sessionCookieName, createSession(user.id, user.username, sessionId, seconds), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: seconds,
  });
  return response;
}
