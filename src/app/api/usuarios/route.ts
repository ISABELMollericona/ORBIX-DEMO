import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const result = await requireAdmin();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });

  const [users, roles, branches] = await Promise.all([
    prisma.usuario.findMany({
      orderBy: { nombre: "asc" },
      take: 500,
      select: {
        id: true,
        nombre: true,
        username: true,
        email: true,
        estado: true,
        rol: { select: { id: true, nombre: true, esAdmin: true } },
        sucursales: {
          select: { sucursal: { select: { id: true, nombre: true } } },
        },
      },
    }),
    prisma.rol.findMany({
      where: { estado: 1 },
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, esAdmin: true },
    }),
    prisma.sucursal.findMany({
      where: { estado: 1 },
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, tipo: true },
    }),
  ]);
  return NextResponse.json({
    users: users.map(({ sucursales, ...user }) => ({
      ...user,
      branches: sucursales.map(({ sucursal }) => sucursal),
    })),
    roles,
    branches,
  });
}

export async function POST(request: Request) {
  const result = await requireAdmin();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });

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
    !("username" in body) ||
    !("email" in body) ||
    !("password" in body) ||
    !("roleId" in body) ||
    !("branchIds" in body) ||
    !Array.isArray(body.branchIds)
  ) {
    return NextResponse.json({ error: "Completa nombre, usuario, correo, contraseña, rol y sucursales." }, { status: 400 });
  }

  const { nombre, username, email, password, roleId, branchIds } = body;
  if (
    typeof nombre !== "string" ||
    nombre.trim().length < 2 ||
    nombre.trim().length > 150 ||
    typeof username !== "string" ||
    !/^[a-zA-Z0-9._-]{3,50}$/.test(username.trim()) ||
    typeof email !== "string" ||
    email.trim().length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof password !== "string" ||
    password.length < 12 ||
    Buffer.byteLength(password, "utf8") > 72 ||
    typeof roleId !== "number" ||
    !Number.isSafeInteger(roleId) ||
    roleId <= 0 ||
    branchIds.length === 0 ||
    branchIds.length > 50 ||
    branchIds.some((id) => typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) ||
    new Set(branchIds).size !== branchIds.length
  ) {
    return NextResponse.json({ error: "Uno o más datos del usuario son inválidos." }, { status: 400 });
  }

  const cleanUsername = username.trim().toLowerCase();
  const cleanEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, 12);

  try {
    const user = await prisma.$transaction(
      async (transaction) => {
        const [duplicate, role, branches] = await Promise.all([
          transaction.usuario.findFirst({
            where: { OR: [{ username: cleanUsername }, { email: cleanEmail }] },
            select: { id: true },
          }),
          transaction.rol.findFirst({
            where: { id: roleId, estado: 1, esAdmin: false },
            select: { id: true },
          }),
          transaction.sucursal.findMany({
            where: { id: { in: branchIds }, estado: 1 },
            select: { id: true },
          }),
        ]);
        if (duplicate) throw new UserCreateError("El usuario o correo ya está registrado.", 409);
        if (!role) throw new UserCreateError("El rol no está disponible.", 400);
        if (branches.length !== branchIds.length) {
          throw new UserCreateError("Una o más sucursales no están disponibles.", 400);
        }

        const created = await transaction.usuario.create({
          data: {
            nombre: nombre.trim(),
            username: cleanUsername,
            email: cleanEmail,
            password: passwordHash,
            idRol: role.id,
            estado: "ACTIVO",
            sucursales: {
              create: branchIds.map((sucursalId: number) => ({
                sucursal: { connect: { id: sucursalId } },
              })),
            },
          },
          select: {
            id: true,
            nombre: true,
            username: true,
            email: true,
            rol: { select: { nombre: true } },
          },
        });
        return created;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return NextResponse.json({ user }, { status: 201 });
  } catch (error) {
    if (error instanceof UserCreateError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "El usuario o correo ya está registrado." }, { status: 409 });
    }
    throw error;
  }
}

class UserCreateError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "UserCreateError";
  }
}
