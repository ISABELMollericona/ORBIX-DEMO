import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";
import { conflictMessage, isTransactionConflict, lockByName, runInventoryTransaction } from "@/lib/inventory-transaction";
import { sinDuplicar } from "@/lib/offline/servidor";

type CatalogEntity = "categoria" | "subcategoria" | "marca" | "unidad";

function isCatalogEntity(value: string | null): value is CatalogEntity {
  return value === "categoria" || value === "subcategoria" || value === "marca" || value === "unidad";
}

const catalogModules = {
  categoria: "catalogo_categorias",
  subcategoria: "catalogo_subcategorias",
  marca: "catalogo_marcas",
  unidad: "sistema_unidades_medida",
} as const;
const allCatalogModules = Object.values(catalogModules);
// En CHAVIX, marcas y categorías se desactivan con "eliminar"; subcategorías y unidades con "estado".
const removeAction = (entity: CatalogEntity) =>
  entity === "marca" || entity === "categoria" ? "ELIMINAR" : "ESTADO";

// Las unidades de medida son el catálogo oficial del SIAT: solo lectura, como en CHAVIX.
const unitsReadOnly = () =>
  NextResponse.json({ error: "Las unidades de medida son el catálogo oficial del SIAT y no se pueden modificar." }, { status: 403 });

const duplicateMessages = {
  categoria: "Ya existe una categoría con ese nombre",
  subcategoria: "Ya existe una subcategoría con ese nombre en esta categoría",
  marca: "Ya existe una marca con ese nombre",
  unidad: "Ya existe una unidad con ese nombre",
} as const;

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function nameExists(
  entity: CatalogEntity,
  name: string,
  exceptId?: number,
  categoryId?: number,
  client: Prisma.TransactionClient = prisma,
) {
  const where = {
    // CHAVIX cuenta también los registros inactivos.
    nombre: { equals: name, mode: "insensitive" as const },
    ...(exceptId ? { id: { not: exceptId } } : {}),
    ...(entity === "subcategoria" && categoryId ? { idCategoria: categoryId } : {}),
  };
  switch (entity) {
    case "categoria":
      return client.categoria.findFirst({ where, select: { id: true } });
    case "subcategoria":
      return client.subcategoria.findFirst({ where, select: { id: true } });
    case "marca":
      return client.marca.findFirst({ where, select: { id: true } });
    case "unidad":
      return client.unidadMedida.findFirst({ where, select: { id: true } });
  }
}

