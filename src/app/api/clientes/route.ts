import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";
import { BusySalesError, runRetryTransaction } from "@/lib/sale-transaction";
import { sinDuplicar } from "@/lib/offline/servidor";

const documentPatterns: Record<string, RegExp> = {
  CI: /^[0-9]{7,10}$/,
  CEX: /^[A-Za-z0-9-]{3,20}$/,
  NIT: /^[0-9]{9,12}$/,
  PAS: /^[A-Za-z0-9]{5,20}$/,
  OD: /^[A-Z0-9-]{1,15}$/,
};

const duplicateDocumentError = "Ya existe un cliente con ese número de documento.";

function isValidDocument(type: string, value: string) {
  const pattern = Object.prototype.hasOwnProperty.call(documentPatterns, type)
    ? documentPatterns[type]
    : undefined;
  return pattern?.test(value) ?? false;
}

export async function GET(request: Request) {
  const access = await requirePermission("clientes", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;
  const user = await prisma.usuario.findFirst({
    where: { id: userId, estado: "ACTIVO" },
    select: { id: true },
  });
  if (!user) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const searchParams = new URL(request.url).searchParams;
  const search = searchParams.get("q")?.trim().slice(0, 100) ?? "";
  const includeInactive = searchParams.get("includeInactive") === "1";
  const column = searchParams.get("column") ?? "";
  const status = searchParams.get("estado") ?? "";
  const searchableColumns: Record<string, Prisma.ClienteWhereInput> = {
    tipoDocumento: { tipoDocumento: { contains: search, mode: "insensitive" } },
    nitCi: { nitCi: { contains: search, mode: "insensitive" } },
    complemento: { complemento: { contains: search, mode: "insensitive" } },
    nombre: { nombre: { contains: search, mode: "insensitive" } },
    telefono: { telefono: { contains: search, mode: "insensitive" } },
    correo: { correo: { contains: search, mode: "insensitive" } },
    estado: { estado: { contains: search, mode: "insensitive" } },
  };
  if (column && !Object.prototype.hasOwnProperty.call(searchableColumns, column)) {
    return NextResponse.json({ error: "La columna de búsqueda no es válida." }, { status: 400 });
  }
  if (status && status !== "ACTIVO" && status !== "INACTIVO") {
    return NextResponse.json({ error: "El estado seleccionado no es válido." }, { status: 400 });
  }
  const searchFilter: Prisma.ClienteWhereInput | undefined = search
    ? column
      ? searchableColumns[column]
      : {
          OR: [
            { tipoDocumento: { contains: search, mode: "insensitive" } },
            { nitCi: { contains: search, mode: "insensitive" } },
            { complemento: { contains: search, mode: "insensitive" } },
            { nombre: { contains: search, mode: "insensitive" } },
            { telefono: { contains: search, mode: "insensitive" } },
            { correo: { contains: search, mode: "insensitive" } },
            { estado: { contains: search, mode: "insensitive" } },
          ],
        }
    : undefined;

  const customers = await prisma.cliente.findMany({
    where: {
      ...(includeInactive ? {} : { estado: "ACTIVO" }),
      ...(status ? { estado: status } : {}),
      ...(searchFilter ?? {}),
    },
    orderBy: { id: "desc" },
    // El archivo lleva todos; la pantalla, hasta 500 (el buscador consulta a todos los clientes).
    take: new URL(request.url).searchParams.get("exportar") === "1" ? undefined : 500,
    select: {
      id: true,
      nombre: true,
      tipoDocumento: true,
      nitCi: true,
      complemento: true,
      correo: true,
      telefono: true,
      direccion: true,
      estado: true,
    },
  });
  return NextResponse.json({ customers });
}

async function registrar(request: Request) {
  const access = await requirePermission("clientes", "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;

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
    !("tipoDocumento" in body) ||
    !("nitCi" in body) ||
    typeof body.nitCi !== "string"
  ) {
    return NextResponse.json({ error: "Ingresa el nombre, tipo y número de documento." }, { status: 400 });
  }
  if (
    typeof body.nombre !== "string" ||
    body.nombre.trim().length < 2 ||
    body.nombre.trim().length > 150 ||
    typeof body.tipoDocumento !== "string" ||
    !Object.prototype.hasOwnProperty.call(documentPatterns, body.tipoDocumento) ||
    body.nitCi.trim().length > 40 ||
    !isValidDocument(body.tipoDocumento, body.nitCi.trim())
  ) {
    return NextResponse.json({ error: "Documento inválido" }, { status: 400 });
  }
  if (
    ("complemento" in body && body.complemento !== null && typeof body.complemento !== "string") ||
    ("correo" in body && body.correo !== null && typeof body.correo !== "string") ||
    ("telefono" in body && body.telefono !== null && typeof body.telefono !== "string") ||
    ("direccion" in body && body.direccion !== null && typeof body.direccion !== "string")
  ) {
    return NextResponse.json({ error: "Los datos de contacto deben ser texto válido." }, { status: 400 });
  }

  const nitCi = body.nitCi.trim().toUpperCase();
  const estado = "estado" in body && body.estado === "INACTIVO" ? "INACTIVO" : "ACTIVO";
  const complemento =
    "complemento" in body && typeof body.complemento === "string"
      ? body.complemento.trim().slice(0, 20) || null
      : null;
  const correo =
    "correo" in body && typeof body.correo === "string"
      ? body.correo.trim().slice(0, 254) || null
      : null;
  const direccion =
    "direccion" in body && typeof body.direccion === "string"
      ? body.direccion.trim().slice(0, 250) || null
      : null;
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
    return NextResponse.json({ error: "El correo del cliente no es válido." }, { status: 400 });
  }

  const user = await prisma.usuario.findFirst({
    where: { id: userId, estado: "ACTIVO" },
    select: { id: true },
  });
  if (!user) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  // En CHAVIX el número de documento es único. Se revisa y se guarda juntos, para que dos
  // registros a la vez no creen el mismo cliente dos veces.
  const data = {
    nombre: body.nombre.trim().toUpperCase(),
    tipoDocumento: body.tipoDocumento,
    nitCi,
    complemento,
    correo,
    telefono:
      "telefono" in body && typeof body.telefono === "string"
        ? body.telefono.trim().slice(0, 40) || null
        : null,
    direccion,
    estado,
  };
  try {
    const customer = await runRetryTransaction(async (transaction) => {
      const duplicate = await transaction.cliente.findFirst({
        where: { nitCi: { equals: nitCi, mode: "insensitive" } },
        select: { id: true },
      });
      if (duplicate) return null;
      return transaction.cliente.create({ data, select: { id: true, nombre: true, tipoDocumento: true, nitCi: true } });
    });
    if (!customer) return NextResponse.json({ error: duplicateDocumentError }, { status: 409 });
    return NextResponse.json({ customer, message: "Cliente registrado correctamente" }, { status: 201 });
  } catch (error) {
    if (error instanceof BusySalesError) return NextResponse.json({ error: error.message }, { status: 409 });
    throw error;
  }
}

