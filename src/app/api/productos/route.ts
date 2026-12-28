import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";
import { sinDuplicar } from "@/lib/offline/servidor";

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

async function registrar(request: Request) {
  const access = await requirePermission("productos", "CREAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const input = await readBody(request);
  if (!input) return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });

  const parsed = await parseProduct(input, null);
  if (parsed.errors) {
    return NextResponse.json({ error: parsed.errors[0], errors: parsed.errors }, { status: 422 });
  }
  const product = await prisma.producto.create({
    data: { ...parsed.data, estado: "ACTIVO" },
    select: { id: true, nombre: true },
  });
  return NextResponse.json({ product }, { status: 201 });
}

export async function PATCH(request: Request) {
  const access = await requirePermission("productos", "EDITAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const input = await readBody(request);
  if (!input || !Number.isSafeInteger(input.productId)) {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  const current = await prisma.producto.findUnique({
    where: { id: input.productId as number },
    select: {
      id: true, codigo: true, codigoBarras: true, controlInventario: true, idSubcategoria: true, idCategoria: true,
      idMarca: true, idUnidadMedida: true, codigoProductoSin: true, codigoActividadSin: true,
    },
  });
  if (!current) return NextResponse.json({ error: "El producto no existe." }, { status: 404 });

  const parsed = await parseProduct(input, current);
  if (parsed.errors) {
    return NextResponse.json({ error: parsed.errors[0], errors: parsed.errors }, { status: 422 });
  }

  if (parsed.data.controlInventario !== current.controlInventario) {
    const [stockCount, saleLineCount, purchaseLineCount, movementCount] = await Promise.all([
      prisma.stock.count({ where: { idProducto: current.id } }),
      prisma.detalleFactura.count({ where: { idProducto: current.id } }),
      prisma.detalleCompra.count({ where: { idProducto: current.id } }),
      prisma.movimientoInventario.count({ where: { idProducto: current.id } }),
    ]);
    if (stockCount || saleLineCount || purchaseLineCount || movementCount) {
      return NextResponse.json({
        error: "No se puede cambiar el control de inventario después de registrar movimientos.",
      }, { status: 409 });
    }
  }

  // Solo se guarda si nadie cambió la ficha desde que se abrió (p. ej. el precio).
  const version = typeof input.updatedAt === "string" ? new Date(input.updatedAt) : null;
  const changed = version && !Number.isNaN(version.getTime())
    // Los datos que el formulario no muestra (granel, ubicación, peso…) se conservan.
    ? await prisma.producto.updateMany({ where: { id: current.id, updatedAt: version }, data: parsed.data })
    : { count: 0 };
  if (changed.count !== 1) {
    return NextResponse.json({ error: "Otra persona modificó este producto mientras lo editabas. Cierra la ventana y vuelve a abrirlo para ver los datos actuales." }, { status: 409 });
  }
  return NextResponse.json({ product: { id: current.id, nombre: parsed.data.nombre } });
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

async function readBody(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}

type CurrentProduct = {
  codigo: string | null;
  codigoBarras: string | null;
  idSubcategoria: number | null;
  idCategoria: number | null;
  idMarca: number | null;
  idUnidadMedida: number | null;
  codigoProductoSin: number | null;
  codigoActividadSin: string | null;
};

async function parseProduct(input: Record<string, unknown>, current: CurrentProduct | null) {
  const errors: string[] = [];
  const text = (key: string) => (typeof input[key] === "string" ? (input[key] as string).trim() : "");

  const codigo = text("codigo");
  const codigoBarras = text("codigoBarras");
  const nombre = text("nombre");
  if (!codigo) errors.push("El campo 'Código' es obligatorio");
  else if (codigo.length > 25 && codigo !== current?.codigo) errors.push("El código no puede tener más de 25 caracteres.");
  if (codigoBarras.length > 45 && codigoBarras !== current?.codigoBarras) errors.push("El código de barras no puede tener más de 45 caracteres.");
  if (!nombre) errors.push("El campo 'Nombre Comercial' es obligatorio");
  if ([nombre, text("nombreGenerico"), text("presentacion")].some((value) => value.length > 255)) {
    errors.push("Los textos no pueden tener más de 255 caracteres.");
  }

  const price = (key: string, label: string, negative: string, max: number) => {
    const value = input[key];
    if (typeof value !== "number" || !Number.isFinite(value)) errors.push(`El campo '${label}' es obligatorio`);
    else if (value < 0) errors.push(negative);
    else if (value > max) errors.push(`${label}: el máximo es ${max}.`);
    else return new Prisma.Decimal(value.toFixed(2));
    return new Prisma.Decimal(0);
  };
  const precioCompra = price("precioCompra", "Precio de Compra", "El precio de compra no puede ser negativo.", 99_999_999.99);
  const margenUtilidad = price("margenUtilidad", "Margen de Utilidad", "El margen de utilidad no puede ser negativo.", 999.99);
  const precioVenta = price("precioVenta", "Precio de Venta", "El precio de venta no puede ser negativo.", 99_999_999.99);

  const integer = (key: string, label: string) => {
    const value = input[key];
    if (value === null || value === undefined) return null;
    if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 2_147_483_647) return value;
    errors.push(`${label} debe ser un número entero no negativo.`);
    return null;
  };
  const cantMinInventario = integer("cantMinInventario", "El stock mínimo");
  const cantMaxInventario = integer("cantMaxInventario", "El stock máximo");
  const tiempoSinMovimiento = integer("tiempoSinMovimiento", "El tiempo sin movimiento");
  const alertaCaducidadDias = integer("alertaCaducidadDias", "La alerta de caducidad");
  if (cantMinInventario !== null && cantMaxInventario !== null && cantMinInventario > cantMaxInventario) {
    errors.push("El stock mínimo no puede ser mayor que el stock máximo.");
  }

  const id = (key: string) => {
    const value = input[key];
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 2_147_483_647 ? value : null;
  };
  const idMarca = id("idMarca");
  const idSubcategoria = id("idSubcategoria");
  const idUnidadMedida = id("idUnidadMedida");
  const idCategoria = id("idCategoria");
  const codigoProductoSin = id("codigoProductoSin");
  if (!idMarca) errors.push("Debes seleccionar una Marca");

  // Una relación nueva debe estar activa; al editar se puede conservar la que ya tenía.
  const [brand, subcategory, unit, sin, category] = await Promise.all([
    idMarca && idMarca !== current?.idMarca ? prisma.marca.findFirst({ where: { id: idMarca, estado: { in: ["ACTIVO", "1"] } } }) : true,
    idSubcategoria && idSubcategoria !== current?.idSubcategoria
      ? prisma.subcategoria.findFirst({ where: { id: idSubcategoria, estado: { in: ["ACTIVO", "1"] }, categoria: { estado: { in: ["ACTIVO", "1"] } } } })
      : null,
    idUnidadMedida && idUnidadMedida !== current?.idUnidadMedida
      ? prisma.unidadMedida.findFirst({ where: { id: idUnidadMedida, estado: { in: ["ACTIVO", "1"] } } })
      : true,
    codigoProductoSin && codigoProductoSin !== current?.codigoProductoSin
      ? prisma.siatProductoServicio.findFirst({ where: { codigoProducto: codigoProductoSin } })
      : null,
    // Con subcategoría manda su categoría; sola, se guarda la elegida.
    idSubcategoria
      ? prisma.subcategoria.findUnique({ where: { id: idSubcategoria }, select: { idCategoria: true } })
      : idCategoria && idCategoria !== current?.idCategoria
        ? prisma.categoria.findFirst({ where: { id: idCategoria, estado: { in: ["ACTIVO", "1"] } }, select: { id: true } })
        : null,
  ]);
  if (!idSubcategoria && idCategoria && idCategoria !== current?.idCategoria && !category) {
    errors.push("La categoría seleccionada está inactiva.");
  }
  if (!brand) errors.push("La marca seleccionada está inactiva.");
  if (idSubcategoria && idSubcategoria !== current?.idSubcategoria && !subcategory) errors.push("La subcategoría seleccionada o su categoría está inactiva.");
  if (!unit) errors.push("La unidad de medida seleccionada está inactiva.");
  if (errors.length) return { errors };

  return {
    data: {
      codigo,
      codigoBarras: codigoBarras || null,
      nombre,
      nombreGenerico: text("nombreGenerico") || null,
      presentacion: text("presentacion") || null,
      precioCompra,
      margenUtilidad,
      precioVenta,
      codigoProductoSin,
      // La actividad económica sale del catálogo SIN al cambiar el código.
      codigoActividadSin: codigoProductoSin === null
        // Solo se borra si se quitó el código; una actividad importada sin código se conserva.
        ? (current && current.codigoProductoSin === null ? current.codigoActividadSin : null)
        : sin?.codigoActividad ?? current?.codigoActividadSin ?? null,
      idMarca,
      idSubcategoria,
      idCategoria: idSubcategoria ? (category && "idCategoria" in category ? category.idCategoria : null) : idCategoria,
      idUnidadMedida,
      cantMinInventario,
      cantMaxInventario,
      tiempoSinMovimiento,
      alertaCaducidadDias,
      controlInventario: input.controlInventario === true,
      favorito: input.favorito === true,
      soloCompra: input.soloCompra === true,
      mostrarEnTienda: input.mostrarEnTienda !== false,
    },
  };
}

export const POST = sinDuplicar(registrar);
