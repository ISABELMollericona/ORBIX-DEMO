import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const access = await requirePermission("productos", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const user = await prisma.usuario.findFirst({
    where: { id: access.userId, estado: "ACTIVO" },
    select: { id: true },
  });
  if (!user) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const subcategories = await prisma.subcategoria.findMany({
    where: { estado: "ACTIVO", categoria: { estado: "ACTIVO" } },
    orderBy: [{ categoria: { nombre: "asc" } }, { nombre: "asc" }],
    select: {
      id: true,
      nombre: true,
      categoria: { select: { nombre: true } },
    },
  });
  return NextResponse.json({ subcategories });
}

export async function POST(request: Request) {
  const access = await requirePermission("productos", "CREAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const { userId } = access;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("nombre" in body) || !("precioVenta" in body)) {
    return NextResponse.json({ error: "Ingresa nombre y precio de venta." }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const {
    nombre,
    precioVenta,
    precioCompra = 0,
    margenUtilidad,
    codigo,
    codigoBarras,
    codigoProductoSin,
    codigoActividadSin,
    cantMinInventario,
    cantMaxInventario,
    cantMinPedido,
    peso,
    volumen,
    temperaturaMinima,
    temperaturaMaxima,
    nombreGenerico,
    presentacion,
    registroSanitario,
    alertaCaducidadDias,
    ubicacion,
    idSubcategoria,
    idMarca,
    idUnidadMedida,
    granel = false,
    controlInventario = true,
    perecedero = false,
    favorito = false,
    soloCompra = false,
    mostrarEnTienda = true,
  } = input;

  if (
    typeof codigo !== "string" ||
    codigo.trim().length < 1 ||
    codigo.trim().length > 60 ||
    typeof nombre !== "string" ||
    nombre.trim().length < 2 ||
    nombre.trim().length > 180 ||
    typeof precioVenta !== "number" ||
    !Number.isFinite(precioVenta) ||
    precioVenta <= 0 ||
    precioVenta > 1_000_000 ||
    Math.round(precioVenta * 100) / 100 !== precioVenta ||
    typeof precioCompra !== "number" ||
    !Number.isFinite(precioCompra) ||
    precioCompra < 0 ||
    precioCompra > 1_000_000 ||
    Math.round(precioCompra * 100) / 100 !== precioCompra ||
    typeof margenUtilidad !== "number" ||
    !Number.isFinite(margenUtilidad) ||
    margenUtilidad < 0 ||
    margenUtilidad > 999.99 ||
    Math.round(margenUtilidad * 100) / 100 !== margenUtilidad ||
    !isOptionalPositiveInteger(codigoProductoSin) ||
    !isOptionalText(codigoActividadSin, 60) ||
    !isOptionalNonNegativeInteger(cantMinInventario) ||
    !isOptionalNonNegativeInteger(cantMaxInventario) ||
    !isOptionalNonNegativeInteger(cantMinPedido) ||
    !isOptionalDecimal(peso, 9_999_999.999, 3) ||
    !isOptionalDecimal(volumen, 9_999_999.999, 3) ||
    !isOptionalDecimal(temperaturaMinima, 999.99, 2, true) ||
    !isOptionalDecimal(temperaturaMaxima, 999.99, 2, true) ||
    typeof granel !== "boolean" ||
    typeof controlInventario !== "boolean" ||
    typeof perecedero !== "boolean" ||
    typeof favorito !== "boolean" ||
    typeof soloCompra !== "boolean" ||
    typeof mostrarEnTienda !== "boolean" ||
    !isOptionalText(nombreGenerico, 255) ||
    !isOptionalText(presentacion, 255) ||
    !isOptionalText(registroSanitario, 255) ||
    !isOptionalText(ubicacion, 255) ||
    !isOptionalNonNegativeInteger(alertaCaducidadDias)
  ) {
    return NextResponse.json({ error: "Datos del producto inválidos." }, { status: 400 });
  }
  if (
    (codigoBarras !== undefined && codigoBarras !== null && typeof codigoBarras !== "string") ||
    (idSubcategoria !== undefined &&
      idSubcategoria !== null &&
      (typeof idSubcategoria !== "number" ||
        !Number.isSafeInteger(idSubcategoria) ||
        idSubcategoria <= 0)) ||
    (idMarca !== undefined &&
      idMarca !== null &&
      (typeof idMarca !== "number" || !Number.isSafeInteger(idMarca) || idMarca <= 0)) ||
    (idUnidadMedida !== undefined &&
      idUnidadMedida !== null &&
      (typeof idUnidadMedida !== "number" ||
        !Number.isSafeInteger(idUnidadMedida) ||
        idUnidadMedida <= 0))
  ) {
    return NextResponse.json({ error: "Código, código de barras o categoría inválidos." }, { status: 400 });
  }

  const productCode = codigo.trim();
  const barcode = typeof codigoBarras === "string" ? codigoBarras.trim() || null : null;
  if (
    (typeof codigo === "string" && codigo.trim().length > 60) ||
    (typeof codigoBarras === "string" && codigoBarras.trim().length > 80)
  ) {
    return NextResponse.json({ error: "El código supera la longitud permitida." }, { status: 400 });
  }

  const user = await prisma.usuario.findFirst({
    where: { id: userId, estado: "ACTIVO" },
    select: { id: true },
  });
  if (!user) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  if (typeof idSubcategoria === "number") {
    const subcategory = await prisma.subcategoria.findFirst({
      where: {
        id: idSubcategoria,
        estado: "ACTIVO",
        categoria: { estado: "ACTIVO" },
      },
      select: { id: true },
    });
    if (!subcategory) {
      return NextResponse.json({ error: "La categoría seleccionada no está disponible." }, { status: 400 });
    }
  }
  const [brand, unit] = await Promise.all([
    typeof idMarca === "number"
      ? prisma.marca.findFirst({ where: { id: idMarca, estado: "ACTIVO" }, select: { id: true } })
      : null,
    typeof idUnidadMedida === "number"
      ? prisma.unidadMedida.findFirst({
          where: { id: idUnidadMedida, estado: "ACTIVO" },
          select: { id: true },
        })
      : null,
  ]);
  if ((typeof idMarca === "number" && !brand) || (typeof idUnidadMedida === "number" && !unit)) {
    return NextResponse.json({ error: "La marca o unidad seleccionada no está disponible." }, { status: 400 });
  }

  try {
    const product = await prisma.producto.create({
      data: {
        nombre: nombre.trim(),
        nombreGenerico: normalizeOptionalText(nombreGenerico),
        presentacion: normalizeOptionalText(presentacion),
        registroSanitario: normalizeOptionalText(registroSanitario),
        alertaCaducidadDias: typeof alertaCaducidadDias === "number" ? alertaCaducidadDias : null,
        ubicacion: normalizeOptionalText(ubicacion),
        codigo: productCode,
        codigoBarras: barcode,
        precioCompra: new Prisma.Decimal(precioCompra.toFixed(2)),
        precioVenta: new Prisma.Decimal(precioVenta.toFixed(2)),
        margenUtilidad: new Prisma.Decimal(margenUtilidad.toFixed(2)),
        codigoProductoSin: typeof codigoProductoSin === "number" ? codigoProductoSin : null,
        codigoActividadSin: normalizeOptionalText(codigoActividadSin),
        cantMinInventario: typeof cantMinInventario === "number" ? cantMinInventario : null,
        cantMaxInventario: typeof cantMaxInventario === "number" ? cantMaxInventario : null,
        cantMinPedido: typeof cantMinPedido === "number" ? cantMinPedido : null,
        idSubcategoria: typeof idSubcategoria === "number" ? idSubcategoria : null,
        idMarca: typeof idMarca === "number" ? idMarca : null,
        idUnidadMedida: typeof idUnidadMedida === "number" ? idUnidadMedida : null,
        granel,
        perecedero,
        controlInventario,
        favorito,
        soloCompra,
        mostrarEnTienda,
        peso: typeof peso === "number" ? new Prisma.Decimal(peso) : null,
        volumen: typeof volumen === "number" ? new Prisma.Decimal(volumen) : null,
        temperaturaMinima:
          typeof temperaturaMinima === "number" ? new Prisma.Decimal(temperaturaMinima) : null,
        temperaturaMaxima:
          typeof temperaturaMaxima === "number" ? new Prisma.Decimal(temperaturaMaxima) : null,
        estado: "ACTIVO",
      },
      select: { id: true, nombre: true },
    });
    return NextResponse.json({ product }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "Ya existe un producto con ese código." }, { status: 409 });
    }
    throw error;
  }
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
    !body ||
    typeof body !== "object" ||
    !("productId" in body) ||
    typeof body.productId !== "number" ||
    !Number.isSafeInteger(body.productId) ||
    body.productId <= 0 ||
    !("nombre" in body) ||
    typeof body.nombre !== "string" ||
    body.nombre.trim().length < 2 ||
    body.nombre.trim().length > 180 ||
    !("precioVenta" in body) ||
    typeof body.precioVenta !== "number" ||
    !Number.isFinite(body.precioVenta) ||
    body.precioVenta <= 0 ||
    body.precioVenta > 1_000_000 ||
    Math.round(body.precioVenta * 100) / 100 !== body.precioVenta ||
    !("precioCompra" in body) ||
    typeof body.precioCompra !== "number" ||
    !Number.isFinite(body.precioCompra) ||
    body.precioCompra < 0 ||
    body.precioCompra > 1_000_000 ||
    Math.round(body.precioCompra * 100) / 100 !== body.precioCompra ||
    !("granel" in body) ||
    typeof body.granel !== "boolean" ||
    !("perecedero" in body) ||
    typeof body.perecedero !== "boolean" ||
    !("controlInventario" in body) ||
    typeof body.controlInventario !== "boolean" ||
    !("codigo" in body) ||
    (body.codigo !== null && typeof body.codigo !== "string") ||
    !("codigoBarras" in body) ||
    (body.codigoBarras !== null && typeof body.codigoBarras !== "string") ||
    !("idSubcategoria" in body) ||
    (body.idSubcategoria !== null &&
      (typeof body.idSubcategoria !== "number" ||
        !Number.isSafeInteger(body.idSubcategoria) ||
        body.idSubcategoria <= 0)) ||
    !("idMarca" in body) ||
    (body.idMarca !== null &&
      (typeof body.idMarca !== "number" ||
        !Number.isSafeInteger(body.idMarca) ||
        body.idMarca <= 0)) ||
    !("idUnidadMedida" in body) ||
    (body.idUnidadMedida !== null &&
      (typeof body.idUnidadMedida !== "number" ||
        !Number.isSafeInteger(body.idUnidadMedida) ||
        body.idUnidadMedida <= 0)) ||
    ("nombreGenerico" in body && !isOptionalText(body.nombreGenerico, 255)) ||
    ("presentacion" in body && !isOptionalText(body.presentacion, 255)) ||
    ("registroSanitario" in body && !isOptionalText(body.registroSanitario, 255)) ||
    ("margenUtilidad" in body && !isOptionalDecimal(body.margenUtilidad, 999.99, 2)) ||
    ("codigoProductoSin" in body && !isOptionalPositiveInteger(body.codigoProductoSin)) ||
    ("codigoActividadSin" in body && !isOptionalText(body.codigoActividadSin, 60)) ||
    ("cantMinInventario" in body && !isOptionalNonNegativeInteger(body.cantMinInventario)) ||
    ("cantMaxInventario" in body && !isOptionalNonNegativeInteger(body.cantMaxInventario)) ||
    ("cantMinPedido" in body && !isOptionalNonNegativeInteger(body.cantMinPedido)) ||
    ("ubicacion" in body && !isOptionalText(body.ubicacion, 255)) ||
    ("alertaCaducidadDias" in body && !isOptionalNonNegativeInteger(body.alertaCaducidadDias))
  ) {
    return NextResponse.json({ error: "Revisa los datos del producto." }, { status: 400 });
  }
  if (
    "cantMinInventario" in body &&
    "cantMaxInventario" in body &&
    typeof body.cantMinInventario === "number" &&
    typeof body.cantMaxInventario === "number" &&
    body.cantMinInventario > body.cantMaxInventario
  ) {
    return NextResponse.json({ error: "El stock mínimo no puede superar el stock máximo." }, { status: 400 });
  }
  if (
    (typeof body.codigo === "string" && body.codigo.trim().length > 60) ||
    (typeof body.codigoBarras === "string" && body.codigoBarras.trim().length > 80)
  ) {
    return NextResponse.json({ error: "El código supera la longitud permitida." }, { status: 400 });
  }

  const product = await prisma.producto.findFirst({
    where: { id: body.productId },
    select: {
      id: true,
      granel: true,
      controlInventario: true,
      idSubcategoria: true,
      idMarca: true,
      idUnidadMedida: true,
    },
  });
  if (!product) {
    return NextResponse.json({ error: "El producto no existe." }, { status: 404 });
  }

  if (body.idSubcategoria !== null) {
    const subcategory = await prisma.subcategoria.findUnique({
      where: { id: body.idSubcategoria },
      select: { id: true, estado: true, categoria: { select: { estado: true } } },
    });
    const isCurrentSelection = body.idSubcategoria === product.idSubcategoria;
    if (
      !subcategory ||
      (!isCurrentSelection &&
        (subcategory.estado !== "ACTIVO" || subcategory.categoria.estado !== "ACTIVO"))
    ) {
      return NextResponse.json({ error: "La categoría seleccionada no está disponible." }, { status: 400 });
    }
  }
  const [brand, unit] = await Promise.all([
    body.idMarca === null || body.idMarca === product.idMarca
      ? null
      : prisma.marca.findFirst({
          where: { id: body.idMarca, estado: "ACTIVO" },
          select: { id: true },
        }),
    body.idUnidadMedida === null || body.idUnidadMedida === product.idUnidadMedida
      ? null
      : prisma.unidadMedida.findFirst({
          where: { id: body.idUnidadMedida, estado: "ACTIVO" },
          select: { id: true },
        }),
  ]);
  if (
    (body.idMarca !== null && body.idMarca !== product.idMarca && !brand) ||
    (body.idUnidadMedida !== null && body.idUnidadMedida !== product.idUnidadMedida && !unit)
  ) {
    return NextResponse.json({ error: "La marca o unidad seleccionada no está disponible." }, { status: 400 });
  }

  if (body.granel !== product.granel || body.controlInventario !== product.controlInventario) {
    const [stockCount, saleLineCount, purchaseLineCount, movementCount] = await Promise.all([
      prisma.stock.count({ where: { idProducto: product.id } }),
      prisma.detalleFactura.count({ where: { idProducto: product.id } }),
      prisma.detalleCompra.count({ where: { idProducto: product.id } }),
      prisma.movimientoInventario.count({ where: { idProducto: product.id } }),
    ]);
    if (stockCount || saleLineCount || purchaseLineCount || movementCount) {
      return NextResponse.json({
        error: "No se puede cambiar el tipo de venta o control de inventario después de registrar movimientos.",
      }, { status: 409 });
    }
  }

  try {
    const updated = await prisma.producto.update({
      where: { id: product.id },
      data: {
        nombre: body.nombre.trim(),
        ...("nombreGenerico" in body
          ? { nombreGenerico: normalizeOptionalText(body.nombreGenerico) }
          : {}),
        ...("presentacion" in body
          ? { presentacion: normalizeOptionalText(body.presentacion) }
          : {}),
        ...("registroSanitario" in body
          ? { registroSanitario: normalizeOptionalText(body.registroSanitario) }
          : {}),
        ...("margenUtilidad" in body
          ? {
              margenUtilidad:
                typeof body.margenUtilidad === "number"
                  ? new Prisma.Decimal(body.margenUtilidad.toFixed(2))
                  : null,
            }
          : {}),
        ...("codigoProductoSin" in body
          ? {
              codigoProductoSin:
                typeof body.codigoProductoSin === "number" ? body.codigoProductoSin : null,
            }
          : {}),
        ...("codigoActividadSin" in body
          ? { codigoActividadSin: normalizeOptionalText(body.codigoActividadSin) }
          : {}),
        ...("cantMinInventario" in body
          ? {
              cantMinInventario:
                typeof body.cantMinInventario === "number" ? body.cantMinInventario : null,
            }
          : {}),
        ...("cantMaxInventario" in body
          ? {
              cantMaxInventario:
                typeof body.cantMaxInventario === "number" ? body.cantMaxInventario : null,
            }
          : {}),
        ...("cantMinPedido" in body
          ? { cantMinPedido: typeof body.cantMinPedido === "number" ? body.cantMinPedido : null }
          : {}),
        ...("alertaCaducidadDias" in body
          ? {
              alertaCaducidadDias:
                typeof body.alertaCaducidadDias === "number" ? body.alertaCaducidadDias : null,
            }
          : {}),
        ...("ubicacion" in body ? { ubicacion: normalizeOptionalText(body.ubicacion) } : {}),
        codigo: typeof body.codigo === "string" ? body.codigo.trim() || null : null,
        codigoBarras: typeof body.codigoBarras === "string" ? body.codigoBarras.trim() || null : null,
        precioCompra: new Prisma.Decimal(body.precioCompra.toFixed(2)),
        precioVenta: new Prisma.Decimal(body.precioVenta.toFixed(2)),
        idSubcategoria: body.idSubcategoria,
        idMarca: body.idMarca,
        idUnidadMedida: body.idUnidadMedida,
        granel: body.granel,
        perecedero: body.perecedero,
        controlInventario: body.controlInventario,
      },
      select: { id: true, nombre: true },
    });
    return NextResponse.json({ product: updated });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "Ya existe un producto con ese código." }, { status: 409 });
    }
    throw error;
  }
}

