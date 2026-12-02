import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const pageSize = 50;
const allowedStates = ["PENDIENTE", "ENVIADA", "ACEPTADA", "RECHAZADA", "ERROR"];

function parseDate(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

function summarizeResponse(value: Prisma.JsonValue | null): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  for (const key of ["mensaje", "message", "descripcion", "codigoDescripcion", "error"]) {
    const item = value[key];
    if (typeof item === "string" && item.trim()) return item.trim().slice(0, 300);
  }
  const messages = value.mensajesList;
  if (Array.isArray(messages)) {
    const text = messages
      .map((item) => item && typeof item === "object" && !Array.isArray(item)
        ? [item.descripcion, item.message, item.mensaje].find((entry) => typeof entry === "string")
        : null)
      .filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0)
      .join(" · ");
    return text ? text.slice(0, 300) : null;
  }
  return null;
}

export async function GET(request: Request) {
  const access = await requirePermission("siat", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const params = new URL(request.url).searchParams;
  const fromValue = params.get("desde");
  const toValue = params.get("hasta");
  const from = fromValue ? parseDate(fromValue) : null;
  const to = toValue ? parseDate(toValue) : null;
  if ((fromValue && !from) || (toValue && !to) || (from && to && to < from) ||
      (from && to && to.getTime() - from.getTime() > 366 * 24 * 60 * 60 * 1000)) {
    return NextResponse.json({ error: "El rango de fechas no es válido (máximo 367 días)." }, { status: 400 });
  }
  const state = params.get("estado");
  if (state && !allowedStates.includes(state)) {
    return NextResponse.json({ error: "El estado SIAT seleccionado no es válido." }, { status: 400 });
  }
  const search = params.get("buscar")?.trim() ?? "";
  if (search.length > 100) return NextResponse.json({ error: "La búsqueda no puede superar 100 caracteres." }, { status: 400 });
  const pageParam = params.get("pagina");
  const page = pageParam === null ? 1 : Number(pageParam);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10_000) {
    return NextResponse.json({ error: "El número de página no es válido." }, { status: 400 });
  }
  const branchParam = params.get("sucursalId");
  if (branchParam && (!/^\d+$/.test(branchParam) || Number(branchParam) <= 0)) {
    return NextResponse.json({ error: "La sucursal solicitada no es válida." }, { status: 400 });
  }

  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  const branchIds = branchParam
    ? branches.filter((branch) => branch.id === Number(branchParam)).map((branch) => branch.id)
    : branches.map((branch) => branch.id);
  if (branchParam && branchIds.length === 0) {
    return NextResponse.json({ error: "No tienes acceso a la sucursal solicitada." }, { status: 403 });
  }
  if (!branchIds.length) {
    return NextResponse.json({
      branches,
      records: [],
      page,
      pageSize,
      total: 0,
      pages: 0,
      summary: { pending: 0, sent: 0, accepted: 0, rejected: 0, errors: 0 },
      serverTime: new Date().toISOString(),
    });
  }

  const until = to ? new Date(to.getTime() + 24 * 60 * 60 * 1000) : undefined;
  const invoiceScope: Prisma.FacturaWhereInput = {
    sucursalId: { in: branchIds },
    ...(from || until ? { fecha: { ...(from ? { gte: from } : {}), ...(until ? { lt: until } : {}) } } : {}),
  };
  const searchConditions: Prisma.SiatFacturaWhereInput[] = search
    ? [
        { cuf: { contains: search, mode: "insensitive" } },
        { codigoRecepcion: { contains: search, mode: "insensitive" } },
        { factura: { is: { numeroFactura: { contains: search, mode: "insensitive" } } } },
        { factura: { is: { nombreCliente: { contains: search, mode: "insensitive" } } } },
        ...(Number.isSafeInteger(Number(search)) && Number(search) > 0 ? [{ idFactura: Number(search) }] : []),
      ]
    : [];
  const baseWhere: Prisma.SiatFacturaWhereInput = {
    AND: [
      { factura: { is: invoiceScope } },
      ...(searchConditions.length ? [{ OR: searchConditions }] : []),
    ],
  };
  const listWhere: Prisma.SiatFacturaWhereInput = {
    AND: [baseWhere, ...(state ? [{ estado: state }] : [])],
  };

  const [rows, groups, total] = await Promise.all([
    prisma.siatFactura.findMany({
      where: listWhere,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        idFactura: true,
        cuf: true,
        codigoRecepcion: true,
        estado: true,
        codigoEmision: true,
        respuestaSiat: true,
        createdAt: true,
        updatedAt: true,
        factura: {
          select: {
            id: true,
            numeroFactura: true,
            fecha: true,
            nombreCliente: true,
            nitCi: true,
            montoTotal: true,
            estado: true,
            tipoVenta: true,
            sucursalId: true,
            sucursal: { select: { nombre: true } },
          },
        },
      },
    }),
    prisma.siatFactura.groupBy({ by: ["estado"], where: baseWhere, _count: { _all: true } }),
    prisma.siatFactura.count({ where: listWhere }),
  ]);
  const summary = groups.reduce((result, group) => {
    if (group.estado === "PENDIENTE") result.pending += group._count._all;
    if (group.estado === "ENVIADA") result.sent += group._count._all;
    if (group.estado === "ACEPTADA") result.accepted += group._count._all;
    if (group.estado === "RECHAZADA") result.rejected += group._count._all;
    if (group.estado === "ERROR") result.errors += group._count._all;
    return result;
  }, { pending: 0, sent: 0, accepted: 0, rejected: 0, errors: 0 });

  return NextResponse.json({
    branches,
    records: rows.map((row) => ({
      id: row.id,
      invoiceId: row.idFactura,
      invoiceNumber: row.factura.numeroFactura,
      invoiceDate: row.factura.fecha,
      customer: row.factura.nombreCliente,
      nitCi: row.factura.nitCi,
      amount: Number(row.factura.montoTotal),
      invoiceState: row.factura.estado,
      invoiceType: row.factura.tipoVenta,
      branchId: row.factura.sucursalId,
      branch: branches.find((branch) => branch.id === row.factura.sucursalId)?.nombre ?? "Sucursal",
      cuf: row.cuf,
      receptionCode: row.codigoRecepcion,
      state: row.estado,
      emissionCode: row.codigoEmision,
      responseSummary: summarizeResponse(row.respuestaSiat),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    })),
    page,
    pageSize,
    total,
    pages: Math.ceil(total / pageSize),
    summary,
    serverTime: new Date().toISOString(),
  });
}
