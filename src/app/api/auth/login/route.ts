import { randomUUID } from "node:crypto";
import { compare } from "bcryptjs";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSession, rememberedSessionSeconds, sessionCookieName, sessionSeconds } from "@/lib/session";

// Igual que CHAVIX: 5 intentos fallidos por minuto para cada usuario + IP.
const maxAttempts = 5;
const attemptWindowMs = 60_000;
const checking = "EN_CURSO";
const rejected = "BLOQUEADO_POR_LIMITE";
const maxWaitMs = 20_000;

// Solo los fallos ya confirmados bloquean. Si hay muchos intentos «en curso» (varios equipos
// con la misma cuenta) se espera el turno, de modo que nunca se prueban más claves que el límite.
// Devuelve null si puede continuar, o los segundos que faltan.
async function waitForTurn(identifier: string, ip: string | null, attempt: { id: number; createdAt: Date }) {
  const since = new Date(attempt.createdAt.getTime() - attemptWindowMs);
  const deadline = Date.now() + maxWaitMs;
  for (;;) {
    const lastSuccess = await prisma.intentoLogin.findFirst({
      where: { identifier, ip, exitoso: true, createdAt: { gt: since } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    const others = await prisma.intentoLogin.findMany({
      where: { identifier, ip, exitoso: false, createdAt: { gt: lastSuccess?.createdAt ?? since }, id: { not: attempt.id } },
      orderBy: { createdAt: "asc" },
      select: { id: true, motivo: true, createdAt: true },
    });
    const failed = others.filter(({ motivo }) => motivo !== checking && motivo !== rejected);
    if (failed.length >= maxAttempts) {
      return Math.max(1, Math.ceil((failed[0].createdAt.getTime() + attemptWindowMs - Date.now()) / 1000));
    }
    const ahead = others.filter(({ id, motivo }) => motivo === checking && id < attempt.id);
    if (failed.length + ahead.length < maxAttempts) return null;
    if (Date.now() > deadline) return 5;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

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
  // simultáneas también cuenten para el límite. Mientras se comprueba queda como «en curso».
  const attempt = await prisma.intentoLogin.create({
    data: { usuarioId: user?.id, identifier, ip, exitoso: false, motivo: checking },
  });
  const blockedSeconds = await waitForTurn(identifier, ip, attempt);
  if (blockedSeconds !== null) {
    // Los intentos rechazados no alargan la espera.
    await prisma.intentoLogin.update({ where: { id: attempt.id }, data: { motivo: rejected } });
    return NextResponse.json(
      { error: `Demasiados intentos fallidos. Intente de nuevo en ${blockedSeconds} segundos.` },
      { status: 429, headers: { "Retry-After": String(blockedSeconds) } },
    );
  }

  const validPassword = user ? await compare(body.password, user.password) : false;
  if (!user || !validPassword) {
    await prisma.intentoLogin.update({
      where: { id: attempt.id },
      data: { motivo: user ? "CREDENCIALES_INVALIDAS" : "USUARIO_NO_EXISTENTE" },
    });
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
