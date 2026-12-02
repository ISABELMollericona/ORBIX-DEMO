import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export async function GET(request: Request) {
  const access = await requirePermission("reportes", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const params = new URL(request.url).searchParams;
  const from = params.get("from");
  const to = params.get("to");
  const search = (params.get("search") ?? "").trim();
  const branchId = Number(params.get("branch"));

  const [branchAccess, user] = await Promise.all([
    getBranchAccess(access.userId),
    prisma.usuario.findFirst({
      where: { id: access.userId, estado: "ACTIVO" },
      select: { id: true },
    }),
  ]);
  if (!user || !branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  const branchIds = branchAccess.branchIds;
  const selectedIds =
    Number.isSafeInteger(branchId) && branchId > 0 && branchIds.includes(branchId)
      ? [branchId]
      : branchIds;

  const start = from && /^\d{4}-\d{2}-\d{2}$/.test(from)
    ? new Date(`${from}T00:00:00-04:00`)
    : new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  const end = to && /^\d{4}-\d{2}-\d{2}$/.test(to)
    ? new Date(`${to}T23:59:59-04:00`)
    : new Date();

  if (selectedIds.length === 0) {
    return NextResponse.json({
      branches,
      sales: { count: 0, total: 0, invoices: [] },
      purchases: { count: 0, total: 0, paid: 0, balance: 0, records: [] },
      inventory: { products: 0, units: 0, costValue: 0, lowStock: 0, outOfStock: 0, rows: [] },
      receivables: { count: 0, debt: 0, paid: 0, balance: 0, rows: [] },
      payables: { count: 0, debt: 0, paid: 0, balance: 0, rows: [] },
    });
  }

  const textFilter = search
    ? {
        OR: [
          { numeroFactura: { contains: search, mode: "insensitive" as const } },
          { nombreCliente: { contains: search, mode: "insensitive" as const } },
          { nitCi: { contains: search, mode: "insensitive" as const } },
        ],
      }
    : {};

  const [sales, purchases, inventoryRows, receivables, payables] = await Promise.all([
    prisma.factura.findMany({
      where: {
        sucursalId: { in: selectedIds },
        fecha: { gte: start, lte: end },
        estado: { not: "ANULADA" },
        ...textFilter,
      },
      orderBy: { fecha: "desc" },
      take: 300,
      select: {
        id: true,
        numeroFactura: true,
        fecha: true,
        nombreCliente: true,
        nitCi: true,
        metodoPago: true,
        estado: true,
        montoTotal: true,
        descuento: true,
        usuario: { select: { nombre: true, apellidos: true } },
        detalles: {
          select: {
            id: true,
            cantidad: true,
            precioUnitario: true,
            subtotal: true,
            producto: {
              select: {
                codigo: true,
                nombre: true,
                presentacion: true,
                marca: { select: { nombre: true } },
              },
            },
          },
        },
      },
    }),
    prisma.compra.findMany({
      where: {
        sucursalId: { in: selectedIds },
        createdAt: { gte: start, lte: end },
        ...(search
          ? {
              OR: [
                { nroFactura: { contains: search, mode: "insensitive" as const } },
                { razonSocial: { contains: search, mode: "insensitive" as const } },
                { nitProveedor: { contains: search, mode: "insensitive" as const } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 300,
      select: {
        id: true,
        nroFactura: true,
        createdAt: true,
        razonSocial: true,
        nitProveedor: true,
        estado: true,
        totalPagar: true,
        totalPagado: true,
        totalSaldo: true,
      },
    }),
    prisma.producto.findMany({
      where: {
        estado: "ACTIVO",
        controlInventario: true,
        ...(search
          ? {
              OR: [
                { nombre: { contains: search, mode: "insensitive" as const } },
                { codigo: { contains: search, mode: "insensitive" as const } },
                { codigoBarras: { contains: search, mode: "insensitive" as const } },
              ],
            }
          : {}),
      },
      take: 500,
      select: {
        id: true,
        nombre: true,
        codigo: true,
        codigoBarras: true,
        precioCompra: true,
        cantMinInventario: true,
        stock: { where: { sucursalId: { in: selectedIds } }, select: { cantidadDisponible: true } },
      },
    }),
    prisma.cuentasPorCobrar.findMany({
      where: {
        estado: { in: ["PENDIENTE", "PARCIAL"] },
      },
      orderBy: { createdAt: "desc" },
      take: 300,
      select: {
        id: true,
        idFactura: true,
        monto: true,
        montoPagado: true,
        saldo: true,
        fechaVencimiento: true,
        estado: true,
        createdAt: true,
      },
    }),
    prisma.cuentasPorPagar.findMany({
      where: { estado: { in: ["PENDIENTE", "PARCIAL"] } },
      orderBy: { createdAt: "desc" },
      take: 300,
      select: {
        id: true,
        idCompra: true,
        monto: true,
        montoPagado: true,
        saldo: true,
        fechaVencimiento: true,
        estado: true,
        createdAt: true,
      },
    }),
  ]);

  const saleRows = sales.map((row) => {
    const discountCents = Math.round(Number(row.descuento) * 100);
    const detailSubtotalCents = row.detalles.reduce(
      (sum, detail) => sum + Math.round(Number(detail.subtotal) * 100),
      0,
    );
    let remainingDiscountCents = discountCents;
    const details = row.detalles.map((detail, index) => {
      const subtotalCents = Math.round(Number(detail.subtotal) * 100);
      const allocatedDiscountCents = index === row.detalles.length - 1
        ? remainingDiscountCents
        : detailSubtotalCents > 0
          ? Math.min(remainingDiscountCents, Math.round(discountCents * subtotalCents / detailSubtotalCents))
          : 0;
      remainingDiscountCents -= allocatedDiscountCents;
      const grossCents = Math.round(Number(detail.precioUnitario) * 100 * Number(detail.cantidad));
      const totalCents = Math.max(0, subtotalCents - allocatedDiscountCents);
      const lineDiscountCents = Math.max(0, grossCents - totalCents);
      return {
        id: detail.id,
        codigo: detail.producto.codigo,
        nombre: detail.producto.nombre,
        presentacion: detail.producto.presentacion,
        marca: detail.producto.marca?.nombre ?? "",
        cantidad: Number(detail.cantidad),
        precioUnitario: Number(detail.precioUnitario),
        totalVenta: grossCents / 100,
        descuentoPorcentaje: grossCents > 0 ? Math.round(lineDiscountCents / grossCents * 10000) / 100 : 0,
        descuentoMonto: lineDiscountCents / 100,
        total: totalCents / 100,
      };
    });
    return {
      id: row.id,
      numeroFactura: row.numeroFactura,
      fecha: row.fecha,
      nombreCliente: row.nombreCliente,
      nitCi: row.nitCi,
      metodoPago: row.metodoPago,
      estado: row.estado,
      montoTotal: Number(row.montoTotal),
      responsable: `${row.usuario.nombre} ${row.usuario.apellidos ?? ""}`.trim(),
      detalles: details,
    };
  });
  const purchaseRows = purchases.map((row) => ({
    ...row,
    totalPagar: Number(row.totalPagar),
    totalPagado: Number(row.totalPagado),
    totalSaldo: Number(row.totalSaldo),
  }));
  const inventory = inventoryRows.map((row) => {
    const units = row.stock.reduce((sum, item) => sum + Number(item.cantidadDisponible), 0);
    const minimum = row.cantMinInventario ?? 0;
    return {
      id: row.id,
      nombre: row.nombre,
      codigo: row.codigoBarras ?? row.codigo,
      units,
      minimum,
      costValue: units * Number(row.precioCompra),
      state: units <= 0 ? "SIN_STOCK" : units <= minimum ? "BAJO" : "NORMAL",
    };
  });
  const receivableRows = [];
  if (receivables.length) {
    const invoiceIds = receivables.map((row) => row.idFactura).filter((id): id is number => id !== null);
    const invoices = invoiceIds.length
      ? await prisma.factura.findMany({
          where: { id: { in: invoiceIds }, sucursalId: { in: selectedIds } },
          select: { id: true, numeroFactura: true, nombreCliente: true, fecha: true },
        })
      : [];
    const invoiceById = new Map(invoices.map((invoice) => [invoice.id, invoice]));
    for (const row of receivables) {
      const invoice = row.idFactura ? invoiceById.get(row.idFactura) : undefined;
      if (!invoice) continue;
      const matches = !search
        || invoice.numeroFactura?.toLowerCase().includes(search.toLowerCase())
        || invoice.nombreCliente?.toLowerCase().includes(search.toLowerCase());
      if (!matches) continue;
      receivableRows.push({
        id: row.id,
        invoice: invoice.numeroFactura ?? `#${row.idFactura}`,
        customer: invoice.nombreCliente ?? "Cliente general",
        date: invoice.fecha,
        debt: Number(row.monto),
        paid: Number(row.montoPagado),
        balance: Number(row.saldo),
        dueDate: row.fechaVencimiento,
        status: row.estado,
      });
    }
  }

  const payableRows = [];
  if (payables.length) {
    const purchaseIds = payables.map((row) => row.idCompra).filter((id): id is number => id !== null);
    const linkedPurchases = purchaseIds.length
      ? await prisma.compra.findMany({
          where: { id: { in: purchaseIds }, sucursalId: { in: selectedIds } },
          select: { id: true, nroFactura: true, razonSocial: true, createdAt: true },
        })
      : [];
    const purchaseById = new Map(linkedPurchases.map((purchase) => [purchase.id, purchase]));
    for (const row of payables) {
      const purchase = row.idCompra ? purchaseById.get(row.idCompra) : undefined;
      if (!purchase) continue;
      const matches = !search
        || purchase.nroFactura?.toLowerCase().includes(search.toLowerCase())
        || purchase.razonSocial?.toLowerCase().includes(search.toLowerCase());
      if (!matches) continue;
      payableRows.push({
        id: row.id,
        purchase: purchase.nroFactura ?? `#${purchase.id}`,
        supplier: purchase.razonSocial ?? "Proveedor no disponible",
        date: purchase.createdAt,
        debt: Number(row.monto),
        paid: Number(row.montoPagado),
        balance: Number(row.saldo),
        dueDate: row.fechaVencimiento,
        status: row.estado,
      });
    }
  }

  const salesTotal = saleRows.reduce((sum, row) => sum + row.montoTotal, 0);
  const purchaseTotal = purchaseRows.reduce((sum, row) => sum + row.totalPagar, 0);
  const purchasePaid = purchaseRows.reduce((sum, row) => sum + row.totalPagado, 0);
  const purchaseBalance = purchaseRows.reduce((sum, row) => sum + row.totalSaldo, 0);

  return NextResponse.json({
    branches,
    sales: { count: saleRows.length, total: salesTotal, invoices: saleRows },
    purchases: {
      count: purchaseRows.length,
      total: purchaseTotal,
      paid: purchasePaid,
      balance: purchaseBalance,
      records: purchaseRows,
    },
    inventory: {
      products: inventory.length,
      units: inventory.reduce((sum, row) => sum + row.units, 0),
      costValue: inventory.reduce((sum, row) => sum + row.costValue, 0),
      lowStock: inventory.filter((row) => row.state === "BAJO").length,
      outOfStock: inventory.filter((row) => row.state === "SIN_STOCK").length,
      rows: inventory,
    },
    receivables: {
      count: receivableRows.length,
      debt: receivableRows.reduce((sum, row) => sum + row.debt, 0),
      paid: receivableRows.reduce((sum, row) => sum + row.paid, 0),
      balance: receivableRows.reduce((sum, row) => sum + row.balance, 0),
      rows: receivableRows,
    },
    payables: {
      count: payableRows.length,
      debt: payableRows.reduce((sum, row) => sum + row.debt, 0),
      paid: payableRows.reduce((sum, row) => sum + row.paid, 0),
      balance: payableRows.reduce((sum, row) => sum + row.balance, 0),
      rows: payableRows,
    },
  });
}
