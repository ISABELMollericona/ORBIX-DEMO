import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getAnalysisScope } from "@/lib/analysis-scope";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const periodDays = 90;

type Row = {
  idProducto: number;
  clasificacion: string;
  monto: number;
  porcentaje: number;
  cantidad: number;
  valorInventario: number;
};

// Mismo cálculo que AnalizadorABCService de CHAVIX: ventas de los últimos 90 días.
// Se calcula al consultar: así lo anulado deja de sumar y se respeta la sucursal elegida.
async function compute(branchIds: number[]): Promise<Row[]> {
  const since = new Date(Date.now() - periodDays * 86_400_000);
  const sinceDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(since);
  const lines = await prisma.detalleFactura.findMany({
    where: {
      precioUnitario: { gt: 0 },
      factura: { sucursalId: { in: branchIds }, estado: { not: "ANULADA" }, fecha: { gte: new Date(`${sinceDay}T00:00:00-04:00`) } },
    },
    select: { idProducto: true, cantidad: true, precioUnitario: true },
  });
  const sales = new Map<number, { cantidad: number; monto: number }>();
  for (const line of lines) {
    const item = sales.get(line.idProducto) ?? { cantidad: 0, monto: 0 };
    item.cantidad += Number(line.cantidad);
    item.monto += Number(line.cantidad) * Number(line.precioUnitario);
    sales.set(line.idProducto, item);
  }
  const total = [...sales.values()].reduce((sum, item) => sum + item.monto, 0);
  if (total <= 0) return [];

  const products = await prisma.producto.findMany({
    where: { id: { in: [...sales.keys()] } },
    select: { id: true, precioCompra: true, stock: { where: { sucursalId: { in: branchIds } }, select: { cantidadDisponible: true } } },
  });
  const productById = new Map(products.map((product) => [product.id, product]));
  let accumulated = 0;
  return [...sales.entries()]
    .sort((a, b) => b[1].monto - a[1].monto)
    .flatMap(([id, item]) => {
      const product = productById.get(id);
      if (!product) return [];
      const share = (item.monto / total) * 100;
      accumulated += share;
      const group = accumulated <= 80 ? "A" : accumulated <= 95 ? "B" : "C";
      const stock = product.stock.reduce((sum, row) => sum + Number(row.cantidadDisponible), 0);
      return [{ idProducto: id, clasificacion: group, monto: item.monto, porcentaje: share, cantidad: item.cantidad, valorInventario: stock * Number(product.precioCompra) }];
    });
}

// «Generar Análisis» deja además una copia guardada; las filas anteriores quedan inactivas.
async function generate(branchIds: number[]) {
  const rows = await compute(branchIds);
  if (!rows.length) {
    await prisma.clasificacionABC.updateMany({ where: { activo: true }, data: { activo: false } });
    return 0;
  }
  const values = rows.map((row) => Prisma.sql`(${row.idProducto}, ${row.clasificacion}, ${row.monto}, ${row.porcentaje}, ${`${periodDays} días`}, ${row.cantidad}, ${row.valorInventario})`);
  await prisma.$transaction([
    // Dos cargas simultáneas no deben duplicar filas.
    prisma.$executeRaw`LOCK TABLE clasificacion_abc IN EXCLUSIVE MODE`,
    prisma.clasificacionABC.updateMany({ where: { activo: true }, data: { activo: false } }),
    prisma.$executeRaw`
      INSERT INTO clasificacion_abc (id_producto, clasificacion, ventas_total, porcentaje, periodo, cantidad_vendida, valor_inventario)
      VALUES ${Prisma.join(values)}`,
  ]);
  return values.length;
}

async function context(request: Request) {
  const access = await requirePermission("reportes_inventario", "VER");
  if ("error" in access) return { response: NextResponse.json({ error: access.error }, { status: access.status }) };
  const scope = await getAnalysisScope(access.userId, new URL(request.url).searchParams.get("ver"));
  if (!scope) return { response: NextResponse.json({ error: "Usuario inactivo." }, { status: 401 }) };
  return { scope };
}

export async function GET(request: Request) {
  const { scope, response } = await context(request);
  if (!scope) return response;
  const params = new URL(request.url).searchParams;

  const rows = await compute(scope.branchIds);

  // «Críticos»: Clase A con stock de la vista en el mínimo o por debajo.
  if (params.get("criticos") === "1") {
    const products = await prisma.producto.findMany({
      where: { id: { in: rows.filter((row) => row.clasificacion === "A").map((row) => row.idProducto) } },
      select: { cantMinInventario: true, stock: { where: { sucursalId: { in: scope.branchIds } }, select: { cantidadDisponible: true } } },
    });
    const total = products.filter(
      (product) => product.stock.reduce((sum, row) => sum + Number(row.cantidadDisponible), 0) <= Number(product.cantMinInventario),
    ).length;
    return NextResponse.json({ criticos: total });
  }

  const group = params.get("clase") ?? "";
  const filtered = group ? rows.filter((row) => row.clasificacion === group) : rows;
  const listed = params.get("exportar") === "1" ? filtered : filtered.slice(0, 100);
  const names = await prisma.producto.findMany({
    where: { id: { in: listed.map((row) => row.idProducto) } },
    select: { id: true, nombre: true },
  });
  const nameById = new Map(names.map((product) => [product.id, product.nombre]));
  const stats = (value: string) => {
    const items = rows.filter((row) => row.clasificacion === value);
    return { cantidad: items.length, ventas: items.reduce((sum, row) => sum + row.monto, 0) };
  };

  return NextResponse.json({
    branches: scope.branches,
    view: scope.view,
    items: listed.map((row) => ({ ...row, producto: nameById.get(row.idProducto) ?? "N/A" })),
    stats: { A: stats("A"), B: stats("B"), C: stats("C") },
    totalProductos: rows.length,
    totalVentas: rows.reduce((sum, row) => sum + row.monto, 0),
  });
}

export async function POST(request: Request) {
  const { scope, response } = await context(request);
  if (!scope) return response;
  return NextResponse.json({ productos: await generate(scope.branchIds) });
}
