import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { BarChart3, ReceiptText, ShoppingBag, TrendingUp } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export const dynamic = "force-dynamic";

const money = new Intl.NumberFormat("es-BO", {
  style: "currency",
  currency: "BOB",
});

export default async function ReportsPage() {
  if (!process.env.DATABASE_URL) {
    return (
      <div className="space-y-7">
        <PageHeader />
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          Conecta PostgreSQL en Neon para consultar ventas y compras reales.
        </div>
      </div>
    );
  }

  const access = await requirePermission("reportes", "VER");
  if ("error" in access) {
    if (access.status === 401) redirect("/login");
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
        {access.error}
      </div>
    );
  }
  const { userId } = access;
  const user = await prisma.usuario.findFirst({
    where: { id: userId, estado: "ACTIVO" },
    select: { id: true },
  });
  if (!user) redirect("/login");

  const memberships = await prisma.sucursalUsuario.findMany({
    where: { usuarioId: userId, sucursal: { estado: 1 } },
    select: { sucursalId: true },
  });
  const branchIds = memberships.map(({ sucursalId }) => sucursalId);
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);
  const startOfPreviousMonth = new Date(startOfMonth);
  startOfPreviousMonth.setMonth(startOfPreviousMonth.getMonth() - 1);

  const salesWhere = {
    sucursalId: { in: branchIds },
    fecha: { gte: startOfMonth },
    estado: { not: "ANULADA" },
  };
  const [sales, purchases, previousSales, previousPurchases, topSelling, salesByPayment, salesByBranch, branches] = await Promise.all([
    prisma.factura.aggregate({
      where: salesWhere,
      _sum: { montoTotal: true },
      _count: { _all: true },
    }),
    prisma.compra.aggregate({
      where: { sucursalId: { in: branchIds }, createdAt: { gte: startOfMonth }, estado: "ACTIVA" },
      _sum: { totalPagar: true },
      _count: { _all: true },
    }),
    prisma.factura.aggregate({
      where: {
        sucursalId: { in: branchIds },
        fecha: { gte: startOfPreviousMonth, lt: startOfMonth },
        estado: { not: "ANULADA" },
      },
      _sum: { montoTotal: true },
      _count: { _all: true },
    }),
    prisma.compra.aggregate({
      where: {
        sucursalId: { in: branchIds },
        createdAt: { gte: startOfPreviousMonth, lt: startOfMonth },
        estado: "ACTIVA",
      },
      _sum: { totalPagar: true },
      _count: { _all: true },
    }),
    prisma.detalleFactura.groupBy({
      by: ["idProducto"],
      where: {
        factura: salesWhere,
      },
      _sum: { cantidad: true, subtotal: true },
      orderBy: { _sum: { subtotal: "desc" } },
      take: 10,
    }),
    prisma.factura.groupBy({
      by: ["metodoPago"],
      where: salesWhere,
      _sum: { montoTotal: true },
      _count: { _all: true },
      orderBy: { _sum: { montoTotal: "desc" } },
    }),
    prisma.factura.groupBy({
      by: ["sucursalId"],
      where: salesWhere,
      _sum: { montoTotal: true },
      _count: { _all: true },
      orderBy: { _sum: { montoTotal: "desc" } },
    }),
    prisma.sucursal.findMany({
      where: { id: { in: branchIds } },
      select: { id: true, nombre: true },
    }),
  ]);

  const productIds = topSelling.map(({ idProducto }) => idProducto);
  const productNames = productIds.length
    ? await prisma.producto.findMany({
        where: { id: { in: productIds } },
        select: { id: true, nombre: true },
      })
    : [];
  const nameById = new Map(productNames.map((product) => [product.id, product.nombre]));
  const branchNameById = new Map(branches.map((branch) => [branch.id, branch.nombre]));
  const paymentNames: Record<string, string> = {
    EFECTIVO: "Efectivo",
    TARJETA: "Tarjeta",
    TRANSFERENCIA: "Transferencia",
    DEPOSITO: "Depósito",
    MIXTO: "Pago mixto",
    CREDITO: "Crédito",
  };

  const cards = [
    {
      label: "Ventas del mes",
      value: money.format(Number(sales._sum.montoTotal ?? 0)),
      detail: `${sales._count._all} comprobantes`,
      icon: TrendingUp,
    },
    {
      label: "Compras del mes",
      value: money.format(Number(purchases._sum.totalPagar ?? 0)),
      detail: `${purchases._count._all} recepciones`,
      icon: ShoppingBag,
    },
    {
      label: "Margen bruto estimado",
      value: money.format(
        Number(sales._sum.montoTotal ?? 0) - Number(purchases._sum.totalPagar ?? 0),
      ),
      detail: "Ventas menos compras del mes",
      icon: TrendingUp,
    },
    {
      label: "Comparación con mes anterior",
      value: money.format(
        Number(sales._sum.montoTotal ?? 0) - Number(previousSales._sum.montoTotal ?? 0),
      ),
      detail: `Mes anterior: ${money.format(Number(previousSales._sum.montoTotal ?? 0))} ventas · ${money.format(Number(previousPurchases._sum.totalPagar ?? 0))} compras`,
      icon: BarChart3,
    },
  ];

  return (
    <div className="space-y-7">
      <PageHeader />
      <section className="grid gap-4 sm:grid-cols-2">
        {cards.map(({ label, value, detail, icon: Icon }) => (
          <article key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">{label}</span>
              <span className="grid size-9 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
                <Icon size={17} />
              </span>
            </div>
            <p className="mt-4 text-2xl font-bold tracking-tight text-slate-950">{value}</p>
            <p className="mt-1 text-xs text-slate-500">{detail}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-5 lg:grid-cols-2">
        <BreakdownPanel
          title="Ventas por forma de pago"
          description="Comprobantes no anulados del mes"
          emptyText="No hay ventas registradas en este período."
          hasData={salesByPayment.length > 0}
        >
          {salesByPayment.map((row) => (
            <BreakdownRow
              key={row.metodoPago}
              label={paymentNames[row.metodoPago] ?? row.metodoPago}
              count={row._count._all}
              amount={Number(row._sum.montoTotal ?? 0)}
              total={Number(sales._sum.montoTotal ?? 0)}
            />
          ))}
        </BreakdownPanel>
        <BreakdownPanel
          title="Ventas por sucursal"
          description="Solo sucursales asignadas a tu usuario"
          emptyText="No hay ventas registradas en tus sucursales."
          hasData={salesByBranch.length > 0}
        >
          {salesByBranch.map((row) => (
            <BreakdownRow
              key={row.sucursalId ?? "sin-sucursal"}
              label={row.sucursalId === null ? "Sin sucursal" : branchNameById.get(row.sucursalId) ?? `Sucursal #${row.sucursalId}`}
              count={row._count._all}
              amount={Number(row._sum.montoTotal ?? 0)}
              total={Number(sales._sum.montoTotal ?? 0)}
            />
          ))}
        </BreakdownPanel>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
          <BarChart3 size={17} className="text-emerald-700" />
          <div>
            <h2 className="font-semibold text-slate-900">Productos con más ventas</h2>
            <p className="mt-0.5 text-xs text-slate-500">Desde el inicio del mes · tus sucursales</p>
          </div>
        </div>
        {topSelling.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">Todavía no hay ventas para este período.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {topSelling.map((line, index) => (
              <div key={line.idProducto} className="flex items-center gap-4 px-5 py-3.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-xs font-semibold text-slate-500">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">
                  {nameById.get(line.idProducto) ?? `Producto #${line.idProducto}`}
                </span>
                <span className="hidden items-center gap-1 text-xs text-slate-500 sm:inline-flex">
                  <ReceiptText size={13} />
                  {Number(line._sum.cantidad ?? 0).toLocaleString("es-BO")} unidades
                </span>
                <span className="text-sm font-semibold tabular-nums text-slate-900">
                  {money.format(Number(line._sum.subtotal ?? 0))}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function BreakdownPanel({
  title,
  description,
  emptyText,
  hasData,
  children,
}: {
  title: string;
  description: string;
  emptyText: string;
  hasData: boolean;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="border-b border-slate-100 px-5 py-4">
        <h2 className="font-semibold text-slate-900">{title}</h2>
        <p className="mt-1 text-xs text-slate-500">{description}</p>
      </header>
      {hasData ? (
        <div className="divide-y divide-slate-100">{children}</div>
      ) : (
        <p className="px-5 py-8 text-center text-sm text-slate-500">{emptyText}</p>
      )}
    </section>
  );
}

function BreakdownRow({
  label,
  count,
  amount,
  total,
}: {
  label: string;
  count: number;
  amount: number;
  total: number;
}) {
  const share = total > 0 ? (amount / total) * 100 : 0;
  return (
    <div className="flex items-center gap-3 px-5 py-3.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-800">{label}</p>
        <p className="mt-1 text-xs text-slate-500">{count} comprobantes · {share.toFixed(1)}%</p>
      </div>
      <span className="text-sm font-semibold tabular-nums text-slate-900">{money.format(amount)}</span>
    </div>
  );
}

function PageHeader() {
  return (
    <header>
      <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">
        Análisis comercial
      </p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Reportes</h1>
      <p className="mt-2 text-sm text-slate-500">
        Actividad mensual y productos con más ventas en las sucursales asignadas.
      </p>
    </header>
  );
}
