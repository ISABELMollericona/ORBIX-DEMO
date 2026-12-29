import { NextResponse } from "next/server";
import { availableStock, brandNames, movementDate, movementDateWhere } from "../lookups";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

// Informes de inventario, con los mismos cálculos que ReportesInventarioController de CHAVIX.

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());
const isDay = (value: string | null): value is string => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
const id = (value: string | null) => (value && Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : undefined);
const round = (value: number) => Math.round(value * 100) / 100;
const roundQuantity = (value: number) => Math.round(value * 1_000) / 1_000;
const addMonths = (day: string, months: number) => {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date;
};

export async function GET(request: Request) {
  const access = await requirePermission("reportes_inventario", "VER");
  if ("error" in access) return fail(access.error!, access.status!);
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return fail("Usuario inactivo.", 401);

  const params = new URL(request.url).searchParams;
  const view = params.get("ver");
  const branchId = view === "todas" || (!view && branchAccess.consolidated)
    ? { in: branchAccess.branchIds }
    : branchAccess.branchIds.includes(Number(view)) ? Number(view) : branchAccess.selectedBranchId ?? -1;
  const report = params.get("reporte");

  if (report === "opciones") {
    const active = { orderBy: { nombre: "asc" as const } };
    const [brands, categories, subcategories, company] = await Promise.all([
      prisma.marca.findMany({ ...active, select: { id: true, nombre: true } }),
      prisma.categoria.findMany({ ...active, select: { id: true, nombre: true } }),
      prisma.subcategoria.findMany({ ...active, select: { id: true, nombre: true, idCategoria: true } }),
      prisma.configuracion.findUnique({ where: { clave: "razon_social" }, select: { valor: true } }),
    ]);
    return NextResponse.json({
      brands,
      categories,
      subcategories,
      company: company?.valor || "ORBIX",
      branches: branchAccess.branches.map(({ id: branch, nombre }) => ({ id: branch, nombre })),
      selectedBranchId: branchAccess.consolidated ? "todas" : branchAccess.selectedBranchId,
    });
  }

  if (report === "caducidades") {
    const range = params.get("rango") ?? "vencido";
    const day = today();
    const start = new Date(`${day}T00:00:00.000Z`);
    const months = range === "semestre" ? 6 : range === "trimestre" ? 3 : 1;
    const [lots, expired] = await Promise.all([
      prisma.lote.findMany({
        where: {
          sucursalId: branchId,
          producto: { estado: "ACTIVO" },
          estado: { not: "DESCARTADO" },
          fechaVencimiento: range === "vencido" ? { lt: start } : { gte: start, lte: addMonths(day, months) },
        },
        orderBy: { fechaVencimiento: "asc" },
        select: {
          id: true,
          numeroLote: true,
          fechaVencimiento: true,
          producto: { select: { nombre: true } },
          stockLotes: { select: { cantidad: true } },
        },
      }),
      prisma.lote.count({ where: { sucursalId: branchId, producto: { estado: "ACTIVO" }, estado: { not: "DESCARTADO" }, fechaVencimiento: { lt: start } } }),
    ]);
    return NextResponse.json({
      expired,
      rows: lots.map((lot) => ({
        id: lot.id,
        nombre: lot.producto.nombre,
        lote: lot.numeroLote,
        vencimiento: lot.fechaVencimiento?.toISOString().slice(0, 10) ?? "",
        stock: lot.stockLotes.reduce((sum, row) => sum + Number(row.cantidad), 0),
      })),
    });
  }

  if (report !== "general" && report !== "es") return fail("Informe inválido.", 400);

  const category = id(params.get("categoria"));
  const [products, brands, stock] = await Promise.all([prisma.producto.findMany({
    where: {
      controlInventario: true,
      estado: "ACTIVO",
      ...(id(params.get("marca")) ? { idMarca: id(params.get("marca")) } : {}),
      ...(id(params.get("subcategoria")) ? { idSubcategoria: id(params.get("subcategoria")) } : {}),
      ...(category ? { OR: [{ subcategoria: { idCategoria: category } }, { idSubcategoria: null, idCategoria: category }] } : {}),
    },
    orderBy: { nombre: "asc" },
    // Sin límite: los totales y el buscador de la pantalla salen de estas filas.
    select: {
      id: true,
      codigo: true,
      codigoBarras: true,
      nombre: true,
      precioCompra: true,
      precioVenta: true,
      idMarca: true,
    },
  }), brandNames(), availableStock(branchId)]);
  const onlyStock = params.get("soloStock") === "1";
  const filter = params.get("filtro");
  const rows = products
    .map((product) => ({
      id: product.id,
      codigo: product.codigo ?? "",
      nombre: product.nombre,
      marca: (product.idMarca && brands.get(product.idMarca)) || "",
      codigoBarras: product.codigoBarras ?? "",
      precioCompra: Number(product.precioCompra),
      precioVenta: Number(product.precioVenta),
      stock: stock.get(product.id) ?? 0,
    }))
    .filter((row) => !onlyStock || row.stock > 0)
    .filter((row) =>
      filter === "sin_stock" ? row.stock <= 0
        : filter === "stock_bajo" ? row.stock > 0 && row.stock <= 5
          : filter === "stock_alto" ? row.stock > 100
            : true);

  if (report === "general") {
    return NextResponse.json({
      rows: rows.map((row) => ({ ...row, totalCompra: round(row.stock * row.precioCompra) })),
    });
  }

  const day = today();
  const from = isDay(params.get("inicio")) ? params.get("inicio")! : day;
  const to = isDay(params.get("fin")) ? params.get("fin")! : day;
  const ids = rows.map((row) => row.id);
  // Con muchos productos se piden todos: una lista tan larga de números no entra en la consulta.
  const onlyThese = ids.length > 5_000 ? undefined : { in: ids };
  const [movements, lots] = await Promise.all([
    prisma.movimientoInventario.findMany({
      where: {
        sucursalId: branchId,
        idProducto: onlyThese,
        // Sin fecha final: lo posterior al rango sirve para calcular la cantidad anterior.
        ...movementDateWhere(from),
      },
      select: { idProducto: true, tipo: true, subtipo: true, cantidad: true, stockAnterior: true, stockPosterior: true, fechaDocumento: true, createdAt: true },
    }),
    prisma.lote.groupBy({
      by: ["idProducto"],
      where: { sucursalId: branchId, idProducto: onlyThese, fechaVencimiento: { gte: new Date(`${day}T00:00:00.000Z`) } },
      _min: { fechaVencimiento: true },
    }),
  ]);

  // Cada movimiento cuenta en una sola columna; las anulaciones restan de la suya.
  const totals = new Map<number, { compras: number; ingresos: number; ventas: number; salidas: number }>();
  const sinceStart = new Map<number, number>();
  const rangeEnd = new Date(`${to}T23:59:59.999-04:00`);
  for (const movement of movements) {
    const total = totals.get(movement.idProducto) ?? { compras: 0, ingresos: 0, ventas: 0, salidas: 0 };
    totals.set(movement.idProducto, total);
    const amount = Number(movement.cantidad);
    const sign = movement.tipo === "AJUSTE"
      ? Math.sign(Number(movement.stockPosterior ?? 0) - Number(movement.stockAnterior ?? 0))
      : movement.tipo === "INGRESO" ? 1 : -1;
    sinceStart.set(movement.idProducto, (sinceStart.get(movement.idProducto) ?? 0) + sign * amount);
    if (movementDate(movement) > rangeEnd) continue;
    // Un traspaso cancelado no salió: resta de salidas en vez de contar como ingreso.
    if (movement.subtipo === "TRASPASO_CANCELADO") total.salidas -= amount;
    else if (movement.subtipo?.includes("COMPRA")) total.compras += sign * amount;
    else if (movement.subtipo?.includes("VENTA") && movement.subtipo !== "DEVOLUCION_VENTA") total.ventas -= sign * amount;
    else if (sign >= 0) total.ingresos += sign * amount;
    else total.salidas += amount;
  }
  const expiry = new Map(lots.map((lot) => [lot.idProducto, lot._min.fechaVencimiento?.toISOString().slice(0, 10) ?? ""]));

  return NextResponse.json({
    rows: rows.map((row) => {
      const total = totals.get(row.id) ?? { compras: 0, ingresos: 0, ventas: 0, salidas: 0 };
      return {
        id: row.id,
        codigo: row.codigo,
        nombre: row.nombre,
        anterior: roundQuantity(Math.max(0, row.stock - (sinceStart.get(row.id) ?? 0))),
        compras: roundQuantity(total.compras),
        ingresos: roundQuantity(total.ingresos),
        ventas: roundQuantity(total.ventas),
        salidas: roundQuantity(total.salidas),
        actual: row.stock,
        costo: row.precioCompra,
        totalCosto: round(row.stock * row.precioCompra),
        vencimiento: expiry.get(row.id) ?? "",
      };
    }),
  });
}
