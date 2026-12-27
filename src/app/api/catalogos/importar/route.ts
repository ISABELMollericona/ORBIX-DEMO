import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";
import { conflictMessage, isTransactionConflict, lockByName, runInventoryTransaction } from "@/lib/inventory-transaction";

type CatalogEntity = "categoria" | "subcategoria" | "marca" | "unidad";
type ImportError = { row: number; reason: string };
const maxRows = 500;
const catalogModules = {
  categoria: "catalogo_categorias",
  subcategoria: "catalogo_subcategorias",
  marca: "catalogo_marcas",
  unidad: "sistema_unidades_medida",
} as const;

export async function POST(request: Request) {
  const access = await requirePermission(Object.values(catalogModules), "CREAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El archivo no contiene datos válidos." }, { status: 400 });
  }
  if (
    !isRecord(body) ||
    !isCatalogEntity(body.entity) ||
    !Array.isArray(body.rows) ||
    body.rows.length === 0
  ) {
    return NextResponse.json({ error: "Selecciona un catálogo con filas para importar." }, { status: 400 });
  }
  if (body.rows.length > maxRows) {
    return NextResponse.json({ error: `La importación admite hasta ${maxRows} filas por archivo.` }, { status: 400 });
  }

  const entity = body.entity;
  // El permiso es el del catálogo que se importa, igual que al crear a mano.
  const entityAccess = await requirePermission(catalogModules[entity], "CREAR");
  if ("error" in entityAccess) {
    return NextResponse.json({ error: entityAccess.error }, { status: entityAccess.status });
  }
  if (entity === "unidad") {
    return NextResponse.json({ error: "Las unidades de medida son el catálogo oficial del SIAT y no se pueden modificar." }, { status: 403 });
  }
  const categories =
    entity === "subcategoria"
      ? await prisma.categoria.findMany({
          where: { estado: "ACTIVO" },
          select: { id: true, nombre: true },
        })
      : [];
  const seen = new Set<string>();
  const errors: ImportError[] = [];
  const categoryRows: Prisma.CategoriaCreateManyInput[] = [];
  const subcategoryRows: Prisma.SubcategoriaCreateManyInput[] = [];
  const brandRows: Prisma.MarcaCreateManyInput[] = [];
  const validRows: Array<{ row: number; key: string }> = [];

  body.rows.forEach((value, index) => {
    const sourceRow = isRecord(value) ? getInteger(value.__rowNumber, 1) : null;
    const row = sourceRow === null ? index + 2 : sourceRow;
    if (!isRecord(value)) {
      errors.push({ row, reason: "Fila inválida." });
      return;
    }

    const name = getText(value.nombre);
    if (name.length < 2 || name.length > 100) {
      errors.push({ row, reason: "El nombre es obligatorio y debe tener entre 2 y 100 caracteres." });
      return;
    }
    const description = getOptionalText(value.descripcion, 255);
    if (description === false) {
      errors.push({ row, reason: "La descripción supera los 255 caracteres." });
      return;
    }
    const showInStore = getOptionalBoolean(value.mostrarEnTienda);
    if (showInStore === undefined) {
      errors.push({ row, reason: "Mostrar en tienda debe indicar Sí o No." });
      return;
    }
    const status = getStatus(value.estado);
    if (!status) {
      errors.push({ row, reason: "El estado debe ser ACTIVO o INACTIVO." });
      return;
    }

    let duplicateKey = normalize(name);
    if (entity === "subcategoria") {
      const categoryName = getText(value.categoria);
      const matchedCategories = categories.filter((category) => normalize(category.nombre) === normalize(categoryName));
      if (matchedCategories.length !== 1) {
        errors.push({ row, reason: "La categoría indicada no existe o no está activa." });
        return;
      }
      duplicateKey = `${matchedCategories[0].id}:${duplicateKey}`;
      subcategoryRows.push({
        nombre: name,
        idCategoria: matchedCategories[0].id,
        descripcion: description,
        mostrarEnTienda: showInStore ?? true,
        estado: status,
      });
    } else if (entity === "categoria") {
      categoryRows.push({
        nombre: name,
        descripcion: description,
        mostrarEnTienda: showInStore ?? true,
        estado: status,
      });
    } else if (entity === "marca") {
      brandRows.push({
        nombre: name,
        descripcion: description,
        mostrarEnTienda: showInStore ?? true,
        estado: status,
      });
    }

    if (seen.has(duplicateKey)) {
      errors.push({ row, reason: `El registro "${name}" está repetido en el archivo.` });
      if (entity === "categoria") categoryRows.pop();
      if (entity === "subcategoria") subcategoryRows.pop();
      if (entity === "marca") brandRows.pop();
      return;
    }
    seen.add(duplicateKey);
    validRows.push({ row, key: duplicateKey });
  });

  const invalidRows = errors.length;
  let created = 0;
  try {
    // Una importación a la vez, para que el mismo archivo no cree todo doble.
    created = await runInventoryTransaction(async (transaction) => {
      errors.length = invalidRows;
      await lockByName(transaction, `catalogo:${entity}`);
      const existing = await findExisting(transaction, entity);
      const allowedIndexes: number[] = [];
      validRows.forEach((candidate, index) => {
        if (existing.has(candidate.key)) {
          errors.push({ row: candidate.row, reason: "Ya existe un registro con ese nombre; se omitió." });
        } else {
          allowedIndexes.push(index);
        }
      });
      if (!allowedIndexes.length) return 0;
      if (entity === "categoria") {
        return (await transaction.categoria.createMany({ data: filterByIndexes(categoryRows, allowedIndexes), skipDuplicates: true })).count;
      }
      if (entity === "subcategoria") {
        return (await transaction.subcategoria.createMany({ data: filterByIndexes(subcategoryRows, allowedIndexes), skipDuplicates: true })).count;
      }
      return (await transaction.marca.createMany({ data: filterByIndexes(brandRows, allowedIndexes), skipDuplicates: true })).count;
    }, Prisma.TransactionIsolationLevel.ReadCommitted);
  } catch (error) {
    if (isTransactionConflict(error)) return NextResponse.json({ error: conflictMessage }, { status: 409 });
    throw error;
  }

  return NextResponse.json({
    created,
    skipped: body.rows.length - created,
    errors: errors.slice(0, 100),
    additionalErrors: Math.max(0, errors.length - 100),
  });
}

