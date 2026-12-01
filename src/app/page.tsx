import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowDownRight, ArrowUpRight, CirclePlus, Package, ShoppingCart, Store } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export const dynamic = "force-dynamic";

const currency = new Intl.NumberFormat("es-BO", {
  style: "currency",
  currency: "BOB",
  maximumFractionDigits: 2,
});

const dateTime = new Intl.DateTimeFormat("es-BO", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/La_Paz",
});

export default async function DashboardPage() {
  const databaseConfigured = Boolean(process.env.DATABASE_URL);
  let metrics = {
    products: 0,
    branches: 0,
    salesCount: 0,
    salesTotal: 0,
    invoices: [] as Array<{
      id: number;
      numeroFactura: string | null;
      nombreCliente: string | null;
      montoTotal: number;
      fecha: Date;
    }>,
  };

  if (databaseConfigured) {
    const access = await requirePermission("dashboard", "VER");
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
    const since = new Date();
    since.setDate(since.getDate() - 7);
    const [products, branches, sales, invoices] = await Promise.all([
      prisma.producto.count({ where: { estado: "ACTIVO" } }),
      Promise.resolve(branchIds.length),
      prisma.factura.aggregate({
        where: {
          sucursalId: { in: branchIds },
          fecha: { gte: since },
          estado: { not: "ANULADA" },
        },
        _count: { _all: true },
        _sum: { montoTotal: true },
      }),
      prisma.factura.findMany({
        where: { sucursalId: { in: branchIds } },
        orderBy: { fecha: "desc" },
        take: 5,
        select: {
          id: true,
          numeroFactura: true,
          nombreCliente: true,
          montoTotal: true,
          fecha: true,
        },
      }),
    ]);

    metrics = {
      products,
      branches,
      salesCount: sales._count._all,
      salesTotal: Number(sales._sum.montoTotal ?? 0),
      invoices: invoices.map((invoice) => ({
        ...invoice,
        montoTotal: Number(invoice.montoTotal),
      })),
    };
  }

  const cards = [
    {
      label: "Ventas · últimos 7 días",
      value: databaseConfigured ? currency.format(metrics.salesTotal) : "—",
      detail: databaseConfigured
        ? `${metrics.salesCount} comprobantes emitidos`
        : "Conecta Neon para consultar ventas",
      icon: ShoppingCart,
      tone: "mint",
    },
    {
      label: "Productos activos",
      value: databaseConfigured ? metrics.products.toLocaleString("es-BO") : "—",
      detail: "Catálogo disponible para venta",
      icon: Package,
      tone: "blue",
    },
    {
      label: "Sucursales activas",
      value: databaseConfigured ? metrics.branches.toLocaleString("es-BO") : "—",
      detail: "Puntos de operación",
      icon: Store,
      tone: "amber",
    },
  ];

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">
            Panel de control
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
            Resumen de operaciones
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
            Ventas, catálogo y sucursales en un solo lugar.
          </p>
        </div>
        <Link
          href="/ventas"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800"
        >
          <CirclePlus size={17} />
          Nueva venta
        </Link>
      </section>

      {!databaseConfigured && (
        <section
          className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4"
          aria-live="polite"
        >
          <p className="font-semibold text-amber-950">
            Falta conectar la base de datos Neon
          </p>
          <p className="mt-1 text-sm leading-6 text-amber-900">
            Configura <code className="rounded bg-amber-100 px-1.5 py-0.5">.env</code> con tus
            URLs de Neon y ejecuta <code className="rounded bg-amber-100 px-1.5 py-0.5">npm run db:deploy</code>.
          </p>
        </section>
      )}

      <section className="grid gap-4 md:grid-cols-3">
        {cards.map(({ label, value, detail, icon: Icon, tone }) => (
          <article
            key={label}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex items-start justify-between">
              <p className="text-sm font-medium text-slate-500">{label}</p>
              <span className={`metric-icon metric-icon-${tone}`}>
                <Icon size={18} />
              </span>
            </div>
            <p className="mt-5 text-2xl font-semibold tracking-tight text-slate-950">
              {value}
            </p>
            <p className="mt-1 text-xs text-slate-500">{detail}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
        <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="font-semibold text-slate-900">Ventas recientes</h2>
              <p className="mt-1 text-xs text-slate-500">Últimos comprobantes registrados</p>
            </div>
            <Link href="/facturas" className="text-sm font-semibold text-emerald-700 hover:text-emerald-900">
              Ver todas
            </Link>
          </div>
          {metrics.invoices.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Comprobante</th>
                    <th className="px-5 py-3 font-medium">Cliente</th>
                    <th className="px-5 py-3 font-medium">Fecha</th>
                    <th className="px-5 py-3 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {metrics.invoices.map((invoice) => (
                    <tr key={invoice.id}>
                      <td className="px-5 py-3.5 font-medium text-slate-800">
                        {invoice.numeroFactura || `Venta #${invoice.id}`}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {invoice.nombreCliente || "Consumidor final"}
                      </td>
                      <td className="px-5 py-3.5 text-slate-500">
                        {dateTime.format(invoice.fecha)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-semibold text-slate-900">
                        {currency.format(invoice.montoTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="px-5 py-12 text-center">
              <p className="text-sm font-medium text-slate-700">
                {databaseConfigured ? "Todavía no hay ventas registradas" : "Los datos aparecerán aquí"}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                {databaseConfigured
                  ? "Las ventas confirmadas se mostrarán en esta lista."
                  : "Conecta Neon para cargar la actividad de tu supermercado."}
              </p>
            </div>
          )}
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900">Accesos rápidos</h2>
          <p className="mt-1 text-xs text-slate-500">Tareas habituales del equipo</p>
          <div className="mt-5 space-y-3">
            <QuickAction href="/ventas" icon={ArrowUpRight} title="Registrar venta" detail="Abrir punto de venta" />
            <QuickAction href="/productos" icon={Package} title="Consultar productos" detail="Catálogo y códigos de barras" />
            <QuickAction href="/compras" icon={ArrowDownRight} title="Registrar compra" detail="Ingresos de mercadería" />
          </div>
          <div className="mt-5 rounded-xl bg-slate-50 px-4 py-3">
            <p className="text-xs font-semibold text-slate-700">Migración en curso</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Los módulos se habilitarán progresivamente. Los datos se conectan a PostgreSQL en Neon.
            </p>
          </div>
        </article>
      </section>
    </div>
  );
}

function QuickAction({
  href,
  icon: Icon,
  title,
  detail,
}: {
  href: string;
  icon: typeof Package;
  title: string;
  detail: string;
}) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-3 rounded-xl border border-slate-200 p-3 transition hover:border-emerald-200 hover:bg-emerald-50/50"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600 transition group-hover:bg-emerald-100 group-hover:text-emerald-800">
        <Icon size={18} />
      </span>
      <span>
        <span className="block text-sm font-semibold text-slate-800">{title}</span>
        <span className="mt-0.5 block text-xs text-slate-500">{detail}</span>
      </span>
    </Link>
  );
}
