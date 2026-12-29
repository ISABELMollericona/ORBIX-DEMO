import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";
import { conflictMessage, isTransactionConflict, lockByName, runInventoryTransaction } from "@/lib/inventory-transaction";

const maxRows = 500;

export async function POST(request: Request) {
  const access = await requirePermission("productos", "CREAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const user = await prisma.usuario.findFirst({
    where: { id: access.userId, estado: "ACTIVO" },
    select: { id: true },
  });
  if (!user) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El archivo no contiene datos válidos." }, { status: 400 });
  }

  if (!isRecord(body) || !Array.isArray(body.rows) || body.rows.length === 0) {
    return NextResponse.json({ error: "El archivo no contiene filas para importar." }, { status: 400 });
  }
  if (body.rows.length > maxRows) {
    return NextResponse.json({ error: `La importación admite hasta ${maxRows} filas por archivo.` }, { status: 400 });
  }

  const [subcategories, brands, units, categories] = await Promise.all([
    prisma.subcategoria.findMany({
      where: { estado: "ACTIVO", categoria: { estado: "ACTIVO" } },
      select: { id: true, nombre: true, idCategoria: true, categoria: { select: { nombre: true } } },
    }),
    prisma.marca.findMany({
      where: { estado: "ACTIVO" },
      select: { id: true, nombre: true },
    }),
    prisma.unidadMedida.findMany({
      where: { estado: "ACTIVO" },
      select: { id: true, nombre: true },
    }),
    prisma.categoria.findMany({
      where: { estado: "ACTIVO" },
      select: { id: true, nombre: true },
    }),
  ]);
  const errors: Array<{ row: number; reason: string }> = [];
  const seenCodes = new Set<string>();
  const candidates: Array<{ row: number; code: string; data: Prisma.ProductoCreateManyInput }> = [];

  const actividadGeneral = (await prisma.configuracion.findUnique({ where: { clave: "actividad_economica" } }))?.valor || "";
  body.rows.forEach((value, index) => {
    const providedRowNumber = isRecord(value) ? getOptionalInteger(value.__rowNumber, true) : null;
    const rowNumber = typeof providedRowNumber === "number" ? providedRowNumber : index + 2;
    if (!isRecord(value)) {
      errors.push({ row: rowNumber, reason: "Fila inválida." });
      return;
    }

    const code = getText(value.codigo);
    const name = getText(value.nombre);
    const purchasePriceValue = getNumber(value.precioCompra);
    const purchasePrice = purchasePriceValue ?? 0;
    const salePrice = getNumber(value.precioVenta);
    if (!code || code.length > 60 || !name || name.length < 2 || name.length > 180) {
      errors.push({ row: rowNumber, reason: "Código y nombre comercial son obligatorios; revisa sus longitudes." });
      return;
    }
    if (seenCodes.has(code)) {
      errors.push({ row: rowNumber, reason: `El código ${code} está repetido en el archivo.` });
      return;
    }
    seenCodes.add(code);
    if (
      (value.precioCompra !== undefined && value.precioCompra !== null && purchasePriceValue === null) ||
      salePrice === null ||
      salePrice <= 0 ||
      salePrice > 1_000_000 ||
      !hasTwoDecimals(salePrice) ||
      purchasePrice < 0 ||
      purchasePrice > 1_000_000 ||
      !hasTwoDecimals(purchasePrice)
    ) {
      errors.push({ row: rowNumber, reason: "Los precios deben ser válidos y tener como máximo dos decimales." });
      return;
    }

    const margin = purchasePrice > 0
      ? Math.round(((salePrice - purchasePrice) / purchasePrice) * 10000) / 100
      : 0;
    if (margin < 0 || margin > 999.99) {
      errors.push({ row: rowNumber, reason: "El precio de venta no puede ser menor al de compra y el margen debe ser menor a 1000%." });
      return;
    }

    const minStock = getOptionalInteger(value.cantMinInventario);
    const maxStock = getOptionalInteger(value.cantMaxInventario);
    const minOrder = getOptionalInteger(value.cantMinPedido);
    const expiryDays = getOptionalInteger(value.alertaCaducidadDias);
    const sinProductCode = getOptionalInteger(value.codigoProductoSin, true);
    if (
      minStock === false ||
      maxStock === false ||
      minOrder === false ||
      expiryDays === false ||
      sinProductCode === false ||
      (minStock !== null && maxStock !== null && minStock > maxStock)
    ) {
      errors.push({ row: rowNumber, reason: "Revisa los códigos SIN y las cantidades enteras; el mínimo de stock no puede superar el máximo." });
      return;
    }

    const barcode = getOptionalText(value.codigoBarras, 80);
    const genericName = getOptionalText(value.nombreGenerico, 255);
    const presentation = getOptionalText(value.presentacion, 255);
    const activityCode = getOptionalText(value.codigoActividadSin, 60);
    const location = getOptionalText(value.ubicacion, 255);
    if (
      barcode === false ||
      genericName === false ||
      presentation === false ||
      activityCode === false ||
      location === false
    ) {
      errors.push({ row: rowNumber, reason: "Uno de los campos de texto supera la longitud permitida." });
      return;
    }

    const categoryName = getOptionalText(value.categoria, 180);
    const subcategoryName = getOptionalText(value.subcategoria, 180);
    const brandName = getOptionalText(value.marca, 180);
    const unitName = getOptionalText(value.unidadMedida, 180);
    if (
      categoryName === false ||
      subcategoryName === false ||
      brandName === false ||
      unitName === false
    ) {
      errors.push({ row: rowNumber, reason: "El nombre de una categoría, marca o unidad es demasiado largo." });
      return;
    }

    if (
      !isOptionalBoolean(value.granel) ||
      !isOptionalBoolean(value.perecedero) ||
      !isOptionalBoolean(value.controlInventario)
    ) {
      errors.push({ row: rowNumber, reason: "Los campos de control deben contener Sí o No." });
      return;
    }

    const matchedSubcategories = subcategoryName
      ? subcategories.filter((item) =>
          sameName(item.nombre, subcategoryName) &&
          (!categoryName || sameName(item.categoria.nombre, categoryName)),
        )
      : [];
    const matchedCategories = categoryName && !subcategoryName
      ? categories.filter((item) => sameName(item.nombre, categoryName))
      : [];
    const matchedBrands = brandName
      ? brands.filter((item) => sameName(item.nombre, brandName))
      : [];
    const matchedUnits = unitName
      ? units.filter((item) => sameName(item.nombre, unitName))
      : [];
    if (
      (subcategoryName && matchedSubcategories.length !== 1) ||
      (categoryName && !subcategoryName && matchedCategories.length !== 1) ||
      (brandName && matchedBrands.length !== 1) ||
      (unitName && matchedUnits.length !== 1)
    ) {
      errors.push({ row: rowNumber, reason: "No se encontró una categoría, subcategoría, marca o unidad única con ese nombre." });
      return;
    }

    const data: Prisma.ProductoCreateManyInput = {
      codigo: code,
      nombre: name,
      nombreGenerico: genericName,
      presentacion: presentation,
      codigoBarras: barcode,
      ubicacion: location,
      codigoProductoSin: typeof sinProductCode === "number" ? sinProductCode : null,
      codigoActividadSin: activityCode === actividadGeneral ? null : activityCode,
      cantMinInventario: typeof minStock === "number" ? minStock : null,
      cantMaxInventario: typeof maxStock === "number" ? maxStock : null,
      cantMinPedido: typeof minOrder === "number" ? minOrder : null,
      alertaCaducidadDias: typeof expiryDays === "number" ? expiryDays : null,
      precioCompra: new Prisma.Decimal(purchasePrice.toFixed(2)),
      precioVenta: new Prisma.Decimal(salePrice.toFixed(2)),
      margenUtilidad: new Prisma.Decimal(margin.toFixed(2)),
      idSubcategoria: matchedSubcategories[0]?.id ?? null,
      idCategoria: matchedSubcategories[0]?.idCategoria ?? matchedCategories[0]?.id ?? null,
      idMarca: matchedBrands[0]?.id ?? null,
      idUnidadMedida: matchedUnits[0]?.id ?? null,
      granel: getOptionalBoolean(value.granel) ?? false,
      perecedero: getOptionalBoolean(value.perecedero) ?? false,
      controlInventario: getOptionalBoolean(value.controlInventario) ?? true,
      estado: "ACTIVO",
    };
    candidates.push({ row: rowNumber, code, data });
  });

  const codes = candidates.map((candidate) => candidate.code);
  const invalidRows = errors.length;
  let created = 0;
  try {
    // Una importación a la vez: la segunda ya encuentra los productos de la primera.
    created = await runInventoryTransaction(async (transaction) => {
      errors.length = invalidRows;
      await lockByName(transaction, "productos:importar");
      const existing = new Set(
        (await transaction.producto.findMany({
          where: { codigo: { in: codes } },
          select: { codigo: true },
        })).flatMap((product) => product.codigo ? [product.codigo] : []),
      );
      const newProducts = candidates.filter((candidate) => {
        if (!existing.has(candidate.code)) return true;
        errors.push({ row: candidate.row, reason: `El código ${candidate.code} ya existe; se omitió.` });
        return false;
      });
      if (!newProducts.length) return 0;
      const result = await transaction.producto.createMany({
        data: newProducts.map((candidate) => candidate.data),
      });
      return result.count;
    }, Prisma.TransactionIsolationLevel.ReadCommitted);
  } catch (error) {
    if (isTransactionConflict(error)) return NextResponse.json({ error: conflictMessage }, { status: 409 });
    throw error;
  }

  return NextResponse.json({
    created,
    skipped: errors.length,
    errors: errors.slice(0, 100),
    additionalErrors: Math.max(0, errors.length - 100),
    concurrentDuplicates: 0,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function getOptionalText(value: unknown, maxLength: number): string | null | false {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > maxLength) return false;
  return value.trim() || null;
}

function getNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function getOptionalInteger(value: unknown, positive = false): number | null | false {
  if (value === undefined || value === null || value === "") return null;
  const number = getNumber(value);
  if (
    number === null ||
    !Number.isSafeInteger(number) ||
    (positive ? number <= 0 : number < 0) ||
    number > 2_147_483_647
  ) {
    return false;
  }
  return number;
}

function isOptionalBoolean(value: unknown): boolean {
  return value === undefined || value === null || typeof value === "boolean";
}

function getOptionalBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function hasTwoDecimals(value: number): boolean {
  return Math.round(value * 100) / 100 === value;
}

function sameName(left: string, right: string): boolean {
  return normalizeName(left) === normalizeName(right);
}

function normalizeName(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("es");
}