export async function PATCH(request: Request) {
  const access = await requirePermission("clientes", "EDITAR");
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
    return NextResponse.json({ error: "Cliente inválido." }, { status: 400 });
  }

  if ("operation" in body && body.operation === "estado") {
    if (!("estado" in body) || (body.estado !== "ACTIVO" && body.estado !== "INACTIVO")) {
      return NextResponse.json({ error: "Estado inválido." }, { status: 400 });
    }
    if (body.estado === "INACTIVO") {
      const deleteAccess = await requirePermission("clientes", "ELIMINAR");
      if ("error" in deleteAccess) {
        return NextResponse.json({ error: deleteAccess.error }, { status: deleteAccess.status });
      }
    }
    const result = await prisma.cliente.updateMany({
      where: { id: body.id },
      data: { estado: body.estado },
    });
    if (!result.count) return NextResponse.json({ error: "El cliente no existe." }, { status: 404 });
    return NextResponse.json({
      ok: true,
      id: body.id,
      estado: body.estado,
      message: body.estado === "ACTIVO" ? "Cliente activado correctamente" : "Cliente desactivado correctamente",
    });
  }

  if (
    !("nombre" in body) ||
    typeof body.nombre !== "string" ||
    body.nombre.trim().length < 2 ||
    body.nombre.trim().length > 150 ||
    !("nitCi" in body) ||
    typeof body.nitCi !== "string" ||
    !("tipoDocumento" in body) ||
    typeof body.tipoDocumento !== "string" ||
    !Object.prototype.hasOwnProperty.call(documentPatterns, body.tipoDocumento) ||
    body.nitCi.trim().length > 40 ||
    !isValidDocument(body.tipoDocumento, body.nitCi.trim())
  ) {
    return NextResponse.json({ error: "Documento inválido" }, { status: 400 });
  }
  const optionalText = (key: string, limit: number) => {
    const value = key in body ? body[key as keyof typeof body] : undefined;
    if (value !== undefined && value !== null && typeof value !== "string") return undefined;
    return typeof value === "string" ? value.trim().slice(0, limit) || null : null;
  };
  const nitCi = optionalText("nitCi", 40)?.toUpperCase();
  const estado = "estado" in body && (body.estado === "ACTIVO" || body.estado === "INACTIVO") ? body.estado : undefined;
  const complemento = optionalText("complemento", 20);
  const correo = optionalText("correo", 254);
  const telefono = optionalText("telefono", 40);
  const direccion = optionalText("direccion", 250);
  if ([nitCi, complemento, correo, telefono, direccion].some((value) => value === undefined)) {
    return NextResponse.json({ error: "Los datos de contacto deben ser texto válido." }, { status: 400 });
  }
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
    return NextResponse.json({ error: "El correo del cliente no es válido." }, { status: 400 });
  }
  if (estado === "INACTIVO") {
    const deleteAccess = await requirePermission("clientes", "ELIMINAR");
    if ("error" in deleteAccess) {
      return NextResponse.json({ error: deleteAccess.error }, { status: deleteAccess.status });
    }
  }
  // Solo se comprueba si cambia el número, para poder editar registros ya duplicados.
  const current = await prisma.cliente.findUnique({ where: { id: body.id }, select: { nitCi: true } });
  if (nitCi && current && current.nitCi?.toLowerCase() !== nitCi.toLowerCase()) {
    const duplicate = await prisma.cliente.findFirst({
      where: { id: { not: body.id }, nitCi: { equals: nitCi, mode: "insensitive" } },
      select: { id: true },
    });
    if (duplicate) return NextResponse.json({ error: duplicateDocumentError }, { status: 409 });
  }
  try {
    const customer = await prisma.cliente.update({
      where: { id: body.id },
      data: {
        nombre: body.nombre.trim().toUpperCase(),
        tipoDocumento: body.tipoDocumento,
        nitCi,
        estado,
        complemento,
        correo,
        telefono,
        ...("direccion" in body ? { direccion } : {}),
      },
      select: {
        id: true,
        nombre: true,
        tipoDocumento: true,
        nitCi: true,
        correo: true,
        telefono: true,
        direccion: true,
        estado: true,
      },
    });
    return NextResponse.json({ customer, message: "Cliente actualizado correctamente" });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return NextResponse.json({ error: "El cliente no existe." }, { status: 404 });
    }
    throw error;
  }
}

export const POST = sinDuplicar(registrar);
