import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

// Datos de «Reportes — Ventas», con las mismas reglas que ReportesVentasController de CHAVIX.
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const boliviaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" });

export async function GET(request: Request) {
  const access = await requirePermission("reportes_ventas", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const params = new URL(request.url).searchParams;
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const search = (params.get("search") ?? "").trim().slice(0, 100);
  const contains = { contains: search, mode: "insensitive" as const };
  const where: Prisma.FacturaWhereInput = {
    sucursalId: branchAccess.consolidated ? { in: branchAccess.branchIds } : branchAccess.selectedBranchId ?? { in: branchAccess.branchIds },
    estado: { in: ["EMITIDA", "ANULADA"] },
    fecha: {
      ...(dayPattern.test(from) ? { gte: new Date(`${from}T00:00:00-04:00`) } : {}),
      ...(dayPattern.test(to) ? { lte: new Date(`${to}T23:59:59.999-04:00`) } : {}),
    },
  };

  const [invoices, lines, list] = await Promise.all([
    prisma.factura.findMany({
      where,
      select: { fecha: true, estado: true, montoTotal: true, idCliente: true, cliente: { select: { nombre: true } } },
    }),
    prisma.detalleFactura.groupBy({
      by: ["idProducto"],
      where: { factura: { ...where, estado: "EMITIDA" } },
      _sum: { cantidad: true, subtotal: true },
      orderBy: { _sum: { subtotal: "desc" } },
      take: 10,
    }),
    // El buscador filtra solo el listado, como en CHAVIX.
    prisma.factura.findMany({
      where: {
        ...where,
        ...(search
          ? {
              OR: [
                { numeroFactura: contains },
                { nombreCliente: contains },
                { nitCi: contains },
                { detalles: { some: { producto: { OR: [{ nombre: contains }, { codigo: contains }] } } } },
              ],
            }
          : {}),
      },
      orderBy: [{ fecha: "desc" }, { id: "desc" }],
      take: 500,
      select: { id: true, numeroFactura: true, fecha: true, estado: true, montoTotal: true, cliente: { select: { nombre: true } } },
    }),
  ]);

  const products = await prisma.producto.findMany({
    where: { id: { in: lines.map(({ idProducto }) => idProducto) } },
    select: { id: true, nombre: true },
  });
  const productNames = new Map(products.map(({ id, nombre }) => [id, nombre]));

  let total = 0;
  let count = 0;
  const days = new Map<string, { fecha: string; cantidad: number; total: number }>();
  const customers = new Map<number, { nombre: string; cantidad: number; total: number }>();
  for (const invoice of invoices) {
    // Las anuladas salen en el listado, pero no suman en las tarjetas ni en las tablas.
    if (invoice.estado !== "EMITIDA") continue;
    const amount = Number(invoice.montoTotal);
    total += amount;
    count += 1;
    const fecha = boliviaDay.format(invoice.fecha);
    const day = days.get(fecha) ?? { fecha, cantidad: 0, total: 0 };
    days.set(fecha, { fecha, cantidad: day.cantidad + 1, total: day.total + amount });
    if (invoice.idCliente !== null && invoice.cliente) {
      const customer = customers.get(invoice.idCliente) ?? { nombre: invoice.cliente.nombre, cantidad: 0, total: 0 };
      customers.set(invoice.idCliente, { ...customer, cantidad: customer.cantidad + 1, total: customer.total + amount });
    }
  }

  return NextResponse.json({
    total,
    count,
    average: count > 0 ? total / count : 0,
    today: days.get(boliviaDay.format(new Date()))?.total ?? 0,
    days: [...days.values()].sort((a, b) => a.fecha.localeCompare(b.fecha)),
    products: lines.map((line) => ({
      nombre: productNames.get(line.idProducto) ?? "",
      cantidad: Number(line._sum.cantidad ?? 0),
      monto: Number(line._sum.subtotal ?? 0),
    })),
    customers: [...customers.values()].sort((a, b) => b.total - a.total).slice(0, 10),
    listTruncated: list.length === 500,
    list: list.map((invoice) => ({
      id: invoice.id,
      numero: invoice.numeroFactura ?? `F-${String(invoice.id).padStart(6, "0")}`,
      fecha: boliviaDay.format(invoice.fecha),
      cliente: invoice.cliente?.nombre ?? "Consumidor Final",
      total: Number(invoice.montoTotal),
      estado: invoice.estado,
    })),
  });
}
