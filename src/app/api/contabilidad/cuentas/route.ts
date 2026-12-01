import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const accountTypes = ["ACTIVO", "PASIVO", "PATRIMONIO", "INGRESO", "GASTO"] as const;
type AccountType = (typeof accountTypes)[number];

function isAccountType(value: unknown): value is AccountType {
  return typeof value === "string" && accountTypes.some((type) => type === value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function GET() {
  const access = await requirePermission("finanzas", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const accounts = await prisma.planCuenta.findMany({
    orderBy: [{ codigo: "asc" }],
    select: {
      id: true,
      codigo: true,
      nombre: true,
      tipo: true,
      naturaleza: true,
      nivel: true,
      idPadre: true,
      esDetalle: true,
      estado: true,
      padre: { select: { codigo: true, nombre: true } },
      _count: { select: { detallesAsiento: true, hijos: true } },
    },
  });
  return NextResponse.json({ accounts });
}

export async function POST(request: Request) {
  const access = await requirePermission("finanzas", "CREAR");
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
    !("codigo" in body) ||
    typeof body.codigo !== "string" ||
    body.codigo.trim().length < 1 ||
    body.codigo.trim().length > 40 ||
    !("nombre" in body) ||
    typeof body.nombre !== "string" ||
    body.nombre.trim().length < 2 ||
    body.nombre.trim().length > 180 ||
    !("tipo" in body) ||
    !isAccountType(body.tipo) ||
    !("esDetalle" in body) ||
    typeof body.esDetalle !== "boolean" ||
    !("idPadre" in body) ||
    (body.idPadre !== null &&
      (typeof body.idPadre !== "number" ||
        !Number.isSafeInteger(body.idPadre) ||
        body.idPadre <= 0))
  ) {
    return NextResponse.json({ error: "Código, nombre, tipo y jerarquía son obligatorios." }, { status: 400 });
  }

  const type = body.tipo;
  const nature = type === "ACTIVO" || type === "GASTO" ? "DEUDORA" : "ACREEDORA";
  let level = 1;
  if (body.idPadre !== null) {
    const parent = await prisma.planCuenta.findFirst({
      where: { id: body.idPadre, estado: "ACTIVO" },
      select: { tipo: true, naturaleza: true, nivel: true, esDetalle: true },
    });
    if (!parent || parent.esDetalle) {
      return NextResponse.json({ error: "La cuenta padre no existe o no admite cuentas hijas." }, { status: 400 });
    }
    if (parent.tipo !== type || parent.naturaleza !== nature) {
      return NextResponse.json({ error: "La cuenta hija debe conservar el tipo y naturaleza de su cuenta padre." }, { status: 400 });
    }
    level = parent.nivel + 1;
    if (level > 8) return NextResponse.json({ error: "La jerarquía contable no puede superar ocho niveles." }, { status: 400 });
  }

  try {
    const account = await prisma.planCuenta.create({
      data: {
        codigo: body.codigo.trim(),
        nombre: body.nombre.trim(),
        tipo: type,
        naturaleza: nature,
        nivel: level,
        idPadre: body.idPadre,
        esDetalle: body.esDetalle,
      },
      select: { id: true, codigo: true, nombre: true },
    });
    return NextResponse.json({ account }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "Ese código contable ya está registrado." }, { status: 409 });
    }
    throw error;
  }
}

export async function PATCH(request: Request) {
  const access = await requirePermission("finanzas", "EDITAR");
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
    !isRecord(body) ||
    typeof body.id !== "number" ||
    !Number.isSafeInteger(body.id) ||
    body.id <= 0
  ) {
    return NextResponse.json({ error: "Cuenta contable inválida." }, { status: 400 });
  }
  const accountId = body.id;

  if (body.operation === "estado") {
    if (body.estado !== "ACTIVO" && body.estado !== "INACTIVO") {
      return NextResponse.json({ error: "Estado inválido." }, { status: 400 });
    }
    if (body.estado === "INACTIVO") {
      const deleteAccess = await requirePermission("finanzas", "ELIMINAR");
      if ("error" in deleteAccess) {
        return NextResponse.json({ error: deleteAccess.error }, { status: deleteAccess.status });
      }
      const activeChildren = await prisma.planCuenta.count({
        where: { idPadre: accountId, estado: "ACTIVO" },
      });
      if (activeChildren) {
        return NextResponse.json({ error: "Desactiva primero las cuentas hijas activas." }, { status: 409 });
      }
    }
    const result = await prisma.planCuenta.updateMany({
      where: { id: accountId },
      data: { estado: body.estado },
    });
    if (!result.count) return NextResponse.json({ error: "La cuenta no existe." }, { status: 404 });
    return NextResponse.json({ ok: true, id: accountId, estado: body.estado });
  }

  if (
    typeof body.codigo !== "string" ||
    body.codigo.trim().length < 1 ||
    body.codigo.trim().length > 40 ||
    typeof body.nombre !== "string" ||
    body.nombre.trim().length < 2 ||
    body.nombre.trim().length > 180
  ) {
    return NextResponse.json({ error: "Código o nombre inválidos." }, { status: 400 });
  }
  try {
    const account = await prisma.planCuenta.update({
      where: { id: accountId },
      data: { codigo: body.codigo.trim(), nombre: body.nombre.trim() },
      select: { id: true, codigo: true, nombre: true },
    });
    return NextResponse.json({ account });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "Ese código contable ya está registrado." }, { status: 409 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return NextResponse.json({ error: "La cuenta contable no existe." }, { status: 404 });
    }
    throw error;
  }
}
