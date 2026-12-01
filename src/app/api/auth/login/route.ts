import { compare } from "bcryptjs";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSession, sessionCookieName } from "@/lib/session";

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
  const user = await prisma.usuario.findFirst({
    where: {
      OR: [{ username: identifier }, { email: identifier }],
      estado: "ACTIVO",
    },
    select: { id: true, username: true, password: true },
  });

  const validPassword = user ? await compare(body.password, user.password) : false;
  if (!user || !validPassword) {
    return NextResponse.json(
      { error: "Usuario o contraseña incorrectos." },
      { status: 401 },
    );
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(sessionCookieName, createSession(user.id, user.username), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return response;
}
