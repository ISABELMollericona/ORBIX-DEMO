import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import { requireAdmin } from "@/lib/require-admin";
import { prisma } from "@/lib/prisma";

const settingKey = "orbix_primary_color";
const defaultPrimaryColor = "#a3182f";
const colorPattern = /^#[0-9a-fA-F]{6}$/;

export async function GET() {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({
      primaryColor: defaultPrimaryColor,
      canCustomize: false,
    });
  }

  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "No autorizado." }, { status: 401 });

  try {
    const user = await prisma.usuario.findFirst({
      where: { id: userId, estado: "ACTIVO", rol: { estado: 1 } },
      select: { rol: { select: { esAdmin: true } } },
    });
    if (!user) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

    const setting = await prisma.configuracion.findUnique({
      where: { clave: settingKey },
      select: { valor: true },
    });
    if (setting && !colorPattern.test(setting.valor)) {
      console.error("El color de marca guardado para ORBIX no es válido.");
      return NextResponse.json(
        { error: "El color de marca guardado no es válido." },
        { status: 500 },
      );
    }

    return NextResponse.json({
      primaryColor: setting?.valor ?? defaultPrimaryColor,
      canCustomize: user.rol.esAdmin,
    });
  } catch (error) {
    console.error("No se pudo cargar la apariencia de ORBIX.", error);
    return NextResponse.json(
      { error: "No se pudo cargar la apariencia del sistema." },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  const access = await requireAdmin();
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (
    !body ||
    typeof body !== "object" ||
    !("primaryColor" in body) ||
    typeof body.primaryColor !== "string" ||
    !colorPattern.test(body.primaryColor)
  ) {
    return NextResponse.json(
      { error: "Selecciona un color hexadecimal válido." },
      { status: 400 },
    );
  }

  const primaryColor = body.primaryColor.toLowerCase();
  try {
    await prisma.configuracion.upsert({
      where: { clave: settingKey },
      create: {
        clave: settingKey,
        valor: primaryColor,
        grupo: "apariencia",
        tipo: "color",
      },
      update: { valor: primaryColor },
    });
    return NextResponse.json({ primaryColor });
  } catch (error) {
    console.error("No se pudo guardar el color de marca de ORBIX.", error);
    return NextResponse.json(
      { error: "No se pudo guardar el color de marca." },
      { status: 500 },
    );
  }
}
