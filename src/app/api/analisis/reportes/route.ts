import { NextResponse } from "next/server";
import { dayEnd, dayStart, getAnalysisScope } from "@/lib/analysis-scope";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

// Los 11 reportes de ReportesAvanzadosController de CHAVIX.
type Tone = "success" | "warning" | "danger" | "info" | "primary";
type Cell = string | number | { t: string | number; tone?: Tone; badge?: boolean; bold?: boolean };

const bs = (value: number) => `Bs. ${value.toFixed(2)}`;
const num = (value: unknown) => Number(value ?? 0);
const sum = <T>(items: T[], pick: (item: T) => number) => items.reduce((total, item) => total + pick(item), 0);
const table = (title: string, headers: string[], rows: Cell[][], banner?: { count: number; countText: string; value: string; valueText: string }) =>
  ({ kind: "table" as const, title, headers, rows, banner });

type Range = { from: string; to: string; branchIds: number[] };

const salesWhere = ({ from, to, branchIds }: Range) => ({
  sucursalId: { in: branchIds },
  estado: { not: "ANULADA" },
  fecha: { gte: dayStart(from), lte: dayEnd(to) },
});

// Ventas del período agrupadas por producto (costo = precio de compra del producto).
async function salesByProduct(range: Range) {
  const lines = await prisma.detalleFactura.findMany({
    where: { factura: salesWhere(range) },
    select: { idFactura: true, idProducto: true, cantidad: true, subtotal: true, factura: { select: { total: true } }, producto: { select: { nombre: true, precioCompra: true } } },
  });
  // El descuento general está en la factura, no en las líneas: se reparte en proporción para que el ingreso sea lo cobrado.
  const gross = new Map<number, number>();
  for (const line of lines) gross.set(line.idFactura, (gross.get(line.idFactura) ?? 0) + num(line.subtotal));
  const byProduct = new Map<number, { id: number; nombre: string; costo: number; unidades: number; ingresos: number }>();
  for (const line of lines) {
    const item = byProduct.get(line.idProducto)
      ?? { id: line.idProducto, nombre: line.producto.nombre, costo: num(line.producto.precioCompra), unidades: 0, ingresos: 0 };
    item.unidades += num(line.cantidad);
    const invoiceGross = gross.get(line.idFactura) ?? 0;
    item.ingresos += invoiceGross > 0 ? (num(line.subtotal) * num(line.factura.total)) / invoiceGross : 0;
    byProduct.set(line.idProducto, item);
  }
  return [...byProduct.values()];
}

const productsWithStock = (branchIds: number[]) =>
  prisma.producto.findMany({
    where: { estado: "ACTIVO" },
    select: {
      id: true,
      nombre: true,
      precioCompra: true,
      stock: { where: { sucursalId: { in: branchIds } }, select: { cantidadDisponible: true } },
      subcategoria: { select: { categoria: { select: { id: true, nombre: true } } } },
      categoria: { select: { id: true, nombre: true } },
    },
  });
const stockOf = (product: { stock: Array<{ cantidadDisponible: unknown }> }) => sum(product.stock, (row) => num(row.cantidadDisponible));

// Movimientos de caja registrados a mano (los automáticos llevan referencia).
async function manualCash({ from, to, branchIds }: Range, tipo: "INGRESO" | "EGRESO") {
  const result = await prisma.cobroIngreso.aggregate({
    where: { tipo, referencia: null, sucursalId: { in: branchIds }, createdAt: { gte: dayStart(from), lte: dayEnd(to) } },
    _sum: { monto: true },
  });
  return num(result._sum.monto);
}

async function salesTotal(range: Range) {
  const result = await prisma.factura.aggregate({ where: salesWhere(range), _sum: { total: true } });
  return num(result._sum.total);
}

const utcDays = (from: string, to: string) => ({ gte: new Date(`${from}T00:00:00.000Z`), lte: new Date(`${to}T23:59:59.999Z`) });
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());

