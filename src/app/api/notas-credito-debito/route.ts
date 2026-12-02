import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const pageSize = 25;
const noteStatuses = ["BORRADOR", "PENDIENTE_SIAT", "ACTIVA", "ANULADA", "RECHAZADA"];
const siatAcceptedStates = ["ACEPTADA", "ENVIADA"];

function parseDate(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

function moneyCents(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1_000_000) {
    return null;
  }
  const cents = Math.round(value * 100);
  return cents / 100 === value ? cents : null;
}

export async function GET(request: Request) {
  const access = await requirePermission("ventas_notacredito_debito", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branchIds = branchAccess.branchIds;
  if (!branchIds.length) {
    const config = await prisma.siatConfig.findFirst({
      where: { activo: true },
      orderBy: { id: "asc" },
      select: { cuis: true, cufd: true, codigoControl: true, codigoSistema: true },
    });
    return NextResponse.json({
      records: [],
      invoices: [],
      total: 0,
      page: 1,
      pageSize,
      pages: 0,
      siat: {
        configured: Boolean(config?.cuis && config.cufd && config.codigoControl && config.codigoSistema),
        emissionAvailable: false,
      },
    });
  }

  const search = new URL(request.url).searchParams;
  const type = search.get("tipo");
  if (type && type !== "CREDITO" && type !== "DEBITO") {
    return NextResponse.json({ error: "El tipo de nota no es válido." }, { status: 400 });
  }
  const status = search.get("estado");
  if (status && !noteStatuses.includes(status)) {
    return NextResponse.json({ error: "El estado de nota no es válido." }, { status: 400 });
  }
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
  const query = search.get("buscar")?.trim() ?? "";
  if (query.length > 100) {
    return NextResponse.json({ error: "La búsqueda no puede superar 100 caracteres." }, { status: 400 });
  }
  const page = search.has("pagina") ? Number(search.get("pagina")) : 1;
  if (!Number.isSafeInteger(page) || page < 1 || page > 10_000) {
    return NextResponse.json({ error: "El número de página no es válido." }, { status: 400 });
  }

  const conditions: Prisma.NotaCreditoDebitoWhereInput[] = [
    {
      OR: [
        { sucursalId: { in: branchIds } },
        { sucursalId: null, factura: { is: { sucursalId: { in: branchIds } } } },
      ],
    },
  ];
  if (type) conditions.push({ tipo: type });
  if (status) conditions.push({ estado: status });
  if (from || to) {
    conditions.push({
      createdAt: {
        ...(from ? { gte: from } : {}),
        ...(to ? { lt: new Date(to.getTime() + 24 * 60 * 60 * 1000) } : {}),
      },
    });
  }
  if (query) {
    const searchable: Prisma.NotaCreditoDebitoWhereInput[] = [
      { nroNota: { contains: query, mode: "insensitive" } },
      { notaNo: { contains: query, mode: "insensitive" } },
      { nombreRazonSocial: { contains: query, mode: "insensitive" } },
      { nitCiCex: { contains: query, mode: "insensitive" } },
      { glosaObservacion: { contains: query, mode: "insensitive" } },
      {
        factura: {
          is: {
            numeroFactura: { contains: query, mode: "insensitive" },
          },
        },
      },
      ...(Number.isSafeInteger(Number(query)) && Number(query) > 0 ? [{ id: Number(query) }] : []),
    ];
    conditions.push({ OR: searchable });
  }
  const where: Prisma.NotaCreditoDebitoWhereInput = { AND: conditions };

  const [records, total, invoices, config] = await Promise.all([
    prisma.notaCreditoDebito.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        factura: {
          select: {
            id: true,
            numeroFactura: true,
            fecha: true,
            nombreCliente: true,
            nitCi: true,
            montoTotal: true,
            sucursal: { select: { nombre: true } },
          },
        },
      },
    }),
    prisma.notaCreditoDebito.count({ where }),
    prisma.factura.findMany({
      where: {
        sucursalId: { in: branchIds },
        tipoVenta: "FACTURA",
        estado: "EMITIDA",
        siatFactura: { is: { estado: { in: siatAcceptedStates } } },
      },
      orderBy: [{ fecha: "desc" }, { id: "desc" }],
      take: 250,
      select: {
        id: true,
        numeroFactura: true,
        fecha: true,
        nitCi: true,
        nombreCliente: true,
        total: true,
        descuento: true,
        montoTotal: true,
        sucursalId: true,
        siatFactura: { select: { cuf: true, estado: true } },
      },
    }),
    prisma.siatConfig.findFirst({
      where: { activo: true },
      orderBy: { id: "asc" },
      select: { cuis: true, cufd: true, codigoControl: true, codigoSistema: true },
    }),
  ]);
  const configured = Boolean(config?.cuis && config.cufd && config.codigoControl && config.codigoSistema);

  return NextResponse.json({
    records: records.map((record) => ({
      id: record.id,
      tipo: record.tipo,
      nroNota: record.nroNota ?? record.notaNo,
      nombreRazonSocial: record.nombreRazonSocial,
      nitCiCex: record.nitCiCex,
      glosaObservacion: record.glosaObservacion,
      estado: record.estado,
      estadoSiat: record.estadoSiat,
      cuf: record.cuf,
      fechaNota: record.fechaNota,
      createdAt: record.createdAt,
      importeFactura: record.importeFactura === null ? null : Number(record.importeFactura),
      descuentoGeneral: record.descuentoGeneral === null ? null : Number(record.descuentoGeneral),
      totalFactura: record.totalFactura === null ? null : Number(record.totalFactura),
      importeDevolucion: record.importeDevolucion === null ? null : Number(record.importeDevolucion),
      descuentoDevolucion: record.descuentoDevolucion === null ? null : Number(record.descuentoDevolucion),
      totalDevolucion: record.totalDevolucion === null ? null : Number(record.totalDevolucion),
      factura: record.factura
        ? {
            id: record.factura.id,
            numeroFactura: record.factura.numeroFactura,
            fecha: record.factura.fecha,
            nombreCliente: record.factura.nombreCliente,
            nitCi: record.factura.nitCi,
            montoTotal: Number(record.factura.montoTotal),
            sucursal: record.factura.sucursal?.nombre ?? null,
          }
        : null,
    })),
    invoices: invoices.map((invoice) => ({
      ...invoice,
      total: Number(invoice.total),
      descuento: Number(invoice.descuento),
      montoTotal: Number(invoice.montoTotal),
    })),
    total,
    page,
    pageSize,
    pages: Math.ceil(total / pageSize),
    siat: {
      configured,
      emissionAvailable: false,
    },
  });
}