export async function DELETE(request: Request) {
  const access = await requirePermission("productos", "ELIMINAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const productId = Number(new URL(request.url).searchParams.get("productId"));
  if (!Number.isSafeInteger(productId) || productId <= 0) {
    return NextResponse.json({ error: "El producto seleccionado no es válido." }, { status: 400 });
  }
  const updated = await prisma.producto.updateMany({
    where: { id: productId, estado: "ACTIVO" },
    data: { estado: "INACTIVO" },
  });
  if (!updated.count) {
    return NextResponse.json({ error: "El producto no existe o ya está inactivo." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, productId });
}

function isOptionalText(value: unknown, maxLength: number): value is string | null | undefined {
  return value === undefined || value === null || (typeof value === "string" && value.trim().length <= maxLength);
}

function isOptionalNonNegativeInteger(value: unknown): value is number | null | undefined {
  return value === undefined || value === null || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 2_147_483_647);
}

function isOptionalPositiveInteger(value: unknown): value is number | null | undefined {
  return value === undefined || value === null || (typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 2_147_483_647);
}

function isOptionalDecimal(
  value: unknown,
  maxAbsoluteValue: number,
  decimalPlaces: number,
  allowNegative = false,
): value is number | null | undefined {
  if (value === undefined || value === null) return true;
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  if (Math.abs(value) > maxAbsoluteValue || (!allowNegative && value < 0)) return false;
  const scale = 10 ** decimalPlaces;
  return Math.round(value * scale) / scale === value;
}

function normalizeOptionalText(value: unknown) {
  return typeof value === "string" ? value.trim() || null : null;
}