const reports = {
  "ventas-vendedor": async (range: Range) => {
    const groups = await prisma.factura.groupBy({ by: ["idUsuario"], where: salesWhere(range), _sum: { total: true }, _count: { _all: true } });
    const users = await prisma.usuario.findMany({
      where: { id: { in: groups.map((group) => group.idUsuario) } },
      select: { id: true, nombre: true, apellidos: true },
    });
    const names = new Map(users.map((user) => [user.id, `${user.nombre} ${user.apellidos ?? ""}`.trim()]));
    return table(
      "Reporte de Vendedores",
      ["Vendedor", "Total Facturas", "Monto Total", "Promedio", "Comisión (5%)"],
      groups
        .sort((a, b) => num(b._sum.total) - num(a._sum.total))
        .map((group) => {
          const total = num(group._sum.total);
          return [names.get(group.idUsuario) ?? "Sin asignar", group._count._all, bs(total), bs(total / group._count._all), { t: bs(total * 0.05), tone: "success", bold: true }];
        }),
    );
  },

  "top-10": async (range: Range) => {
    const items = (await salesByProduct(range)).sort((a, b) => b.unidades - a.unidades).slice(0, 10);
    return table(
      "Top 10 Productos Más Vendidos",
      ["#", "Producto", "Cantidad Vendida", "Ingresos", "Precio Unitario"],
      items.map((item, index) => [
        { t: index + 1, tone: "primary", badge: true },
        item.nombre,
        item.unidades,
        { t: bs(item.ingresos), bold: true },
        bs(item.unidades ? item.ingresos / item.unidades : 0),
      ]),
    );
  },

  margenes: async (range: Range) => {
    const items = (await salesByProduct(range)).map((item) => {
      const price = item.unidades ? item.ingresos / item.unidades : 0;
      return { ...item, price, margin: price > 0 ? ((price - item.costo) / price) * 100 : 0 };
    });
    return table(
      "Análisis de Márgenes de Ganancia",
      ["Producto", "Costo Unitario", "Precio Venta", "Ganancia Unit.", "Margen %"],
      items
        .sort((a, b) => b.margin - a.margin)
        .map((item) => [
          item.nombre,
          bs(item.costo),
          bs(item.price),
          bs(item.price - item.costo),
          { t: `${item.margin.toFixed(2)}%`, tone: item.margin > 30 ? "success" : item.margin > 15 ? "warning" : "danger", badge: true },
        ]),
    );
  },

  clientes: async (range: Range) => {
    const invoices = await prisma.factura.findMany({
      where: salesWhere(range),
      select: { id: true, total: true, nombreCliente: true, cliente: { select: { nombre: true } } },
    });
    const debts = await prisma.cuentasPorCobrar.findMany({
      where: { idFactura: { in: invoices.map((invoice) => invoice.id) } },
      select: { idFactura: true, montoPagado: true, saldo: true },
    });
    const debtByInvoice = new Map(debts.map((debt) => [debt.idFactura, debt]));
    const clients = new Map<string, { facturas: number; total: number; pagado: number; saldo: number }>();
    for (const invoice of invoices) {
      const name = invoice.cliente?.nombre || invoice.nombreCliente || "Sin nombre";
      const item = clients.get(name) ?? { facturas: 0, total: 0, pagado: 0, saldo: 0 };
      const debt = debtByInvoice.get(invoice.id);
      item.facturas += 1;
      item.total += num(invoice.total);
      // Sin cuenta por cobrar la venta quedó pagada al contado.
      item.pagado += debt ? num(debt.montoPagado) : num(invoice.total);
      item.saldo += debt ? num(debt.saldo) : 0;
      clients.set(name, item);
    }
    return table(
      "Ventas por Cliente",
      ["Cliente", "Total Facturas", "Monto Total", "Pagado", "Saldo Deudor", "Estado"],
      [...clients]
        .sort((a, b) => b[1].saldo - a[1].saldo || b[1].total - a[1].total)
        .slice(0, 200)
        .map(([name, item]) => {
          const paid = Math.abs(item.saldo) < 0.005;
          return [
            name,
            item.facturas,
            { t: bs(item.total), bold: true },
            { t: bs(item.pagado), tone: "success" },
            { t: bs(item.saldo), tone: "danger", bold: true },
            { t: paid ? "PAGADO" : "PENDIENTE", tone: paid ? "success" : "warning", badge: true },
          ];
        }),
    );
  },

  "sin-movimiento": async ({ branchIds }: Range) => {
    const limit = new Date();
    limit.setMonth(limit.getMonth() - 6);
    const products = await prisma.producto.findMany({
      where: { estado: "ACTIVO", movimientos: { none: { createdAt: { gte: limit } } }, stock: { some: { sucursalId: { in: branchIds } } } },
      select: { nombre: true, precioCompra: true, stock: { where: { sucursalId: { in: branchIds } }, select: { cantidadDisponible: true } } },
    });
    const items = products
      .map((product) => ({ nombre: product.nombre, stock: stockOf(product), costo: num(product.precioCompra) }))
      .filter((item) => item.stock > 0)
      .sort((a, b) => b.stock * b.costo - a.stock * a.costo);
    return table(
      "Productos sin Movimiento (últimos 6 meses)",
      ["Producto", "Stock Actual", "Costo Unitario", "Valor Total"],
      items.map((item) => [item.nombre, item.stock, bs(item.costo), { t: bs(item.stock * item.costo), tone: "danger", bold: true }]),
      { count: items.length, countText: "productos identificados", value: bs(sum(items, (item) => item.stock * item.costo)), valueText: "en stock inmovilizado" },
    );
  },

  vencible: async ({ branchIds }: Range) => {
    const start = Date.parse(`${today()}T00:00:00Z`);
    const lots = await prisma.lote.findMany({
      where: {
        estado: "ACTIVO",
        producto: { estado: "ACTIVO" },
        sucursalId: { in: branchIds },
        fechaVencimiento: { gte: new Date(start), lt: new Date(start + 61 * 86_400_000) },
      },
      orderBy: { fechaVencimiento: "asc" },
      select: { numeroLote: true, fechaVencimiento: true, producto: { select: { nombre: true, precioCompra: true } }, stockLotes: { select: { cantidad: true } } },
    });
    const items = lots
      .map((lot) => ({
        lote: lot.numeroLote,
        nombre: lot.producto.nombre,
        cantidad: sum(lot.stockLotes, (row) => num(row.cantidad)),
        dias: Math.floor((lot.fechaVencimiento!.getTime() - start) / 86_400_000),
        costo: num(lot.producto.precioCompra),
      }))
      .filter((item) => item.cantidad > 0);
    return table(
      "Stock Vencible (próximos 60 días)",
      ["Lote", "Producto", "Cantidad", "Días p/ Vencer", "Valor Lote"],
      items.map((item) => [
        item.lote,
        item.nombre,
        item.cantidad,
        { t: `${item.dias} días`, tone: item.dias <= 7 ? "danger" : item.dias <= 30 ? "warning" : "info", badge: true },
        bs(item.cantidad * item.costo),
      ]),
      { count: items.length, countText: "lotes identificados", value: bs(sum(items, (item) => item.cantidad * item.costo)), valueText: "en riesgo" },
    );
  },

  categorias: async ({ branchIds }: Range) => {
    const categories = new Map<number, { nombre: string; productos: number; cantidad: number; valor: number }>();
    for (const product of await productsWithStock(branchIds)) {
      const category = product.subcategoria?.categoria ?? product.categoria;
      const item = categories.get(category?.id ?? 0) ?? { nombre: category?.nombre ?? "Sin categoría", productos: 0, cantidad: 0, valor: 0 };
      const stock = stockOf(product);
      item.productos += 1;
      item.cantidad += stock;
      item.valor += stock * num(product.precioCompra);
      categories.set(category?.id ?? 0, item);
    }
    const items = [...categories.values()].sort((a, b) => b.valor - a.valor);
    const total = sum(items, (item) => item.valor);
    return table(
      "Inventario por Categoría",
      ["Categoría", "Productos", "Cantidad Total", "Valor Costo", "% del Total"],
      items.map((item) => [
        item.nombre,
        item.productos,
        item.cantidad,
        { t: bs(item.valor), bold: true },
        { t: `${(total > 0 ? (item.valor / total) * 100 : 0).toFixed(1)}%`, tone: "primary", badge: true },
      ]),
    );
  },

  rotacion: async (range: Range) => {
    const days = Math.max(1, Math.round(Math.abs(Date.parse(range.to) - Date.parse(range.from)) / 86_400_000) + 1);
    const [sales, products] = await Promise.all([salesByProduct(range), productsWithStock(range.branchIds)]);
    const sold = new Map(sales.map((item) => [item.id, item.unidades]));
    const items = products
      .map((product) => {
        const units = sold.get(product.id) ?? 0;
        const stock = stockOf(product);
        const base = stock > 0 ? stock : Math.max(units, 1);
        return { nombre: product.nombre, units, stock, rate: units > 0 ? (units / base) * (365 / days) : 0 };
      })
      .filter((item) => item.units > 0 || item.stock > 0)
      .sort((a, b) => b.rate - a.rate)
      .slice(0, 300);
    return table(
      "Rotación de Inventario (Anual)",
      ["Producto", "Unidades Vendidas", "Stock Actual", "Rotación (veces/año)", "Estado"],
      items.map((item) => {
        const tone: Tone = item.rate >= 12 ? "success" : item.rate >= 6 ? "warning" : "danger";
        return [
          item.nombre,
          item.units,
          item.stock,
          { t: item.rate.toFixed(2), tone, badge: true },
          { t: item.rate >= 12 ? "Alto movimiento" : item.rate >= 6 ? "Normal" : "Bajo movimiento", tone },
        ];
      }),
    );
  },

  "p-l": async (range: Range) => {
    const [ingresos, sales, manual, costAccount] = await Promise.all([
      salesTotal(range),
      salesByProduct(range),
      manualCash(range, "EGRESO"),
      prisma.configuracion.findUnique({ where: { clave: "costo_ventas" }, select: { valor: true } }),
    ]);
    // El costo de ventas ya se resta aparte: su cuenta contable no se vuelve a sumar como gasto.
    // El libro diario de ORBIX no guarda sucursal.
    const journal = await prisma.detalleLibroDiario.aggregate({
      where: {
        activo: true,
        cuenta: { tipo: { startsWith: "GASTO" } },
        idCuenta: { not: Number(costAccount?.valor) || 0 },
        asiento: { estado: { not: "ANULADO" }, fecha: utcDays(range.from, range.to) },
      },
      _sum: { debe: true, haber: true },
    });
    const cogs = sum(sales, (item) => item.unidades * item.costo);
    const gastos = manual + num(journal._sum.debe) - num(journal._sum.haber);
    const bruta = ingresos - cogs;
    const operacional = bruta - gastos;
    const impuestos = ingresos * 0.03 + Math.max(0, operacional) * 0.25;
    return {
      kind: "pl" as const,
      title: "Estado de Resultados (P&L)",
      ingresos,
      cogs,
      bruta,
      margenBruto: ingresos > 0 ? (bruta / ingresos) * 100 : 0,
      gastos,
      operacional,
      margenOperacional: ingresos > 0 ? (operacional / ingresos) * 100 : 0,
      impuestos,
      neta: operacional - impuestos,
    };
  },

  "flujo-caja": async (range: Range) => {
    const [ventas, compras, ingresos, egresos] = await Promise.all([
      salesTotal(range),
      prisma.compra.aggregate({
        where: {
          estado: "ACTIVA",
          sucursalId: { in: range.branchIds },
          OR: [
            { fechaFactura: utcDays(range.from, range.to) },
            { fechaFactura: null, createdAt: { gte: dayStart(range.from), lte: dayEnd(range.to) } },
          ],
        },
        _sum: { totalPagar: true },
      }),
      manualCash(range, "INGRESO"),
      manualCash(range, "EGRESO"),
    ]);
    const entradas = ventas + ingresos;
    const salidas = num(compras._sum.totalPagar) + egresos;
    return {
      kind: "cash" as const,
      title: "Flujo de Caja",
      entradas,
      salidas,
      neto: entradas - salidas,
      variacion: entradas > 0 ? ((entradas - salidas) / entradas) * 100 : 0,
    };
  },

  rentabilidad: async (range: Range) => {
    const items = (await salesByProduct(range))
      .map((item) => {
        const cost = item.unidades * item.costo;
        const gain = item.ingresos - cost;
        return { ...item, cost, gain, margin: item.ingresos > 0 ? (gain / item.ingresos) * 100 : 0 };
      })
      .sort((a, b) => b.gain - a.gain)
      .slice(0, 100);
    return table(
      "Rentabilidad por Producto",
      ["Producto", "Unidades Vendidas", "Ingresos Totales", "Costo Total", "Ganancia Total", "Margen %"],
      items.map((item) => [
        item.nombre,
        item.unidades,
        { t: bs(item.ingresos), tone: "success", bold: true },
        bs(item.cost),
        { t: bs(item.gain), bold: true },
        { t: `${item.margin.toFixed(2)}%`, tone: item.margin > 25 ? "success" : item.margin > 10 ? "warning" : "danger", badge: true },
      ]),
    );
  },
};

export async function GET(request: Request) {
  const access = await requirePermission("reportes_cuentasporcobrar", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const params = new URL(request.url).searchParams;
  const scope = await getAnalysisScope(access.userId, params.get("ver"));
  if (!scope) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const company = await prisma.configuracion.findUnique({ where: { clave: "razon_social" }, select: { valor: true } });
  const base = { branches: scope.branches, view: scope.view, company: company?.valor || "ORBIX" };

  const type = params.get("tipo");
  if (!type) return NextResponse.json(base);
  const from = params.get("inicio");
  const to = params.get("fin");
  if (!Object.hasOwn(reports, type) || !dayStart(from) || !dayStart(to)) {
    return NextResponse.json({ error: "Reporte o fechas inválidos." }, { status: 400 });
  }
  const report = await reports[type as keyof typeof reports]({ from: from!, to: to!, branchIds: scope.branchIds });
  return NextResponse.json({ ...base, report });
}
