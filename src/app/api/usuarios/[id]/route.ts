import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";

type RouteContext = { params: Promise<{ id: string }> };

function isPositiveIntegerArray(value: unknown): value is number[] {
  return Array.isArray(value) &&
    value.every((branchId) => typeof branchId === "number" && Number.isSafeInteger(branchId) && branchId > 0) &&
    new Set(value).size === value.length;
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const access = await requireAdmin();
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const branchAccess = await getBranchAccess(access.user.id);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const requireBranchAssignment = branchAccess.mode === "asignacion";
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "La base de datos no está configurada." }, { status: 503 });
  }

  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Selecciona un usuario válido." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  if (input.action === "SET_STATE") {
    if (input.estado !== "ACTIVO" && input.estado !== "INACTIVO") {
      return NextResponse.json({ error: "El estado del usuario no es válido." }, { status: 400 });
    }

    const existing = await prisma.usuario.findUnique({
      where: { id },
      select: { id: true, rol: { select: { esAdmin: true } } },
    });
    if (!existing) return NextResponse.json({ error: "El usuario no existe." }, { status: 404 });
    if (existing.rol.esAdmin) {
      return NextResponse.json({ error: "No se puede modificar la cuenta de administrador desde esta pantalla." }, { status: 403 });
    }

    const user = await prisma.usuario.update({
      where: { id },
      data: { estado: input.estado },
      select: { id: true, nombre: true, estado: true },
    });
    return NextResponse.json({ user });
  }

  const { nombre, username: rawUsername, email: rawEmail, roleId, branchIds, estado } = input;
  const ci = typeof input.ci === "string" ? input.ci.trim() : "";
  const username = typeof rawUsername === "string" && rawUsername.trim()
    ? rawUsername.trim().toLowerCase()
    : ci.toLowerCase();
  const branchIdsValid = isPositiveIntegerArray(branchIds);
  const assignedBranchIds = requireBranchAssignment && branchIdsValid ? branchIds : [];

  if (
    typeof nombre !== "string" ||
    nombre.trim().length < 2 ||
    nombre.trim().length > 150 ||
    ci.length < 1 ||
    ci.length > 40 ||
    username.length < 1 ||
    username.length > 50 ||
    typeof rawEmail !== "string" ||
    rawEmail.trim().length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail.trim()) ||
    typeof roleId !== "number" ||
    !Number.isSafeInteger(roleId) ||
    roleId <= 0 ||
    (requireBranchAssignment && (!branchIdsValid || branchIds.length === 0 || branchIds.length > 50)) ||
    (!requireBranchAssignment && branchIds !== undefined && !branchIdsValid) ||
    (estado !== "ACTIVO" && estado !== "INACTIVO") ||
    (input.password !== undefined && typeof input.password !== "string") ||
    (typeof input.password === "string" && input.password !== "" && (
      input.password.length < 8 || Buffer.byteLength(input.password, "utf8") > 72
    )) ||
    (input.apellidos !== undefined && typeof input.apellidos !== "string") ||
    (input.ci !== undefined && typeof input.ci !== "string") ||
    (input.telefono !== undefined && typeof input.telefono !== "string") ||
    (typeof input.apellidos === "string" && input.apellidos.length > 150) ||
    (typeof input.ci === "string" && input.ci.length > 40) ||
    (typeof input.telefono === "string" && input.telefono.length > 40)
  ) {
    return NextResponse.json({ error: "Uno o más datos del usuario son inválidos." }, { status: 400 });
  }

  const existingUser = await prisma.usuario.findUnique({
    where: { id },
    select: { id: true, rol: { select: { esAdmin: true } } },
  });
  if (!existingUser) return NextResponse.json({ error: "El usuario no existe." }, { status: 404 });
  if (existingUser.rol.esAdmin) {
    return NextResponse.json({ error: "No se puede modificar la cuenta de administrador desde esta pantalla." }, { status: 403 });
  }

  const email = rawEmail.trim().toLowerCase();
  const [duplicate, role, branches] = await Promise.all([
    prisma.usuario.findFirst({
      where: { id: { not: id }, OR: [{ username }, { email }] },
      select: { id: true },
    }),
    prisma.rol.findFirst({
      where: { id: roleId, estado: 1, esAdmin: false },
      select: { id: true },
    }),
    requireBranchAssignment
      ? prisma.sucursal.findMany({
          where: { id: { in: assignedBranchIds }, estado: 1 },
          select: { id: true },
        })
      : Promise.resolve([]),
  ]);
  if (duplicate) return NextResponse.json({ error: "El usuario o correo ya está registrado." }, { status: 409 });
  if (!role) return NextResponse.json({ error: "El rol no está disponible." }, { status: 400 });
  if (requireBranchAssignment && branches.length !== assignedBranchIds.length) {
    return NextResponse.json({ error: "Una o más sucursales no están disponibles." }, { status: 400 });
  }

  const password = typeof input.password === "string" && input.password !== ""
    ? await bcrypt.hash(input.password, 12)
    : undefined;
  const cleanText = (key: "apellidos" | "ci" | "telefono") => {
    const value = input[key];
    return typeof value === "string" ? value.trim().slice(0, key === "apellidos" ? 150 : 40) || null : null;
  };

  try {
    const user = await prisma.$transaction(
      async (transaction) => {
        if (requireBranchAssignment) {
          await transaction.sucursalUsuario.deleteMany({ where: { usuarioId: id } });
        }
        return transaction.usuario.update({
          where: { id },
          data: {
            nombre: nombre.trim(),
            apellidos: cleanText("apellidos"),
            ci,
            username,
            email,
            telefono: cleanText("telefono"),
            idRol: role.id,
            estado,
            ...(password ? { password } : {}),
            ...(requireBranchAssignment ? {
              sucursales: {
                create: assignedBranchIds.map((sucursalId) => ({
                  sucursal: { connect: { id: sucursalId } },
                })),
              },
            } : {}),
          },
          select: { id: true, nombre: true, username: true, email: true, estado: true },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return NextResponse.json({ user });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "El usuario o correo ya está registrado." }, { status: 409 });
    }
    throw error;
  }
}