export async function POST(request: Request) {
  const access = await requirePermission("ventas_notacredito_debito", "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }
  const data = body as Record<string, unknown>;
  const amountCents = moneyCents(data.importeDevolucion);
  const discountCents = moneyCents(data.descuentoDevolucion ?? 0);
  if (
    (data.tipo !== "CREDITO" && data.tipo !== "DEBITO") ||
    typeof data.idFactura !== "number" ||
    !Number.isSafeInteger(data.idFactura) ||
    data.idFactura <= 0 ||
    typeof data.glosaObservacion !== "string" ||
    data.glosaObservacion.trim().length < 3 ||
    data.glosaObservacion.trim().length > 500 ||
    amountCents === null ||
    amountCents <= 0 ||
    discountCents === null ||
    discountCents > amountCents
  ) {
    return NextResponse.json({ error: "Completa un tipo, factura, importe, descuento y glosa válidos." }, { status: 400 });
  }
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branchIds = branchAccess.branchIds;
  const invoice = await prisma.factura.findFirst({
    where: {
      id: data.idFactura,
      sucursalId: { in: branchIds },
      tipoVenta: "FACTURA",
      estado: "EMITIDA",
      siatFactura: { is: { estado: { in: siatAcceptedStates } } },
    },
    select: {
      id: true,
      fecha: true,
      numeroFactura: true,
      nitCi: true,
      nombreCliente: true,
      total: true,
      descuento: true,
      montoTotal: true,
      sucursalId: true,
      siatFactura: { select: { cuf: true } },
    },
  });
  if (!invoice) {
    return NextResponse.json({ error: "La factura no está disponible, no pertenece a una sucursal asignada o no fue aceptada por SIAT." }, { status: 409 });
  }
  if (data.tipo === "CREDITO" && amountCents > Math.round(Number(invoice.montoTotal) * 100)) {
    return NextResponse.json({ error: "El importe de la nota de crédito no puede superar el total de la factura." }, { status: 400 });
  }

  const config = await prisma.siatConfig.findFirst({
    where: { activo: true },
    orderBy: { id: "asc" },
    select: { cuis: true, cufd: true, codigoControl: true, codigoSistema: true },
  });
  const configured = Boolean(config?.cuis && config.cufd && config.codigoControl && config.codigoSistema);
  const record = await prisma.notaCreditoDebito.create({
    data: {
      tipo: data.tipo,
      idFactura: invoice.id,
      idUsuario: access.userId,
      sucursalId: invoice.sucursalId,
      nitCiCex: invoice.nitCi,
      nombreRazonSocial: invoice.nombreCliente,
      fechaFactura: invoice.fecha,
      facturaNo: invoice.numeroFactura,
      fechaNota: new Date(),
      glosaObservacion: data.glosaObservacion.trim(),
      importeFactura: invoice.total,
      descuentoGeneral: invoice.descuento,
      totalFactura: invoice.montoTotal,
      importeDevolucion: amountCents / 100,
      descuentoDevolucion: discountCents / 100,
      totalDevolucion: (amountCents - discountCents) / 100,
      estado: "PENDIENTE_SIAT",
      estadoSiat: configured ? "PENDIENTE_EMISION" : "PENDIENTE_CONFIGURACION",
      cufFacturaOriginal: invoice.siatFactura?.cuf,
    },
  });
  return NextResponse.json({
    record: { id: record.id, estado: record.estado, estadoSiat: record.estadoSiat },
    message: "La nota quedó pendiente. No se envió ni se marcó como emitida por SIAT.",
  }, { status: 201 });
}
