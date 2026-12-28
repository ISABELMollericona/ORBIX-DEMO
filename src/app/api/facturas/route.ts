import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";

const pageSize = 100;
const invoiceStatuses = ["EMITIDA", "PENDIENTE_SIAT", "ANULADA", "ANULADA_LOCALMENTE", "ERROR_ANULACION", "ERROR_CONEXION", "RECHAZADA"];

function parseDate(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

export async function GET(request: Request) {
  let access = await requirePermission("facturas", "VER");
  if ("error" in access && access.status === 403) {
    access = await requirePermission("ventas_historial", "VER");
  }
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;

  const search = new URL(request.url).searchParams;
  // Al exportar se piden tandas grandes para no hacer cientos de consultas.
  const porPagina = search.get("exportar") === "1" ? 2000 : pageSize;
  const fromValue = search.get("desde");
  const toValue = search.get("hasta");
  const from = fromValue ? parseDate(fromValue) : null;
  const to = toValue ? parseDate(toValue) : null;
  if (
    (fromValue && !from) ||
    (toValue && !to) ||
    (from && to && to < from) ||
    (from && to && to.getTime() - from.getTime() > 366 * 24 * 60 * 60 * 1000)
  ) {
    return NextResponse.json({ error: "El rango de fechas no es válido (máximo 367 días)." }, { status: 400 });
  }
  const status = search.get("estado");
  if (status && !invoiceStatuses.includes(status)) {
    return NextResponse.json({ error: "El estado de factura no es válido." }, { status: 400 });
  }
  const type = search.get("tipoVenta");
  if (type && type !== "FACTURA" && type !== "NOTA_VENTA") {
    return NextResponse.json({ error: "El tipo de comprobante no es válido." }, { status: 400 });
  }
  const branchParam = search.get("sucursalId");
  if (branchParam && (!/^\d+$/.test(branchParam) || Number(branchParam) <= 0)) {
    return NextResponse.json({ error: "La sucursal solicitada no es válida." }, { status: 400 });
  }
  const query = search.get("buscar")?.trim() ?? "";
  if (query.length > 100) {
    return NextResponse.json({ error: "La búsqueda no puede superar 100 caracteres." }, { status: 400 });
  }
  const pageParam = search.get("pagina");
  const page = pageParam === null ? 1 : Number(pageParam);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10_000) {
    return NextResponse.json({ error: "El número de página no es válido." }, { status: 400 });
  }

  const branchAccess = await getBranchAccess(userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const branchIds = branchAccess.branchIds;
  if (branchParam && !branchIds.includes(Number(branchParam))) {
    return NextResponse.json({ error: "No tienes acceso a la sucursal solicitada." }, { status: 403 });
  }
  const allowedBranchIds = branchParam ? [Number(branchParam)] : branchIds;
  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  if (allowedBranchIds.length === 0) {
    return NextResponse.json({ invoices: [], branches, total: 0, page, pageSize, pages: 0 });
  }

  // Los días del filtro son de Bolivia (UTC-4), no de UTC.
  const boliviaOffset = 4 * 60 * 60 * 1000;
  const since = from ? new Date(from.getTime() + boliviaOffset) : undefined;
  const until = to ? new Date(to.getTime() + 24 * 60 * 60 * 1000 + boliviaOffset) : undefined;
  const searchConditions: Prisma.FacturaWhereInput[] = query
    ? [
        { numeroFactura: { contains: query, mode: "insensitive" } },
        { nombreCliente: { contains: query, mode: "insensitive" } },
        { nitCi: { contains: query, mode: "insensitive" } },
        ...(Number.isSafeInteger(Number(query)) && Number(query) > 0 ? [{ id: Number(query) }] : []),
      ]
    : [];
  const where: Prisma.FacturaWhereInput = {
    sucursalId: { in: allowedBranchIds },
    ...(since || until ? { fecha: { ...(since ? { gte: since } : {}), ...(until ? { lt: until } : {}) } } : {}),
    ...(status ? { estado: status } : {}),
    ...(type ? { tipoVenta: type } : {}),
    ...(searchConditions.length ? { OR: searchConditions } : {}),
  };

  const [invoices, total] = await Promise.all([
    prisma.factura.findMany({
      where,
      orderBy: [{ fecha: "desc" }, { id: "desc" }],
      skip: (page - 1) * porPagina,
      take: porPagina,
      select: {
        id: true,
        numeroFactura: true,
        nombreCliente: true,
        nitCi: true,
        metodoPago: true,
        tipoVenta: true,
        estado: true,
        fecha: true,
        montoTotal: true,
        codigoEmisionSiat: true,
        sucursalId: true,
        sucursal: { select: { nombre: true } },
        usuario: { select: { nombre: true, apellidos: true, username: true } },
        siatFactura: { select: { estado: true, codigoEmision: true } },
      },
    }),
    prisma.factura.count({ where }),
  ]);
  return NextResponse.json({
    invoices: invoices.map((invoice) => ({
      ...invoice,
      montoTotal: Number(invoice.montoTotal),
      vendedor: [invoice.usuario.nombre, invoice.usuario.apellidos].filter(Boolean).join(" ") || invoice.usuario.username,
      envio: invoice.siatFactura ? "SIAT" : "LOCAL",
      estadoSiat: invoice.siatFactura?.estado ?? null,
      codigoEmision: invoice.siatFactura?.codigoEmision ?? invoice.codigoEmisionSiat,
    })),
    branches,
    total,
    page,
    pageSize: porPagina,
    pages: Math.ceil(total / porPagina),
  });
}
