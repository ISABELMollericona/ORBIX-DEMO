import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const boliviaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" });
const fullName = (user: { nombre: string; apellidos: string | null }) => `${user.nombre} ${user.apellidos ?? ""}`.trim();

export async function GET(request: Request) {
  const access = await requirePermission("reportes", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const params = new URL(request.url).searchParams;
  const report = params.get("informe") ?? "";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const search = (params.get("search") ?? "").trim().slice(0, 100);
  const status = params.get("estado") ?? "";
  const branchId = Number(params.get("branch"));
  const branchIds = branchAccess.branchIds.includes(branchId) ? [branchId] : branchAccess.branchIds;
  const range = {
    ...(dayPattern.test(from) ? { gte: new Date(`${from}T00:00:00-04:00`) } : {}),
    ...(dayPattern.test(to) ? { lte: new Date(`${to}T23:59:59.999-04:00`) } : {}),
  };
  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  const contains = { contains: search, mode: "insensitive" as const };

  if (report === "arqueo-cierre") {
    const sessions = await prisma.cajaSesion.findMany({
      where: {
        sucursalId: { in: branchIds },
        fechaApertura: range,
        ...(status === "ABIERTA" || status === "CERRADA" ? { estado: status } : {}),
        ...(search ? { usuario: { OR: [{ nombre: contains }, { apellidos: contains }] } } : {}),
      },
      orderBy: [{ fechaApertura: "desc" }, { id: "desc" }],
      include: { usuario: { select: { nombre: true, apellidos: true } } },
    });
    return NextResponse.json({
      branches,
      rows: sessions.map((session) => ({
        id: session.id,
        usuario: fullName(session.usuario),
        fechaApertura: session.fechaApertura,
        fechaCierre: session.fechaCierre,
        descuento: Number(session.totalDescuentos),
        ventaContado: Number(session.totalVentas),
        ingresos: Number(session.totalIngresos),
        declarado: Number(session.montoCierre ?? 0),
        diferencia: Number(session.diferencia ?? 0),
        observacion: session.observacionCierre,
      })),
    });
  }

  if (report === "nota-debito-credito") {
    const notes = await prisma.notaCreditoDebito.findMany({
      where: {
        sucursalId: { in: branchIds },
        createdAt: range,
        ...(search ? { OR: [{ nroNota: contains }, { facturaNo: contains }, { nombreRazonSocial: contains }, { nitCiCex: contains }] } : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    return NextResponse.json({
      branches,
      rows: notes.map((note) => ({
        id: note.id,
        tipo: note.tipo,
        nroNota: note.nroNota,
        nit: note.nitCiCex,
        nombre: note.nombreRazonSocial,
        fechaNota: note.fechaNota,
        total: Number(note.totalDevolucion ?? note.totalFactura ?? 0),
        fechaFactura: note.fechaFactura,
        facturaNo: note.facturaNo,
        totalOriginal: Number(note.totalFactura ?? 0),
        estado: note.estado,
      })),
    });
  }

  // Sin límite: los totales de cada informe salen de estas filas.
  const invoiceQuery = {
    where: {
      sucursalId: { in: branchIds },
      fecha: range,
      estado: { in: ["EMITIDA", "ANULADA"] },
      ...(search
        ? {
            OR: [
              { numeroFactura: contains },
              { nombreCliente: contains },
              { nitCi: contains },
              { detalles: { some: { producto: { OR: [{ nombre: contains }, { codigo: contains }] } } } },
              ...(report === "record-ventas" ? [{ usuario: { OR: [{ nombre: contains }, { apellidos: contains }] } }] : []),
            ],
          }
        : {}),
    },
    orderBy: [{ fecha: "desc" }, { id: "desc" }],
    select: {
      id: true,
      numeroFactura: true,
      fecha: true,
      estado: true,
      nombreCliente: true,
      nitCi: true,
      idCliente: true,
      montoTotal: true,
      descuento: true,
      usuario: { select: { nombre: true, apellidos: true } },
      detalles: {
        orderBy: { id: "asc" },
        select: {
          id: true,
          idProducto: true,
          cantidad: true,
          precioUnitario: true,
          subtotal: true,
          producto: { select: { codigo: true, nombre: true, presentacion: true, marca: { select: { nombre: true } } } },
        },
      },
    },
  } satisfies Prisma.FacturaFindManyArgs;

  if (report === "record-ventas") {
    // Se cuentan todas las ventas del período: la base suma los productos.
    const emitted = { ...invoiceQuery.where, estado: "EMITIDA" };
    const [sales, lines] = await Promise.all([
      prisma.factura.findMany({
        where: emitted,
        orderBy: invoiceQuery.orderBy,
        select: { fecha: true, idCliente: true, nombreCliente: true, nitCi: true, montoTotal: true, cliente: { select: { nombre: true, nitCi: true } } },
      }),
      prisma.detalleFactura.groupBy({
        by: ["idProducto"],
        where: { factura: emitted },
        _sum: { cantidad: true, subtotal: true },
        orderBy: { _sum: { subtotal: "desc" } },
        take: 10,
      }),
    ]);
    const names = new Map((await prisma.producto.findMany({
      where: { id: { in: lines.map((line) => line.idProducto) } },
      select: { id: true, nombre: true },
    })).map((product) => [product.id, product.nombre]));
    const customers = new Map<number, { nombre: string; nit: string; compras: number; monto: number }>();
    const days = new Map<string, { fecha: string; facturas: number; monto: number }>();
    for (const invoice of sales) {
      const total = Number(invoice.montoTotal);
      const fecha = boliviaDay.format(invoice.fecha);
      const day = days.get(fecha) ?? { fecha, facturas: 0, monto: 0 };
      days.set(fecha, { fecha, facturas: day.facturas + 1, monto: day.monto + total });
      if (invoice.idCliente !== null) {
        const customer = customers.get(invoice.idCliente) ?? { nombre: invoice.cliente?.nombre ?? invoice.nombreCliente ?? "", nit: invoice.cliente?.nitCi ?? invoice.nitCi ?? "", compras: 0, monto: 0 };
        customers.set(invoice.idCliente, { ...customer, compras: customer.compras + 1, monto: customer.monto + total });
      }
    }
    return NextResponse.json({
      branches,
      products: lines.map((line) => ({
        nombre: names.get(line.idProducto) ?? "",
        cantidad: Number(line._sum.cantidad ?? 0),
        monto: Number(line._sum.subtotal ?? 0),
      })),
      customers: [...customers.values()].sort((a, b) => b.monto - a.monto).slice(0, 10),
      days: [...days.values()].sort((a, b) => a.fecha.localeCompare(b.fecha)),
    });
  }

  const invoices = await prisma.factura.findMany(invoiceQuery);

  const profitSetting = await prisma.configuracion.findUnique({ where: { clave: "reportes_utilidad_porcentaje" }, select: { valor: true } });

  return NextResponse.json({
    branches,
    // CHAVIX usa un 15 % fijo; en ORBIX se puede cambiar en Configuraciones.
    utilidadPorcentaje: Number(profitSetting?.valor || 15),
    rows: invoices.map((invoice) => {
      // El descuento de toda la venta se reparte entre sus líneas; la última lleva el resto.
      const discountCents = Math.round(Number(invoice.descuento) * 100);
      const linesCents = invoice.detalles.reduce((total, line) => total + Math.round(Number(line.subtotal) * 100), 0);
      let remainingCents = discountCents;
      return {
      id: invoice.id,
      numeroFactura: invoice.numeroFactura ?? `F-${String(invoice.id).padStart(6, "0")}`,
      fecha: invoice.fecha,
      estado: invoice.estado,
      nit: invoice.nitCi,
      nombre: invoice.nombreCliente,
      total: Number(invoice.montoTotal),
      descuento: Number(invoice.descuento),
      responsable: fullName(invoice.usuario),
      detalles: invoice.detalles.map((line, index) => {
        const lineCents = Math.round(Number(line.subtotal) * 100);
        const shareCents = index === invoice.detalles.length - 1 || linesCents <= 0
          ? remainingCents
          : Math.min(remainingCents, Math.round((discountCents * lineCents) / linesCents));
        remainingCents -= shareCents;
        const subtotal = (lineCents - shareCents) / 100;
        const gross = Math.round(Number(line.cantidad) * Number(line.precioUnitario) * 100) / 100;
        const discount = Math.max(0, Math.round((gross - subtotal) * 100) / 100);
        return {
          id: line.id,
          codigo: line.producto.codigo,
          nombre: line.producto.nombre,
          presentacion: line.producto.presentacion,
          marca: line.producto.marca?.nombre ?? null,
          cantidad: Number(line.cantidad),
          precio: Number(line.precioUnitario),
          totalVenta: gross,
          descuentoPorcentaje: gross > 0 ? Math.round((discount / gross) * 10000) / 100 : 0,
          descuentoMonto: discount,
          total: subtotal,
        };
      }),
      };
    }),
  });
}
