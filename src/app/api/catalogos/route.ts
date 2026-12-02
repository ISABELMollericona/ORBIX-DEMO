import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";

type CatalogEntity = "categoria" | "subcategoria" | "marca" | "unidad";

function isCatalogEntity(value: string | null): value is CatalogEntity {
  return value === "categoria" || value === "subcategoria" || value === "marca" || value === "unidad";
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function nameExists(
  entity: CatalogEntity,
  name: string,
  exceptId?: number,
  categoryId?: number,
) {
  const where = {
    nombre: { equals: name, mode: "insensitive" as const },
    estado: "ACTIVO",
    ...(exceptId ? { id: { not: exceptId } } : {}),
    ...(entity === "subcategoria" && categoryId ? { idCategoria: categoryId } : {}),
  };
  switch (entity) {
    case "categoria":
      return prisma.categoria.findFirst({ where, select: { id: true } });
    case "subcategoria":
      return prisma.subcategoria.findFirst({ where, select: { id: true } });
    case "marca":
      return prisma.marca.findFirst({ where, select: { id: true } });
    case "unidad":
      return prisma.unidadMedida.findFirst({ where, select: { id: true } });
  }
}

export async function GET() {
  const access = await requirePermission("productos", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const [categories, subcategories, brands, units] = await Promise.all([
    prisma.categoria.findMany({ orderBy: { nombre: "asc" } }),
    prisma.subcategoria.findMany({
      orderBy: [{ categoria: { nombre: "asc" } }, { nombre: "asc" }],
      include: { categoria: { select: { id: true, nombre: true } } },
    }),
    prisma.marca.findMany({ orderBy: { nombre: "asc" } }),
    prisma.unidadMedida.findMany({ orderBy: { nombre: "asc" } }),
  ]);
  return NextResponse.json({ categories, subcategories, brands, units });
}

export async function POST(request: Request) {
  const access = await requirePermission("productos", "CREAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!isObject(body) || typeof body.entity !== "string" || !isCatalogEntity(body.entity)) {
    return NextResponse.json({ error: "Tipo de catálogo inválido." }, { status: 400 });
  }
  const entity = body.entity;
  if (
    typeof body.nombre !== "string" ||
    body.nombre.trim().length < 2 ||
    body.nombre.trim().length > 120 ||
    (body.mostrarEnTienda !== undefined && typeof body.mostrarEnTienda !== "boolean") ||
    (body.descripcion !== undefined &&
      body.descripcion !== null &&
      (typeof body.descripcion !== "string" || body.descripcion.trim().length > 500))
  ) {
    return NextResponse.json({ error: "Nombre o descripción inválidos." }, { status: 400 });
  }
  const name = body.nombre.trim();
  const description =
    typeof body.descripcion === "string" ? body.descripcion.trim() || null : null;

  if (entity === "subcategoria") {
    if (
      typeof body.categoriaId !== "number" ||
      !Number.isSafeInteger(body.categoriaId) ||
      body.categoriaId <= 0
    ) {
      return NextResponse.json({ error: "Selecciona una categoría válida." }, { status: 400 });
    }
    const category = await prisma.categoria.findFirst({
      where: { id: body.categoriaId, estado: "ACTIVO" },
      select: { id: true },
    });
    if (!category) {
      return NextResponse.json({ error: "La categoría seleccionada no está activa." }, { status: 400 });
    }
    if (await nameExists(entity, name, undefined, category.id)) {
      return NextResponse.json({ error: "Ya existe esa subcategoría en la categoría seleccionada." }, { status: 409 });
    }
    const subcategory = await prisma.subcategoria.create({
      data: {
        nombre: name,
        descripcion: description,
        mostrarEnTienda: body.mostrarEnTienda ?? true,
        idCategoria: category.id,
      },
    });
    return NextResponse.json({ item: subcategory }, { status: 201 });
  }

  if (await nameExists(entity, name)) {
    return NextResponse.json({ error: "Ya existe un registro activo con ese nombre." }, { status: 409 });
  }
  if (entity === "categoria") {
    const item = await prisma.categoria.create({
      data: {
        nombre: name,
        descripcion: description,
        mostrarEnTienda: body.mostrarEnTienda ?? true,
      },
    });
    return NextResponse.json({ item }, { status: 201 });
  }
  if (entity === "marca") {
    const item = await prisma.marca.create({
      data: {
        nombre: name,
        descripcion: description,
        mostrarEnTienda: body.mostrarEnTienda ?? true,
      },
    });
    return NextResponse.json({ item }, { status: 201 });
  }

  if (
    (body.abreviatura !== undefined &&
      body.abreviatura !== null &&
      (typeof body.abreviatura !== "string" || body.abreviatura.trim().length > 12)) ||
    (body.codigoSiat !== undefined &&
      body.codigoSiat !== null &&
      (typeof body.codigoSiat !== "number" ||
        !Number.isSafeInteger(body.codigoSiat) ||
      body.codigoSiat <= 0 ||
      body.codigoSiat > 2_147_483_647))
  ) {
    return NextResponse.json({ error: "Abreviatura o código SIAT inválidos." }, { status: 400 });
  }
  const item = await prisma.unidadMedida.create({
    data: {
      nombre: name,
      abreviatura: typeof body.abreviatura === "string" ? body.abreviatura.trim() || null : null,
      codigoSiat: typeof body.codigoSiat === "number" ? body.codigoSiat : null,
    },
  });
  return NextResponse.json({ item }, { status: 201 });
}

export async function PATCH(request: Request) {
  const access = await requirePermission("productos", "EDITAR");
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
    !isObject(body) ||
    typeof body.entity !== "string" ||
    !isCatalogEntity(body.entity) ||
    typeof body.id !== "number" ||
    !Number.isSafeInteger(body.id) ||
    body.id <= 0
  ) {
    return NextResponse.json({ error: "Registro de catálogo inválido." }, { status: 400 });
  }
  const entity = body.entity;
  const catalogId = Number(body.id);
  if (body.operation === "estado") {
    if (body.estado !== "ACTIVO" && body.estado !== "INACTIVO") {
      return NextResponse.json({ error: "Estado inválido." }, { status: 400 });
    }
    if (body.estado === "INACTIVO") {
      const deleteAccess = await requirePermission("productos", "ELIMINAR");
      if ("error" in deleteAccess) {
        return NextResponse.json({ error: deleteAccess.error }, { status: deleteAccess.status });
      }
    }
    if (body.estado === "ACTIVO") {
      const current = await findCatalogItem(entity, catalogId);
      if (!current) return NextResponse.json({ error: "El registro no existe." }, { status: 404 });
      const name = current.nombre;
      const categoryId =
        entity === "subcategoria" &&
        "idCategoria" in current &&
        typeof current.idCategoria === "number"
          ? current.idCategoria
          : undefined;
      if (await nameExists(entity, name, catalogId, categoryId)) {
        return NextResponse.json({ error: "Ya existe otro registro activo con ese nombre." }, { status: 409 });
      }
      if (entity === "subcategoria" && categoryId) {
        const category = await prisma.categoria.findFirst({
          where: { id: categoryId, estado: "ACTIVO" },
          select: { id: true },
        });
        if (!category) {
          return NextResponse.json({ error: "Activa la categoría antes de activar la subcategoría." }, { status: 409 });
        }
      }
    }
    const changed = await setCatalogStatus(entity, catalogId, body.estado);
    if (!changed) return NextResponse.json({ error: "El registro no existe." }, { status: 404 });
    return NextResponse.json({ ok: true, id: catalogId, estado: body.estado });
  }

  if (
    typeof body.nombre !== "string" ||
    body.nombre.trim().length < 2 ||
    body.nombre.trim().length > 120 ||
    (body.mostrarEnTienda !== undefined && typeof body.mostrarEnTienda !== "boolean") ||
    (body.descripcion !== undefined &&
      body.descripcion !== null &&
      (typeof body.descripcion !== "string" || body.descripcion.trim().length > 500))
  ) {
    return NextResponse.json({ error: "Nombre o descripción inválidos." }, { status: 400 });
  }
  const name = body.nombre.trim();
  const description =
    typeof body.descripcion === "string" ? body.descripcion.trim() || null : null;

  if (entity === "subcategoria") {
    if (
      typeof body.categoriaId !== "number" ||
      !Number.isSafeInteger(body.categoriaId) ||
      body.categoriaId <= 0
    ) {
      return NextResponse.json({ error: "Selecciona una categoría válida." }, { status: 400 });
    }
    const category = await prisma.categoria.findFirst({
      where: { id: body.categoriaId, estado: "ACTIVO" },
      select: { id: true },
    });
    if (!category) {
      return NextResponse.json({ error: "La categoría seleccionada no está activa." }, { status: 400 });
    }
    if (await nameExists(entity, name, catalogId, category.id)) {
      return NextResponse.json({ error: "Ya existe esa subcategoría en la categoría seleccionada." }, { status: 409 });
    }
    const item = await prisma.subcategoria.update({
      where: { id: catalogId },
      data: {
        nombre: name,
        descripcion: description,
        ...(body.mostrarEnTienda === undefined ? {} : { mostrarEnTienda: body.mostrarEnTienda }),
        idCategoria: category.id,
      },
    });
    return NextResponse.json({ item });
  }

  if (await nameExists(entity, name, catalogId)) {
    return NextResponse.json({ error: "Ya existe otro registro activo con ese nombre." }, { status: 409 });
  }
  if (entity === "categoria") {
    const item = await prisma.categoria.update({
      where: { id: catalogId },
      data: {
        nombre: name,
        descripcion: description,
        ...(body.mostrarEnTienda === undefined ? {} : { mostrarEnTienda: body.mostrarEnTienda }),
      },
    });
    return NextResponse.json({ item });
  }
  if (entity === "marca") {
    const item = await prisma.marca.update({
      where: { id: catalogId },
      data: {
        nombre: name,
        descripcion: description,
        ...(body.mostrarEnTienda === undefined ? {} : { mostrarEnTienda: body.mostrarEnTienda }),
      },
    });
    return NextResponse.json({ item });
  }
  if (
    (body.abreviatura !== undefined &&
      body.abreviatura !== null &&
      (typeof body.abreviatura !== "string" || body.abreviatura.trim().length > 12)) ||
    (body.codigoSiat !== undefined &&
      body.codigoSiat !== null &&
      (typeof body.codigoSiat !== "number" ||
        !Number.isSafeInteger(body.codigoSiat) ||
      body.codigoSiat <= 0 ||
      body.codigoSiat > 2_147_483_647))
  ) {
    return NextResponse.json({ error: "Abreviatura o código SIAT inválidos." }, { status: 400 });
  }
  const item = await prisma.unidadMedida.update({
    where: { id: catalogId },
    data: {
      nombre: name,
      abreviatura: typeof body.abreviatura === "string" ? body.abreviatura.trim() || null : null,
      codigoSiat: typeof body.codigoSiat === "number" ? body.codigoSiat : null,
    },
  });
  return NextResponse.json({ item });
}

export async function DELETE(request: Request) {
  const access = await requirePermission("productos", "ELIMINAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const params = new URL(request.url).searchParams;
  const entityParam = params.get("entity");
  const id = Number(params.get("id"));
  if (!isCatalogEntity(entityParam) || !Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Registro de catálogo inválido." }, { status: 400 });
  }
  const changed = await setCatalogStatus(entityParam, id, "INACTIVO");
  if (!changed) return NextResponse.json({ error: "El registro no existe." }, { status: 404 });
  return NextResponse.json({ ok: true, id, estado: "INACTIVO" });
}

async function findCatalogItem(entity: CatalogEntity, id: number) {
  switch (entity) {
    case "categoria":
      return prisma.categoria.findUnique({ where: { id }, select: { id: true, nombre: true } });
    case "subcategoria":
      return prisma.subcategoria.findUnique({
        where: { id },
        select: { id: true, nombre: true, idCategoria: true },
      });
    case "marca":
      return prisma.marca.findUnique({ where: { id }, select: { id: true, nombre: true } });
    case "unidad":
      return prisma.unidadMedida.findUnique({ where: { id }, select: { id: true, nombre: true } });
  }
}

async function setCatalogStatus(entity: CatalogEntity, id: number, estado: string): Promise<boolean> {
  switch (entity) {
    case "categoria": {
      const result = await prisma.categoria.updateMany({ where: { id }, data: { estado } });
      return result.count > 0;
    }
    case "subcategoria": {
      const result = await prisma.subcategoria.updateMany({ where: { id }, data: { estado } });
      return result.count > 0;
    }
    case "marca": {
      const result = await prisma.marca.updateMany({ where: { id }, data: { estado } });
      return result.count > 0;
    }
    case "unidad": {
      const result = await prisma.unidadMedida.updateMany({ where: { id }, data: { estado } });
      return result.count > 0;
    }
  }
}
