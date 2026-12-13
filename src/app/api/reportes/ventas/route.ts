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
      take: 500,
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
      take: 500,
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

  const invoices = await prisma.factura.findMany({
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
            ],
          }
        : {}),
    },
    orderBy: [{ fecha: "desc" }, { id: "desc" }],
    take: 500,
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
  });

  if (report === "record-ventas") {
    const products = new Map<number, { nombre: string; cantidad: number; monto: number }>();
    const customers = new Map<number, { nombre: string; nit: string; compras: number; monto: number }>();
    const days = new Map<string, { fecha: string; facturas: number; monto: number }>();
    for (const invoice of invoices) {
      if (invoice.estado !== "EMITIDA") continue;
      const total = Number(invoice.montoTotal);
      const fecha = boliviaDay.format(invoice.fecha);
      const day = days.get(fecha) ?? { fecha, facturas: 0, monto: 0 };
      days.set(fecha, { fecha, facturas: day.facturas + 1, monto: day.monto + total });
      if (invoice.idCliente !== null) {
        const customer = customers.get(invoice.idCliente) ?? { nombre: invoice.nombreCliente ?? "", nit: invoice.nitCi ?? "", compras: 0, monto: 0 };
        customers.set(invoice.idCliente, { ...customer, compras: customer.compras + 1, monto: customer.monto + total });
      }
      for (const line of invoice.detalles) {
        const product = products.get(line.idProducto) ?? { nombre: line.producto.nombre, cantidad: 0, monto: 0 };
        products.set(line.idProducto, {
          nombre: product.nombre,
          cantidad: product.cantidad + Number(line.cantidad),
          monto: product.monto + Number(line.subtotal),
        });
      }
    }
    const top = <T extends { monto: number }>(items: Iterable<T>) => [...items].sort((a, b) => b.monto - a.monto).slice(0, 10);
    return NextResponse.json({
      branches,
      products: top(products.values()),
      customers: top(customers.values()),
      days: [...days.values()].sort((a, b) => a.fecha.localeCompare(b.fecha)),
    });
  }

  const profitSetting = await prisma.configuracion.findUnique({ where: { clave: "reportes_utilidad_porcentaje" }, select: { valor: true } });

  return NextResponse.json({
    branches,
    // CHAVIX usa un 15 % fijo; en ORBIX se puede cambiar en Configuraciones.
    utilidadPorcentaje: Number(profitSetting?.valor || 15),
    rows: invoices.map((invoice) => ({
      id: invoice.id,
      numeroFactura: invoice.numeroFactura ?? `F-${String(invoice.id).padStart(6, "0")}`,
      fecha: invoice.fecha,
      estado: invoice.estado,
      nit: invoice.nitCi,
      nombre: invoice.nombreCliente,
      total: Number(invoice.montoTotal),
      descuento: Number(invoice.descuento),
      responsable: fullName(invoice.usuario),
      detalles: invoice.detalles.map((line) => {
        const subtotal = Number(line.subtotal);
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
    })),
  });
}
