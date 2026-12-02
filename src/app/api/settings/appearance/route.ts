import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import { requireAdmin } from "@/lib/require-admin";
import { prisma } from "@/lib/prisma";
import { defaultBrandColor, isOrbixBrandColor } from "@/lib/brand-color";
import { isDatabaseUnavailableError } from "@/lib/database-errors";

const settingKey = "orbix_primary_color";
const colorPattern = /^#[0-9a-fA-F]{6}$/;

function failureResponse(error: unknown, message: string) {
  console.error(message, error);
  const unavailable = isDatabaseUnavailableError(error);
  return NextResponse.json(
    {
      error: unavailable
        ? "No se pudo conectar con Neon. Inténtalo nuevamente."
        : message,
    },
    { status: unavailable ? 503 : 500 },
  );
}

export async function GET() {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({
      primaryColor: defaultBrandColor,
      canCustomize: false,
    });
  }

  try {
    const userId = await getCurrentUserId();
    if (!userId) return NextResponse.json({ error: "No autorizado." }, { status: 401 });

    const user = await prisma.usuario.findFirst({
      where: { id: userId, estado: "ACTIVO", rol: { estado: 1 } },
      select: { rol: { select: { esAdmin: true } } },
    });
    if (!user) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

    const setting = await prisma.configuracion.findUnique({
      where: { clave: settingKey },
      select: { valor: true },
    });
    if (setting && (!colorPattern.test(setting.valor) || !isOrbixBrandColor(setting.valor))) {
      await prisma.configuracion.update({
        where: { clave: settingKey },
        data: { valor: defaultBrandColor },
      });
      return NextResponse.json({
        primaryColor: defaultBrandColor,
        canCustomize: user.rol.esAdmin,
      });
    }

    return NextResponse.json({
      primaryColor: setting?.valor ?? defaultBrandColor,
      canCustomize: user.rol.esAdmin,
    });
  } catch (error) {
    return failureResponse(error, "No se pudo cargar la apariencia del sistema.");
  }
}

export async function PUT(request: Request) {
  let access: Awaited<ReturnType<typeof requireAdmin>>;
  try {
    access = await requireAdmin();
  } catch (error) {
    return failureResponse(error, "No se pudo verificar el permiso para guardar la apariencia.");
  }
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
    !colorPattern.test(body.primaryColor) ||
    !isOrbixBrandColor(body.primaryColor)
  ) {
    return NextResponse.json(
      { error: "Selecciona uno de los esquemas de color disponibles." },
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
    return failureResponse(error, "No se pudo guardar el color de marca.");
  }
}
