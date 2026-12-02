import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowDownRight,
  BarChart3,
  Package,
  ReceiptText,
  ShoppingCart,
  Truck,
  UserPlus,
  Users,
  Warehouse,
} from "lucide-react";
import { DashboardClock } from "@/components/dashboard-clock";
import { DashboardPreferences } from "@/components/dashboard-preferences";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export const dynamic = "force-dynamic";

const dateFormatter = new Intl.DateTimeFormat("es-BO", {
  dateStyle: "full",
  timeZone: "America/La_Paz",
});
const timeFormatter = new Intl.DateTimeFormat("es-BO", {
  timeStyle: "medium",
  timeZone: "America/La_Paz",
});

export default async function DashboardPage() {
  const databaseConfigured = Boolean(process.env.DATABASE_URL);
  const now = new Date();
  const laPazParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/La_Paz",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = Number(laPazParts.find(({ type }) => type === "year")?.value);
  const month = Number(laPazParts.find(({ type }) => type === "month")?.value);
  const day = Number(laPazParts.find(({ type }) => type === "day")?.value);
  const startOfDay = new Date(Date.UTC(year, month - 1, day, 4));
  const startOfMonth = new Date(Date.UTC(year, month - 1, 1, 4));
  let metrics = {
    sales: 0,
    customers: 0,
    products: 0,
    purchases: 0,
    userName: "Equipo",
    branchName: "Principal",
  };

  if (databaseConfigured) {
    const access = await requirePermission(["dashboard", "inicio"], "VER");
    if ("error" in access) {
      if (access.status === 401) redirect("/login");
      return (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
          {access.error}
        </div>
      );
    }

    const user = await prisma.usuario.findFirst({
      where: { id: access.userId, estado: "ACTIVO" },
      select: { id: true, nombre: true, apellidos: true },
    });
    if (!user) redirect("/login");

    const branchAccess = await getBranchAccess(user.id);
    if (!branchAccess) redirect("/login");
    const selectedBranchId = branchAccess.selectedBranchId ?? -1;
    const [sales, customers, products, purchases] = await Promise.all([
      prisma.factura.count({
        where: { sucursalId: selectedBranchId, fecha: { gte: startOfDay }, estado: { not: "ANULADA" } },
      }),
      prisma.cliente.count(),
      prisma.producto.count(),
      prisma.compra.count({ where: { sucursalId: selectedBranchId, createdAt: { gte: startOfMonth } } }),
    ]);

    metrics = {
      sales,
      customers,
      products,
      purchases,
      userName: [user.nombre, user.apellidos].filter(Boolean).join(" "),
      branchName: branchAccess.branches.find(({ id }) => id === branchAccess.selectedBranchId)?.nombre ?? "Principal",
    };
  }

  const cards = [
    { label: "Ventas hoy", value: metrics.sales, icon: ShoppingCart, tone: "mint" },
    { label: "Clientes", value: metrics.customers, icon: Users, tone: "blue" },
    { label: "Productos", value: metrics.products, icon: Package, tone: "amber" },
    { label: "Compras mes", value: metrics.purchases, icon: Truck, tone: "violet" },
  ];

  const shortcuts = [
    { href: "/ventas", label: "Nueva Venta", icon: ReceiptText },
    { href: "/clientes", label: "Clientes", icon: UserPlus },
    { href: "/reportes", label: "Informes", icon: BarChart3 },
    { href: "/compras/registro", label: "Reg. Compra", icon: ShoppingCart },
    { href: "/productos", label: "Productos", icon: Package },
    { href: "/reportes", label: "Reportes", icon: BarChart3 },
    { href: "/inventario/ingresos", label: "Inventario", icon: Warehouse },
  ];

  return (
    <div className="dashboard-home mx-auto w-full max-w-[1680px] space-y-7">
      <section className="dashboard-welcome relative flex flex-col gap-5 overflow-hidden rounded-2xl bg-[linear-gradient(120deg,var(--orbix-brand),var(--orbix-brand-dark))] p-6 text-white shadow-sm sm:flex-row sm:items-center sm:p-8">
        <span className="dashboard-welcome-icon grid size-14 shrink-0 place-items-center rounded-2xl bg-white/15">
          <ShoppingCart size={26} />
        </span>
        <div className="dashboard-welcome-copy min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">Bienvenido, {metrics.userName}</h1>
          <p className="dashboard-welcome-subtitle">Tu operación, de un vistazo</p>
        </div>
        <div className="dashboard-welcome-meta sm:ml-auto sm:text-right">
          <DashboardClock
            initialDate={dateFormatter.format(now)}
            initialTime={timeFormatter.format(now)}
          />
          <p className="mt-1 text-sm text-white/80">Sucursal: {metrics.branchName}</p>
        </div>
      </section>

      {!databaseConfigured && (
        <section role="status" className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4">
          <p className="font-semibold text-amber-950">Falta conectar la base de datos Neon</p>
          <p className="mt-1 text-sm leading-6 text-amber-900">
            Configura <code className="rounded bg-amber-100 px-1.5 py-0.5">.env</code> y ejecuta{" "}
            <code className="rounded bg-amber-100 px-1.5 py-0.5">npm run db:deploy</code>.
          </p>
        </section>
      )}

      <section className="dashboard-metrics grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3" aria-label="Resumen del día">
        {cards.map(({ label, value, icon: Icon, tone }) => (
          <article key={label} className="dashboard-metric-card flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <span className={`metric-icon metric-icon-${tone}`}>
              <Icon size={20} />
            </span>
            <div>
              <p className="text-xl font-bold tracking-tight text-slate-950">
                {databaseConfigured ? value.toLocaleString("es-BO") : "—"}
              </p>
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
            </div>
          </article>
        ))}
      </section>

      <section>
        <div className="dashboard-shortcuts-heading mb-4 flex items-center gap-2">
          <ArrowDownRight size={18} className="text-[var(--orbix-brand)]" />
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-900">Accesos rápidos</h2>
        </div>
        <div className="dashboard-shortcuts grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
          {shortcuts.map(({ href, label, icon: Icon }) => (
            <Link
              key={href + label}
              href={href}
              className={`dashboard-shortcut group flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-700 shadow-sm transition hover:-translate-y-0.5 hover:border-[var(--orbix-brand)] hover:text-[var(--orbix-brand)]${href === "/ventas" ? " dashboard-shortcut-primary" : ""}`}
            >
              <Icon size={16} />
              {label}
            </Link>
          ))}
        </div>
      </section>

      <DashboardPreferences />

    </div>
  );
}
