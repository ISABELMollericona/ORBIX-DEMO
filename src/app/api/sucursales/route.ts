import { NextResponse } from "next/server";
import { runLocked } from "@/lib/admin-lock";
import { getBranchAccess } from "@/lib/branch-access";
import { cashierNames, openCashRegisters } from "@/lib/open-cash";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/require-admin";
import { requirePermission } from "@/lib/require-permission";

const branchesLock = "orbix:sucursales";
const duplicateCodeError = "El código SIN ya está asignado a otra sucursal activa.";

export async function GET() {
  const access = await requirePermission(["configuraciones", "sucursales"], "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const branches = await prisma.sucursal.findMany({
    where: branchAccess.isAdmin ? undefined : { id: { in: branchAccess.branchIds }, estado: 1 },
    orderBy: { nombre: "asc" },
    select: {
      id: true,
      nombre: true,
      tipo: true,
      codigoSin: true,
      municipio: true,
      direccion: true,
      telefono: true,
      estado: true,
      _count: { select: { usuarios: { where: { activo: true, usuario: { estado: "ACTIVO" } } } } },
    },
  });
  return NextResponse.json({
    branches: branches.map(({ _count, ...branch }) => ({ ...branch, usersCount: _count.usuarios })),
    canAdminister: branchAccess.isAdmin,
    accessMode: branchAccess.mode,
  });
}

export async function POST(request: Request) {
  const result = await requireAdmin();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "La base de datos no está configurada." }, { status: 503 });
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
    body.nombre.trim().length > 120
  ) {
    return NextResponse.json({ error: "El nombre debe tener entre 2 y 120 caracteres." }, { status: 400 });
  }
  const branchName = body.nombre.trim();
  const type = "tipo" in body && body.tipo === "ALMACEN" ? "ALMACEN" : "SUCURSAL";
  const codigoSinValue = "codigoSin" in body ? body.codigoSin : undefined;
  const codigoSin =
    type === "ALMACEN" || codigoSinValue === undefined || codigoSinValue === null || codigoSinValue === ""
      ? null
      : typeof codigoSinValue === "number" && Number.isSafeInteger(codigoSinValue) && codigoSinValue >= 0 && codigoSinValue <= 2147483647
        ? codigoSinValue
        : Number.NaN;
  if (Number.isNaN(codigoSin)) {
    return NextResponse.json({ error: "El código SIN debe ser un entero igual o mayor que cero." }, { status: 400 });
  }
  const optionalText = (key: string, limit: number) => {
    const value = key in body ? body[key as keyof typeof body] : undefined;
    return typeof value === "string" ? value.trim().slice(0, limit) || null : null;
  };

  const branch = await runLocked(branchesLock, async (transaction) => {
    if (codigoSin !== null && (await transaction.sucursal.findFirst({ where: { codigoSin, estado: 1 }, select: { id: true } }))) {
      return null;
    }
    const created = await transaction.sucursal.create({
      data: {
        nombre: branchName,
        tipo: type,
        codigoSin,
        municipio: optionalText("municipio", 120),
        direccion: optionalText("direccion", 250),
        telefono: optionalText("telefono", 40),
        estado: 1,
      },
      select: { id: true, nombre: true, tipo: true, codigoSin: true, municipio: true, direccion: true, telefono: true, estado: true },
    });
    await transaction.sucursalUsuario.create({
      data: { usuarioId: result.user.id, sucursalId: created.id },
    });
    return created;
  });
  if (!branch) return NextResponse.json({ error: duplicateCodeError }, { status: 409 });
  return NextResponse.json({ branch }, { status: 201 });
}

export async function PATCH(request: Request) {
  const access = await requireAdmin();
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "La base de datos no está configurada." }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("id" in body) || typeof body.id !== "number" || !Number.isSafeInteger(body.id) || body.id <= 0) {
    return NextResponse.json({ error: "Selecciona una sucursal válida." }, { status: 400 });
  }
  if (
    !("nombre" in body) ||
    typeof body.nombre !== "string" ||
    body.nombre.trim().length < 2 ||
    body.nombre.trim().length > 120 ||
    !("tipo" in body) ||
    (body.tipo !== "SUCURSAL" && body.tipo !== "ALMACEN") ||
    !("estado" in body) ||
    (typeof body.estado !== "boolean" && body.estado !== 0 && body.estado !== 1)
  ) {
    return NextResponse.json({ error: "Revisa nombre, tipo y estado de la sucursal." }, { status: 400 });
  }
  if (body.id === 1 && (body.tipo !== "SUCURSAL" || body.estado === false || body.estado === 0)) {
    return NextResponse.json({ error: "La sucursal principal no se puede convertir en almacén ni desactivar." }, { status: 400 });
  }

  const codigoSinValue = "codigoSin" in body ? body.codigoSin : undefined;
  const codigoSin =
    body.tipo === "ALMACEN" || codigoSinValue === undefined || codigoSinValue === null || codigoSinValue === ""
      ? null
      : typeof codigoSinValue === "number" && Number.isSafeInteger(codigoSinValue) && codigoSinValue >= 0 && codigoSinValue <= 2147483647
        ? codigoSinValue
        : Number.NaN;
  if (Number.isNaN(codigoSin)) {
    return NextResponse.json({ error: "El código SIN debe ser un entero igual o mayor que cero." }, { status: 400 });
  }

  const id = body.id;
  const nombre = body.nombre.trim();
  const tipo = body.tipo;
  const estado = body.estado === true || body.estado === 1 ? 1 : 0;
  const textValue = (key: string, limit: number) => {
    const value = key in body ? body[key as keyof typeof body] : undefined;
    return typeof value === "string" ? value.trim().slice(0, limit) || null : null;
  };
  const data = {
    nombre,
    tipo,
    codigoSin,
    direccion: textValue("direccion", 250),
    telefono: textValue("telefono", 40),
    municipio: textValue("municipio", 120),
    estado,
  };

  const result = await runLocked(branchesLock, async (transaction) => {
    const current = await transaction.sucursal.findUnique({ where: { id }, select: { estado: true, tipo: true } });
    if (!current) return { error: "La sucursal no existe.", status: 404 } as const;
    // Una sucursal inactiva no ocupa su código.
    if (codigoSin !== null && estado === 1) {
      const duplicateCode = await transaction.sucursal.findFirst({
        where: { id: { not: id }, codigoSin, estado: 1 },
        select: { id: true },
      });
      if (duplicateCode) return { error: duplicateCodeError, status: 409 } as const;
    }
    if ((current.estado === 1 && estado === 0) || (current.tipo === "SUCURSAL" && tipo === "ALMACEN")) {
      const registers = await openCashRegisters(transaction, { sucursalId: id });
      if (registers.length) {
        return {
          error: `Hay cajas abiertas en esta sucursal (${cashierNames(registers)}). Deben cerrarlas antes de ${estado === 0 ? "desactivarla" : "convertirla en almacén"}.`,
          status: 409,
        } as const;
      }
    }
    const branch = await transaction.sucursal.update({
      where: { id },
      data,
      select: {
        id: true,
        nombre: true,
        tipo: true,
        codigoSin: true,
        municipio: true,
        direccion: true,
        telefono: true,
        estado: true,
        _count: { select: { usuarios: { where: { activo: true, usuario: { estado: "ACTIVO" } } } } },
      },
    });
    return { branch } as const;
  });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { branch } = result;
  const { _count, ...details } = branch;
  return NextResponse.json({ branch: { ...details, usersCount: _count.usuarios } });
}
