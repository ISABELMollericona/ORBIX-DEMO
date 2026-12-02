import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { isDatabaseUnavailableError } from "@/lib/database-errors";

function isPositiveIntegerArray(value: unknown): value is number[] {
  return Array.isArray(value) &&
    value.every((id) => typeof id === "number" && Number.isSafeInteger(id) && id > 0) &&
    new Set(value).size === value.length;
}

export async function GET() {
  try {
    const result = await requireAdmin();
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });

    const [users, roles, branches, branchAccess] = await Promise.all([
      prisma.usuario.findMany({
        orderBy: { nombre: "asc" },
        take: 500,
        select: {
          id: true,
          nombre: true,
          apellidos: true,
          ci: true,
          username: true,
          email: true,
          telefono: true,
          estado: true,
          createdAt: true,
          rol: { select: { id: true, nombre: true, esAdmin: true } },
          sucursales: {
            select: { sucursal: { select: { id: true, nombre: true } } },
          },
        },
      }),
      prisma.rol.findMany({
        orderBy: { nombre: "asc" },
        select: {
          id: true,
          nombre: true,
          descripcion: true,
          esAdmin: true,
          estado: true,
          _count: { select: { usuarios: true, permisos: true } },
        },
      }),
      prisma.sucursal.findMany({
        where: { estado: 1 },
        orderBy: { nombre: "asc" },
        select: { id: true, nombre: true, tipo: true },
      }),
      getBranchAccess(result.user.id),
    ]);
    return NextResponse.json({
      users: users.map(({ sucursales, ...user }) => ({
        ...user,
        branches: branchAccess?.mode === "libre"
          ? branches
          : sucursales.map(({ sucursal }) => sucursal),
      })),
      roles: roles.map(({ _count, ...role }) => ({
        ...role,
        usersCount: _count.usuarios,
        permissionCount: _count.permisos,
      })),
      branches,
      branchAccessMode: branchAccess?.mode ?? "asignacion",
    });
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.error("No se pudo cargar la administración de usuarios.", error);
    return NextResponse.json(
      { error: "No se pudo conectar con la base de datos. Verifica la conexión y vuelve a intentarlo." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const result = await requireAdmin();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const branchAccess = await getBranchAccess(result.user.id);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const requireBranchAssignment = branchAccess.mode === "asignacion";

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Completa nombre, CI, correo y rol." }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const { nombre, username, email, password, roleId, branchIds } = input;
  const ci = typeof input.ci === "string" ? input.ci.trim() : "";
  const cleanUsername = typeof username === "string" && username.trim()
    ? username.trim().toLowerCase()
    : ci.toLowerCase();
  const cleanPassword = typeof password === "string" && password !== "" ? password : ci;
  const branchIdsValid = isPositiveIntegerArray(branchIds);
  const assignedBranchIds = requireBranchAssignment && branchIdsValid ? branchIds : [];
  const rawStatus = input.estado;
  const optionalText = (key: "apellidos" | "ci" | "telefono", maxLength: number) => {
    const value = input[key];
    return typeof value === "string" ? value.trim().slice(0, maxLength) || null : null;
  };
  if (
    typeof nombre !== "string" ||
    nombre.trim().length < 2 ||
    nombre.trim().length > 150 ||
    ci.length < 1 ||
    ci.length > 40 ||
    cleanUsername.length < 1 ||
    cleanUsername.length > 50 ||
    typeof email !== "string" ||
    email.trim().length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    (password !== undefined && typeof password !== "string") ||
    (typeof password === "string" && password !== "" && (
      password.length < 8 || Buffer.byteLength(password, "utf8") > 72
    )) ||
    typeof roleId !== "number" ||
    !Number.isSafeInteger(roleId) ||
    roleId <= 0 ||
    (requireBranchAssignment && (!branchIdsValid || branchIds.length === 0 || branchIds.length > 50)) ||
    (!requireBranchAssignment && branchIds !== undefined && !branchIdsValid) ||
    (rawStatus !== undefined && rawStatus !== "ACTIVO" && rawStatus !== "INACTIVO") ||
    (input.apellidos !== undefined && typeof input.apellidos !== "string") ||
    (input.ci !== undefined && typeof input.ci !== "string") ||
    (input.telefono !== undefined && typeof input.telefono !== "string") ||
    (typeof input.apellidos === "string" && input.apellidos.length > 150) ||
    (typeof input.ci === "string" && input.ci.length > 40) ||
    (typeof input.telefono === "string" && input.telefono.length > 40)
  ) {
    return NextResponse.json({ error: "Uno o más datos del usuario son inválidos." }, { status: 400 });
  }

  const cleanEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(cleanPassword, 12);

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
          requireBranchAssignment
            ? transaction.sucursal.findMany({
                where: { id: { in: assignedBranchIds }, estado: 1 },
                select: { id: true },
              })
            : Promise.resolve([]),
        ]);
        if (duplicate) throw new UserCreateError("El usuario o correo ya está registrado.", 409);
        if (!role) throw new UserCreateError("El rol no está disponible.", 400);
        if (requireBranchAssignment && branches.length !== assignedBranchIds.length) {
          throw new UserCreateError("Una o más sucursales no están disponibles.", 400);
        }

        const created = await transaction.usuario.create({
          data: {
            nombre: nombre.trim(),
            apellidos: optionalText("apellidos", 150),
            ci: optionalText("ci", 40),
            username: cleanUsername,
            email: cleanEmail,
            telefono: optionalText("telefono", 40),
            password: passwordHash,
            idRol: role.id,
            estado: rawStatus === "INACTIVO" ? "INACTIVO" : "ACTIVO",
            ...(requireBranchAssignment ? {
              sucursales: {
                create: assignedBranchIds.map((sucursalId) => ({
                  sucursal: { connect: { id: sucursalId } },
                })),
              },
            } : {}),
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
