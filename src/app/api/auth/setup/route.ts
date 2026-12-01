import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

class SetupError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "SetupError";
  }
}

function initialSetupEnabled() {
  return process.env.NODE_ENV !== "production" || process.env.ORBIX_ALLOW_INITIAL_SETUP === "true";
}

export async function GET() {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "La base de datos no está configurada." }, { status: 503 });
  }
  if (!initialSetupEnabled()) {
    return NextResponse.json({ available: false, requiresEnable: true });
  }
  const usersExist = (await prisma.usuario.count()) > 0;
  return NextResponse.json({ available: !usersExist });
}

export async function POST(request: Request) {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "La base de datos no está configurada." }, { status: 503 });
  }
  if (!initialSetupEnabled()) {
    return NextResponse.json({ error: "La configuración inicial está deshabilitada en producción." }, { status: 403 });
  }
  if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) {
    return NextResponse.json({ error: "Configura AUTH_SECRET con al menos 32 caracteres." }, { status: 503 });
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
    !("nombre" in body) ||
    typeof body.nombre !== "string" ||
    body.nombre.trim().length < 2 ||
    body.nombre.trim().length > 150 ||
    !("username" in body) ||
    typeof body.username !== "string" ||
    !/^[a-zA-Z0-9._-]{3,50}$/.test(body.username.trim()) ||
    !("email" in body) ||
    typeof body.email !== "string" ||
    body.email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim()) ||
    !("password" in body) ||
    typeof body.password !== "string" ||
    body.password.length < 12 ||
    Buffer.byteLength(body.password, "utf8") > 72 ||
    !("branchName" in body) ||
    typeof body.branchName !== "string" ||
    body.branchName.trim().length < 2 ||
    body.branchName.trim().length > 120
  ) {
    return NextResponse.json({ error: "Revisa nombre, usuario, correo, contraseña y sucursal." }, { status: 400 });
  }

  const username = body.username.trim().toLowerCase();
  const email = body.email.trim().toLowerCase();
  const name = body.nombre.trim();
  const branchName = body.branchName.trim();
  const passwordHash = await bcrypt.hash(body.password, 12);

  try {
    const account = await prisma.$transaction(
      async (transaction) => {
        if (await transaction.usuario.count() > 0) {
          throw new SetupError("La configuración inicial ya fue completada.", 409);
        }

        const role =
          (await transaction.rol.findFirst({
            where: { esAdmin: true, estado: 1 },
            select: { id: true },
          })) ??
          (await transaction.rol.create({
            data: {
              nombre: "Administrador",
              descripcion: "Rol inicial con acceso total",
              esAdmin: true,
              estado: 1,
            },
            select: { id: true },
          }));
        const branch =
          (await transaction.sucursal.findFirst({
            where: { nombre: branchName, estado: 1 },
            select: { id: true },
          })) ??
          (await transaction.sucursal.create({
            data: { nombre: branchName, tipo: "SUCURSAL", estado: 1 },
            select: { id: true },
          }));
        const user = await transaction.usuario.create({
          data: {
            nombre: name,
            username,
            email,
            password: passwordHash,
            idRol: role.id,
            estado: "ACTIVO",
          },
          select: { id: true },
        });
        await transaction.sucursalUsuario.create({
          data: { usuarioId: user.id, sucursalId: branch.id },
        });
        return { userId: user.id };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return NextResponse.json({ ok: true, userId: account.userId }, { status: 201 });
  } catch (error) {
    if (error instanceof SetupError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "El usuario o correo ya está registrado." }, { status: 409 });
    }
    console.error("No se pudo completar la configuración inicial", error);
    return NextResponse.json(
      { error: "No se pudo conectar con la base de datos. Verifica la configuración de Neon e intenta nuevamente." },
      { status: 503 },
    );
  }
}