export async function GET() {
  const access = await requirePermission(["productos", ...allCatalogModules], "VER");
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

async function registrar(request: Request) {
  const access = await requirePermission(allCatalogModules, "CREAR");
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
  if (entity === "unidad") return unitsReadOnly();
  const entityAccess = await requirePermission(catalogModules[entity], "CREAR");
  if ("error" in entityAccess) {
    return NextResponse.json({ error: entityAccess.error }, { status: entityAccess.status });
  }
  const fields = readFields(body);
  if (!fields) return NextResponse.json({ error: "Nombre o descripción inválidos." }, { status: 400 });
  const data = {
    nombre: fields.nombre,
    descripcion: fields.descripcion,
    mostrarEnTienda: fields.mostrarEnTienda ?? true,
    estado: fields.estado ?? "ACTIVO",
  };

  if (entity === "subcategoria") {
    if (typeof body.categoriaId !== "number" || !Number.isSafeInteger(body.categoriaId) || body.categoriaId <= 0) {
      return NextResponse.json({ error: "Debes seleccionar la categoría de la subcategoría." }, { status: 400 });
    }
    const category = await prisma.categoria.findFirst({
      where: { id: body.categoriaId, estado: "ACTIVO" },
      select: { id: true },
    });
    if (!category) {
      return NextResponse.json({ error: "La categoría seleccionada no existe o está inactiva." }, { status: 400 });
    }
    return createOnce(entity, data.nombre, category.id, (transaction) =>
      transaction.subcategoria.create({ data: { ...data, idCategoria: category.id } }));
  }

  return createOnce(entity, data.nombre, undefined, (transaction) =>
    entity === "categoria" ? transaction.categoria.create({ data }) : transaction.marca.create({ data }));
}

/** Revisa el nombre y crea de a una persona por vez, para que no entre dos veces. */
async function createOnce(
  entity: CatalogEntity,
  name: string,
  categoryId: number | undefined,
  create: (transaction: Prisma.TransactionClient) => Promise<unknown>,
) {
  try {
    const item = await runInventoryTransaction(async (transaction) => {
      await lockByName(transaction, `catalogo:${entity}`);
      if (await nameExists(entity, name, undefined, categoryId, transaction)) return null;
      return create(transaction);
    }, Prisma.TransactionIsolationLevel.ReadCommitted);
    if (!item) return NextResponse.json({ error: duplicateMessages[entity] }, { status: 409 });
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    if (isTransactionConflict(error)) return NextResponse.json({ error: conflictMessage }, { status: 409 });
    throw error;
  }
}

export async function PATCH(request: Request) {
  const access = await requirePermission(allCatalogModules, "EDITAR");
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
  if (entity === "unidad") return unitsReadOnly();
  const catalogId = Number(body.id);
  if (body.operation !== "estado") {
    const entityAccess = await requirePermission(catalogModules[entity], "EDITAR");
    if ("error" in entityAccess) {
      return NextResponse.json({ error: entityAccess.error }, { status: entityAccess.status });
    }
  }
  if (body.operation === "estado") {
    if (body.estado !== "ACTIVO" && body.estado !== "INACTIVO") {
      return NextResponse.json({ error: "Estado inválido." }, { status: 400 });
    }
    if (body.estado === "INACTIVO") {
      const deleteAccess = await requirePermission(catalogModules[entity], removeAction(entity));
      if ("error" in deleteAccess) {
        return NextResponse.json({ error: deleteAccess.error }, { status: deleteAccess.status });
      }
    }
    if (body.estado === "ACTIVO") {
      const current = await findCatalogItem(entity, catalogId);
      if (!current) return NextResponse.json({ error: "El registro no existe." }, { status: 404 });
      const categoryId =
        entity === "subcategoria" &&
        "idCategoria" in current &&
        typeof current.idCategoria === "number"
          ? current.idCategoria
          : undefined;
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

  const fields = readFields(body);
  if (!fields) return NextResponse.json({ error: "Nombre o descripción inválidos." }, { status: 400 });
  const data = {
    nombre: fields.nombre,
    descripcion: fields.descripcion,
    ...(fields.mostrarEnTienda === undefined ? {} : { mostrarEnTienda: fields.mostrarEnTienda }),
    ...(fields.estado === undefined ? {} : { estado: fields.estado }),
  };

  if (entity === "subcategoria") {
    if (typeof body.categoriaId !== "number" || !Number.isSafeInteger(body.categoriaId) || body.categoriaId <= 0) {
      return NextResponse.json({ error: "Debes seleccionar la categoría de la subcategoría." }, { status: 400 });
    }
    const current = await prisma.subcategoria.findUnique({ where: { id: catalogId }, select: { idCategoria: true } });
    if (!current) return NextResponse.json({ error: "El registro no existe." }, { status: 404 });
    // Se puede conservar la categoría actual aunque esté inactiva; una nueva debe estar activa.
    const category = await prisma.categoria.findFirst({
      where: { id: body.categoriaId, ...(body.categoriaId === current.idCategoria ? {} : { estado: "ACTIVO" }) },
      select: { id: true },
    });
    if (!category) {
      return NextResponse.json({ error: "La categoría seleccionada no existe o está inactiva." }, { status: 400 });
    }
    if (await nameExists(entity, data.nombre, catalogId, category.id)) {
      return NextResponse.json({ error: duplicateMessages[entity] }, { status: 409 });
    }
    const item = await prisma.subcategoria.update({ where: { id: catalogId }, data: { ...data, idCategoria: category.id } });
    return NextResponse.json({ item });
  }

  if (await nameExists(entity, data.nombre, catalogId)) {
    return NextResponse.json({ error: duplicateMessages[entity] }, { status: 409 });
  }
  const item = entity === "categoria"
    ? await prisma.categoria.update({ where: { id: catalogId }, data })
    : await prisma.marca.update({ where: { id: catalogId }, data });
  return NextResponse.json({ item });
}

function readFields(body: Record<string, unknown>) {
  const { nombre, descripcion, mostrarEnTienda, estado } = body;
  if (
    typeof nombre !== "string" ||
    !nombre.trim() ||
    nombre.trim().length > 100 ||
    (mostrarEnTienda !== undefined && typeof mostrarEnTienda !== "boolean") ||
    (estado !== undefined && estado !== "ACTIVO" && estado !== "INACTIVO") ||
    (descripcion !== undefined && descripcion !== null && (typeof descripcion !== "string" || descripcion.trim().length > 255))
  ) {
    return null;
  }
  return {
    nombre: nombre.trim(),
    descripcion: typeof descripcion === "string" ? descripcion.trim() || null : null,
    mostrarEnTienda,
    estado: estado as "ACTIVO" | "INACTIVO" | undefined,
  };
}

export async function DELETE(request: Request) {
  const params = new URL(request.url).searchParams;
  const entityParam = params.get("entity");
  const id = Number(params.get("id"));
  if (!isCatalogEntity(entityParam) || !Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Registro de catálogo inválido." }, { status: 400 });
  }
  if (entityParam === "unidad") return unitsReadOnly();
  const access = await requirePermission(catalogModules[entityParam], removeAction(entityParam));
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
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

export const POST = sinDuplicar(registrar);
