import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";

const documentPatterns: Record<string, RegExp> = {
  CI: /^[0-9]{7,10}$/,
  CEX: /^[A-Za-z0-9-]{3,20}$/,
  NIT: /^[0-9]{9,12}$/,
  PAS: /^[A-Za-z0-9]{5,20}$/,
  OD: /^[A-Z0-9-]{1,15}$/,
};

function isValidDocument(type: string, value: string) {
  const pattern = Object.prototype.hasOwnProperty.call(documentPatterns, type)
    ? documentPatterns[type]
    : undefined;
  return pattern?.test(value) ?? false;
}

export async function GET() {
  const access = await requirePermission("proveedores", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;

  const user = await prisma.usuario.findFirst({
    where: { id: userId, estado: "ACTIVO" },
    select: { id: true },
  });
  if (!user) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const suppliers = await prisma.proveedor.findMany({
    orderBy: [{ estado: "asc" }, { nombreFiscal: "asc" }],
    take: 500,
    select: {
      id: true,
      tipoDocumento: true,
      numeroDocumento: true,
      nombreFiscal: true,
      telefono: true,
      email: true,
      direccion: true,
      contacto: true,
      estado: true,
    },
  });
  return NextResponse.json({ suppliers });
}

export async function POST(request: Request) {
  const access = await requirePermission("proveedores", "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("nombreFiscal" in body)) {
    return NextResponse.json({ error: "Ingresa la razón social del proveedor." }, { status: 400 });
  }
  if (
    !("tipoDocumento" in body) ||
    typeof body.tipoDocumento !== "string" ||
    !Object.prototype.hasOwnProperty.call(documentPatterns, body.tipoDocumento) ||
    !("numeroDocumento" in body) ||
    typeof body.numeroDocumento !== "string" ||
    !isValidDocument(body.tipoDocumento, body.numeroDocumento.trim()) ||
    typeof body.nombreFiscal !== "string" ||
    body.nombreFiscal.trim().length < 2 ||
    body.nombreFiscal.trim().length > 200
  ) {
    return NextResponse.json({ error: "El documento o la razón social no son válidos." }, { status: 400 });
  }

  const optionalText = (key: string, limit: number) => {
    const value = key in body ? body[key as keyof typeof body] : undefined;
    if (value !== undefined && value !== null && typeof value !== "string") return undefined;
    return typeof value === "string" ? value.trim().slice(0, limit) || null : null;
  };
  const telefono = optionalText("telefono", 50);
  const email = optionalText("email", 150);
  const direccion = optionalText("direccion", 300);
  const contacto = optionalText("contacto", 200);
  const estado = "estado" in body ? body.estado : "ACTIVO";
  if (estado !== "ACTIVO" && estado !== "INACTIVO") {
    return NextResponse.json({ error: "El estado del proveedor no es válido." }, { status: 400 });
  }
  if ([telefono, email, direccion, contacto].some((value) => value === undefined)) {
    return NextResponse.json({ error: "Los datos de contacto deben ser texto válido." }, { status: 400 });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "El correo del proveedor no es válido." }, { status: 400 });
  }

  const user = await prisma.usuario.findFirst({
    where: { id: userId, estado: "ACTIVO" },
    select: { id: true },
  });
  if (!user) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const supplier = await prisma.proveedor.create({
    data: {
      nombreFiscal: body.nombreFiscal.trim(),
      tipoDocumento: body.tipoDocumento,
      numeroDocumento: body.numeroDocumento.trim().toUpperCase(),
      telefono,
      email,
      direccion,
      contacto,
      estado,
    },
    select: { id: true, nombreFiscal: true, estado: true },
  });
  return NextResponse.json({ supplier }, { status: 201 });
}

export async function PATCH(request: Request) {
  const access = await requirePermission("proveedores", "EDITAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (
    !body ||
    typeof body !== "object" ||
    !("id" in body) ||
    typeof body.id !== "number" ||
    !Number.isSafeInteger(body.id) ||
    body.id <= 0
  ) {
    return NextResponse.json({ error: "Proveedor inválido." }, { status: 400 });
  }

  if ("operation" in body && body.operation === "estado") {
    if (!("estado" in body) || (body.estado !== "ACTIVO" && body.estado !== "INACTIVO")) {
      return NextResponse.json({ error: "Estado inválido." }, { status: 400 });
    }
    if (body.estado === "INACTIVO") {
      const deleteAccess = await requirePermission("proveedores", "ELIMINAR");
      if ("error" in deleteAccess) {
        return NextResponse.json({ error: deleteAccess.error }, { status: deleteAccess.status });
      }
    }
    const result = await prisma.proveedor.updateMany({
      where: { id: body.id },
      data: { estado: body.estado },
    });
    if (!result.count) return NextResponse.json({ error: "El proveedor no existe." }, { status: 404 });
    return NextResponse.json({ ok: true, id: body.id, estado: body.estado });
  }

  if (
    !("nombreFiscal" in body) ||
    typeof body.nombreFiscal !== "string" ||
    body.nombreFiscal.trim().length < 2 ||
    body.nombreFiscal.trim().length > 200 ||
    !("tipoDocumento" in body) ||
    typeof body.tipoDocumento !== "string" ||
    !Object.prototype.hasOwnProperty.call(documentPatterns, body.tipoDocumento) ||
    !("numeroDocumento" in body) ||
    typeof body.numeroDocumento !== "string" ||
    !isValidDocument(body.tipoDocumento, body.numeroDocumento.trim())
  ) {
    return NextResponse.json({ error: "El documento o la razón social no son válidos." }, { status: 400 });
  }
  const optionalText = (key: string, limit: number) => {
    const value = key in body ? body[key as keyof typeof body] : undefined;
    if (value !== undefined && value !== null && typeof value !== "string") return undefined;
    return typeof value === "string" ? value.trim().slice(0, limit) || null : null;
  };
  const telefono = optionalText("telefono", 50);
  const email = optionalText("email", 150);
  const direccion = optionalText("direccion", 300);
  const contacto = optionalText("contacto", 200);
  const estado = "estado" in body ? body.estado : undefined;
  if (estado !== undefined && estado !== "ACTIVO" && estado !== "INACTIVO") {
    return NextResponse.json({ error: "El estado del proveedor no es válido." }, { status: 400 });
  }
  if ([telefono, email, direccion, contacto].some((value) => value === undefined)) {
    return NextResponse.json({ error: "Los datos de contacto deben ser texto válido." }, { status: 400 });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "El correo del proveedor no es válido." }, { status: 400 });
  }
  try {
    const supplier = await prisma.proveedor.update({
      where: { id: body.id },
      data: {
        nombreFiscal: body.nombreFiscal.trim(),
        tipoDocumento: body.tipoDocumento,
        numeroDocumento: body.numeroDocumento.trim().toUpperCase(),
        telefono,
        email,
        direccion,
        contacto,
        ...(estado ? { estado } : {}),
      },
      select: {
        id: true,
        tipoDocumento: true,
        numeroDocumento: true,
        nombreFiscal: true,
        telefono: true,
        email: true,
        direccion: true,
        contacto: true,
        estado: true,
      },
    });
    return NextResponse.json({ supplier });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return NextResponse.json({ error: "El proveedor no existe." }, { status: 404 });
    }
    throw error;
  }
}