function filterByIndexes<T>(values: T[], allowedIndexes: number[]): T[] {
  const allowed = new Set(allowedIndexes);
  return values.filter((_, index) => allowed.has(index));
}

async function findExisting(client: Prisma.TransactionClient, entity: CatalogEntity) {
  if (entity === "categoria") {
    const rows = await client.categoria.findMany({ select: { nombre: true } });
    return new Set(rows.map((item) => normalize(item.nombre)));
  }
  if (entity === "subcategoria") {
    const rows = await client.subcategoria.findMany({ select: { nombre: true, idCategoria: true } });
    return new Set(rows.map((item) => `${item.idCategoria}:${normalize(item.nombre)}`));
  }
  const rows = await client.marca.findMany({ select: { nombre: true } });
  return new Set(rows.map((item) => normalize(item.nombre)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCatalogEntity(value: unknown): value is CatalogEntity {
  return value === "categoria" || value === "subcategoria" || value === "marca" || value === "unidad";
}

function getText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function getOptionalText(value: unknown, maxLength: number): string | null | false {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > maxLength) return false;
  return value.trim() || null;
}

function getOptionalBoolean(value: unknown): boolean | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value;
  return undefined;
}

function getStatus(value: unknown): "ACTIVO" | "INACTIVO" | null {
  if (value === undefined || value === null || value === "") return "ACTIVO";
  const normalized = String(value).trim().toUpperCase();
  if (normalized === "ACTIVO" || normalized === "1") return "ACTIVO";
  if (normalized === "INACTIVO" || normalized === "0") return "INACTIVO";
  return null;
}

function getInteger(value: unknown, minimum: number): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= minimum) return value;
  if (typeof value === "string" && /^\d+$/.test(value) && Number.isSafeInteger(Number(value))) {
    const number = Number(value);
    return number >= minimum ? number : null;
  }
  return null;
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("es");
}
