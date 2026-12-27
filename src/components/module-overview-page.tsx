import Link from "next/link";
import { getBranchAccess } from "@/lib/branch-access";
import { redirect } from "next/navigation";
import {
  Archive,
  BarChart3,
  Boxes,
  ClipboardList,
  CreditCard,
  Package,
  Settings2,
  ShoppingBag,
  ShoppingCart,
  Users,
  type LucideIcon,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

type PanelSection = "administracion" | "compras" | "ventas" | "inventario" | "finanzas";

type PanelLink = { href: string; label: string; description: string; icon: LucideIcon };
type PanelMetric = { label: string; value: string; detail: string };

const panelDetails: Record<PanelSection, {
  title: string;
  description: string;
  permission: string;
  links: PanelLink[];
}> = {
  administracion: {
    title: "Administración",
    description: "Resumen de usuarios, roles y sucursales del sistema.",
    permission: "usuarios",
    links: [
      { href: "/usuarios", label: "Usuarios y roles", description: "Administra cuentas, roles y permisos.", icon: Users },
      { href: "/administracion/en-linea", label: "Usuarios en línea", description: "Mira quién está conectado y qué está haciendo.", icon: Users },
      { href: "/administracion/seguridad", label: "Seguridad", description: "Revisa sesiones, accesos e intentos de inicio.", icon: Settings2 },
      { href: "/administracion/auditoria", label: "Auditoría", description: "Consulta los eventos registrados en el sistema.", icon: ClipboardList },
    ],
  },
  compras: {
    title: "Panel de compras",
    description: "Pedidos pendientes, compras recientes y acceso a las operaciones de abastecimiento.",
    permission: "compras",
    links: [
      { href: "/compras/pedidos", label: "Pedidos a proveedores", description: "Prepara, consulta y administra pedidos pendientes.", icon: ClipboardList },
      { href: "/compras", label: "Registrar compra", description: "Registra compras y entradas de productos.", icon: ShoppingBag },
      { href: "/compras/reportes", label: "Informes de compras", description: "Consulta y exporta el historial de compras.", icon: BarChart3 },
    ],
  },
  ventas: {
    title: "Panel de ventas",
    description: "Actividad de ventas de hoy y accesos al punto de venta y su seguimiento.",
    permission: "reportes_ventas",
    links: [
      { href: "/ventas", label: "Punto de venta", description: "Inicia una venta y consulta el catálogo disponible.", icon: ShoppingCart },
      { href: "/cotizaciones", label: "Cotizaciones", description: "Prepara cotizaciones para tus clientes.", icon: ClipboardList },
      { href: "/facturas/historial", label: "Historial de ventas", description: "Consulta ventas emitidas y su estado.", icon: Archive },
    ],
  },
  inventario: {
    title: "Panel de inventario",
    description: "Resumen de productos, lotes y movimientos recientes de inventario.",
    permission: "inventario",
    links: [
      { href: "/inventario", label: "Existencias", description: "Consulta y ajusta el inventario por sucursal.", icon: Boxes },
      { href: "/inventario/alertas", label: "Alertas de stock", description: "Revisa productos que necesitan reposición.", icon: Package },
      { href: "/inventario/reportes", label: "Informes de inventario", description: "Consulta existencias y reportes.", icon: BarChart3 },
    ],
  },
  finanzas: {
    title: "Panel de finanzas",
    description: "Resumen de movimientos financieros y accesos a cobros, pagos y contabilidad.",
    permission: "finanzas",
    links: [
      { href: "/finanzas/cobros-ingresos", label: "Cobros e ingresos", description: "Consulta cobros y movimientos de ingreso.", icon: CreditCard },
      { href: "/finanzas/pagos-compras", label: "Pagos y compras", description: "Administra pagos pendientes a proveedores.", icon: ShoppingBag },
      { href: "/finanzas/contabilidad", label: "Contabilidad", description: "Accede a libros y configuración contable.", icon: BarChart3 },
    ],
  },
};

function getDateBoundaries(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/La_Paz",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const year = value("year");
  const month = value("month");
  const day = value("day");
  return {
    startOfDay: new Date(Date.UTC(year, month - 1, day, 4)),
    startOfMonth: new Date(Date.UTC(year, month - 1, 1, 4)),
    // Para fechas sin hora (fecha de factura), que se guardan como día calendario.
    monthDays: { gte: new Date(Date.UTC(year, month - 1, 1)), lt: new Date(Date.UTC(year, month, 1)) },
  };
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" }).format(value);
}

async function loadPanelMetrics(section: PanelSection, userId: number): Promise<PanelMetric[]> {
  if (section === "administracion") {
    const [activeUsers, roles, branches] = await Promise.all([
      prisma.usuario.count({ where: { estado: "ACTIVO" } }),
      prisma.rol.count({ where: { estado: 1 } }),
      prisma.sucursal.count({ where: { estado: 1 } }),
    ]);
    return [
      { label: "Usuarios activos", value: activeUsers.toLocaleString("es-BO"), detail: "Cuentas habilitadas" },
      { label: "Roles", value: roles.toLocaleString("es-BO"), detail: "Roles disponibles" },
      { label: "Sucursales", value: branches.toLocaleString("es-BO"), detail: "Sucursales activas" },
    ];
  }

  const branchAccess = await getBranchAccess(userId);
  const branchIds = branchAccess?.branchIds ?? [];
  const branchScope = { in: branchIds };
  const { startOfDay, startOfMonth, monthDays } = getDateBoundaries();

  if (section === "compras") {
    const [pendingOrders, monthPurchases, suppliers] = await Promise.all([
      prisma.pedido.count({ where: { estado: "PENDIENTE" } }),
      prisma.compra.count({
        // Por fecha de factura, igual que Informes de compras.
        where: {
          sucursalId: branchScope,
          estado: { not: "ANULADA" },
          OR: [{ fechaFactura: monthDays }, { fechaFactura: null, createdAt: { gte: startOfMonth } }],
        },
      }),
      prisma.proveedor.count({ where: { estado: "ACTIVO" } }),
    ]);
    return [
      { label: "Pedidos pendientes", value: pendingOrders.toLocaleString("es-BO"), detail: "Esperan su recepción" },
      { label: "Compras del mes", value: monthPurchases.toLocaleString("es-BO"), detail: "En tus sucursales" },
      { label: "Proveedores activos", value: suppliers.toLocaleString("es-BO"), detail: "Disponibles para compra" },
    ];
  }

  if (section === "ventas") {
    const sales = await prisma.factura.aggregate({
      where: {
        // La sucursal elegida arriba, como en Reportes; todas solo en la vista consolidada.
        sucursalId: branchAccess?.consolidated ? branchScope : branchAccess?.selectedBranchId ?? branchScope,
        fecha: { gte: startOfDay },
        estado: { not: "ANULADA" },
      },
      _count: { _all: true },
      _sum: { total: true },
    });
    return [
      { label: "Ventas de hoy", value: sales._count._all.toLocaleString("es-BO"), detail: "Comprobantes no anulados" },
      { label: "Importe de hoy", value: formatMoney(Number(sales._sum.total ?? 0)), detail: "Total registrado hoy" },
      { label: "Sucursales asignadas", value: branchIds.length.toLocaleString("es-BO"), detail: "Con acceso de usuario" },
    ];
  }

  if (section === "inventario") {
    const [activeProducts, monthMovements, activeLots] = await Promise.all([
      prisma.producto.count({ where: { estado: "ACTIVO" } }),
      // Por la fecha del formulario, igual que Ingresos y Salidas.
      prisma.movimientoInventario.count({
        where: {
          sucursalId: branchScope,
          OR: [{ fechaDocumento: monthDays }, { fechaDocumento: null, createdAt: { gte: startOfMonth } }],
        },
      }),
      // Ni lotes agotados ni de productos inactivos.
      prisma.lote.count({
        where: {
          estado: "ACTIVO",
          sucursalId: branchScope,
          producto: { estado: "ACTIVO" },
          stockLotes: { some: { cantidad: { gt: 0 } } },
        },
      }),
    ]);
    return [
      { label: "Productos activos", value: activeProducts.toLocaleString("es-BO"), detail: "En el catálogo" },
      { label: "Movimientos del mes", value: monthMovements.toLocaleString("es-BO"), detail: "En tus sucursales" },
      { label: "Lotes activos", value: activeLots.toLocaleString("es-BO"), detail: "En tus sucursales" },
    ];
  }

  const [movements, manualMovements, openCashSessions] = await Promise.all([
    prisma.cobroIngreso.aggregate({
      where: { sucursalId: branchScope, createdAt: { gte: startOfMonth } },
      _count: { _all: true },
      _sum: { monto: true },
    }),
    // Ingresos y salidas manuales de Flujo de Caja, por la fecha del formulario.
    prisma.flujoCajaMovimiento.aggregate({
      where: { sucursalId: branchScope, estado: "ACTIVO", tipo: { in: ["INGRESO", "SALIDA"] }, fecha: monthDays },
      _count: { _all: true },
      _sum: { monto: true },
    }),
    prisma.cajaSesion.count({ where: { sucursalId: branchScope, estado: "ABIERTA" } }),
  ]);
  const movementCount = movements._count._all + manualMovements._count._all;
  const movedAmount = Number(movements._sum.monto ?? 0) + Number(manualMovements._sum.monto ?? 0);
  return [
    { label: "Movimientos del mes", value: movementCount.toLocaleString("es-BO"), detail: "En tus sucursales" },
    { label: "Importe movido", value: formatMoney(movedAmount), detail: "Ingresos y egresos del mes" },
    { label: "Cajas abiertas", value: openCashSessions.toLocaleString("es-BO"), detail: "En tus sucursales" },
    { label: "Sucursales asignadas", value: branchIds.length.toLocaleString("es-BO"), detail: "Con acceso de usuario" },
  ];
}

export async function ModuleOverviewPage({ section }: { section: PanelSection }) {
  const panel = panelDetails[section];
  const access = await requirePermission(panel.permission, "VER");
  if ("error" in access) {
    if (access.status === 401) redirect("/login");
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
        {access.error}
      </div>
    );
  }

  const metrics = await loadPanelMetrics(section, access.userId);

  return (
    <div className="mx-auto w-full max-w-[1680px] space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--orbix-brand)]">
          Panel de módulo
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{panel.title}</h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-500">{panel.description}</p>
      </header>

      <section className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3" aria-label="Resumen del módulo">
        {metrics.map((metric) => (
          <article key={metric.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{metric.label}</p>
            <p className="mt-3 text-2xl font-bold tracking-tight text-slate-950">{metric.value}</p>
            <p className="mt-1 text-xs text-slate-500">{metric.detail}</p>
          </article>
        ))}
      </section>

      <section aria-label="Accesos del módulo">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-700">Accesos rápidos</h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-3">
          {panel.links.map(({ href, label, description, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="group flex min-h-28 items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-[var(--orbix-brand)]"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--orbix-brand-soft)] text-[var(--orbix-brand)]">
                <Icon size={19} />
              </span>
              <span>
                <span className="block text-sm font-semibold text-slate-900 group-hover:text-[var(--orbix-brand)]">{label}</span>
                <span className="mt-1 block text-xs leading-5 text-slate-500">{description}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
