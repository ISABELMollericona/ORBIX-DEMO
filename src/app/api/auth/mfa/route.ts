import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { createMfaSecret, verifyTotp } from "@/lib/mfa";
import { withDatabaseUnavailableFallback } from "@/lib/database-errors";

async function getMfaSettings() {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const user = await prisma.usuario.findUnique({
    where: { id: userId },
    select: { mfaEnabled: true, mfaSecret: true },
  });
  if (!user) return NextResponse.json({ error: "Usuario no encontrado." }, { status: 404 });
  if (!user.mfaEnabled) {
    const secret = user.mfaSecret ?? createMfaSecret();
    if (!user.mfaSecret) await prisma.usuario.update({ where: { id: userId }, data: { mfaSecret: secret } });
    const normalizedName = encodeURIComponent("ORBIX");
    const otpauth = `otpauth://totp/${normalizedName}?secret=${secret}&issuer=ORBIX&algorithm=SHA1&digits=6&period=30`;
    return NextResponse.json({ enabled: false, secret, otpauth });
  }
  return NextResponse.json({ enabled: user.mfaEnabled, secret: null, otpauth: null });
}

async function updateMfaSettings(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("action" in body) ||
      (body.action !== "ENABLE" && body.action !== "DISABLE")) {
    return NextResponse.json({ error: "Acción MFA inválida." }, { status: 400 });
  }
  const user = await prisma.usuario.findUnique({ where: { id: userId }, select: { mfaEnabled: true, mfaSecret: true } });
  if (!user) return NextResponse.json({ error: "Usuario no encontrado." }, { status: 404 });

  if (body.action === "DISABLE") {
    await prisma.usuario.update({ where: { id: userId }, data: { mfaEnabled: false, mfaSecret: null } });
    await prisma.auditoriaSystem.create({ data: { tabla: "usuarios", accion: "DESACTIVAR_MFA", registroId: userId, idUsuario: userId } });
    return NextResponse.json({ enabled: false });
  }
  if (!("code" in body) || typeof body.code !== "string" || !user.mfaSecret || !verifyTotp(user.mfaSecret, body.code.trim())) {
    return NextResponse.json({ error: "El código MFA no es válido." }, { status: 400 });
  }
  await prisma.usuario.update({ where: { id: userId }, data: { mfaEnabled: true } });
  await prisma.auditoriaSystem.create({ data: { tabla: "usuarios", accion: "ACTIVAR_MFA", registroId: userId, idUsuario: userId } });
  return NextResponse.json({ enabled: true });
}

export const GET = withDatabaseUnavailableFallback(
  getMfaSettings,
  "No se pudo consultar la configuración MFA.",
);

export const POST = withDatabaseUnavailableFallback(
  updateMfaSettings,
  "No se pudo actualizar la configuración MFA.",
);
