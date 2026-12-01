import { redirect } from "next/navigation";
import { BarChart3 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export const dynamic = "force-dynamic";

const money = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });
const quantity = new Intl.NumberFormat("es-BO", { maximumFractionDigits: 2 });
const validPeriods = [30, 90, 180, 365];

type SearchParams = Promise<{ branchId?: string; days?: string }>;

export default async function AbcAnalysisPage({ searchParams }: { searchParams: SearchParams }) {
  const access = await requirePermission("reportes_inventario", "VER");
  if ("error" in access) {
    if (access.status === 401) redirect("/login");
    return <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{access.error}</p>;
  }

  const { branchId: rawBranchId, days: rawDays } = await searchParams;
  const days = validPeriods.includes(Number(rawDays)) ? Number(rawDays) : 90;
  const branches = await prisma.sucursalUsuario.findMany({
    where: { usuarioId: access.userId, sucursal: { estado: 1 } },
    orderBy: { sucursal: { nombre: "asc" } },
    select: { sucursal: { select: { id: true, nombre: true } } },
  }).then((memberships) => memberships.map(({ sucursal }) => sucursal));
  const requestedBranchId = rawBranchId ? Number(rawBranchId) : branches[0]?.id;
  const branch = branches.find(({ id }) => id === requestedBranchId);

  if (!branch) {
    return (
      <div className="space-y-6">
        <PageHeader />
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {branches.length === 0 ? "No tienes sucursales activas asignadas." : "No tienes acceso a la sucursal solicitada."}
        </p>
      </div>
    );
  }

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  const salesWhere = {
    factura: {
      sucursalId: branch.id,
      fecha: { gte: startDate },
      estado: { not: "ANULADA" },
    },
  };
  const sales = await prisma.detalleFactura.groupBy({
    by: ["idProducto"],
    where: salesWhere,
    _sum: { subtotal: true, cantidad: true },
    orderBy: { _sum: { subtotal: "desc" } },
  });
  const productIds = sales.map(({ idProducto }) => idProducto);
  const products = productIds.length
    ? await prisma.producto.findMany({
        where: { id: { in: productIds } },
        select: { id: true, nombre: true, codigo: true },
      })
    : [];
  const productById = new Map(products.map((product) => [product.id, product]));
  const ranked = sales.map((sale) => ({
    id: sale.idProducto,
    nombre: productById.get(sale.idProducto)?.nombre ?? `Producto #${sale.idProducto}`,
    codigo: productById.get(sale.idProducto)?.codigo ?? null,
    revenue: Number(sale._sum.subtotal ?? 0),
    units: Number(sale._sum.cantidad ?? 0),
  })).filter((product) => product.revenue > 0)
    .sort((left, right) => right.revenue - left.revenue || left.nombre.localeCompare(right.nombre));
  const totalRevenue = ranked.reduce((total, product) => total + product.revenue, 0);
  const classified = classifyProducts(ranked, totalRevenue);
  const counts = {
    A: classified.filter((product) => product.className === "A").length,
    B: classified.filter((product) => product.className === "B").length,
    C: classified.filter((product) => product.className === "C").length,
  };

  return (
    <div className="space-y-7">
      <PageHeader />
      <form className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <label className="min-w-52 flex-1">
          <span className="mb-1.5 block text-xs font-medium text-slate-600">Sucursal</span>
          <select name="branchId" defaultValue={String(branch.id)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800">
            {branches.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}
          </select>
        </label>
        <label className="min-w-44">
          <span className="mb-1.5 block text-xs font-medium text-slate-600">Período de ventas</span>
          <select name="days" defaultValue={String(days)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800">
            {validPeriods.map((period) => <option key={period} value={period}>Últimos {period} días</option>)}
          </select>
        </label>
        <button className="h-10 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">Aplicar</button>
      </form>

      <section className="grid gap-4 sm:grid-cols-3">
        {(["A", "B", "C"] as const).map((className) => (
          <article key={className} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Clase {className}</p>
            <p className="mt-3 text-2xl font-bold text-slate-950">{quantity.format(counts[className])} productos</p>
            <p className="mt-1 text-xs text-slate-500">
              {className === "A" ? "Hasta el 80% acumulado de ventas" : className === "B" ? "Del 80% al 95% acumulado" : "Resto de las ventas"}
            </p>
          </article>
        ))}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="font-semibold text-slate-900">Clasificación por ventas</h2>
            <p className="mt-1 text-xs text-slate-500">{branch.nombre} · ventas no anuladas · últimos {days} días</p>
          </div>
          <BarChart3 size={18} className="text-emerald-700" />
        </div>
        {classified.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">No hay ventas de productos en el período seleccionado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Producto</th>
                  <th className="px-5 py-3 text-right font-medium">Unidades</th>
                  <th className="px-5 py-3 text-right font-medium">Venta</th>
                  <th className="px-5 py-3 text-right font-medium">% ventas</th>
                  <th className="px-5 py-3 text-right font-medium">% acumulado</th>
                  <th className="px-5 py-3 text-center font-medium">Clase</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classified.map((product) => (
                  <tr key={product.id}>
                    <td className="px-5 py-3.5">
                      <span className="block font-medium text-slate-800">{product.nombre}</span>
                      <span className="text-xs text-slate-500">{product.codigo || "Sin código"}</span>
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{quantity.format(product.units)}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{money.format(product.revenue)}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{(product.share * 100).toFixed(1)}%</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{(product.cumulativeShare * 100).toFixed(1)}%</td>
                    <td className="px-5 py-3.5 text-center">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${product.className === "A" ? "bg-emerald-50 text-emerald-800" : product.className === "B" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-700"}`}>
                        {product.className}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function PageHeader() {
  return (
    <header>
      <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Análisis</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Clasificación ABC</h1>
      <p className="mt-2 text-sm text-slate-500">Prioriza productos según su participación acumulada en las ventas.</p>
    </header>
  );
}

function classifyProducts<T extends { revenue: number }>(products: T[], totalRevenue: number) {
  let accumulated = 0;
  return products.map((product) => {
    const className = accumulated / (totalRevenue || 1) < 0.8
      ? "A"
      : accumulated / (totalRevenue || 1) < 0.95
        ? "B"
        : "C";
    accumulated += product.revenue;
    return {
      ...product,
      share: totalRevenue > 0 ? product.revenue / totalRevenue : 0,
      cumulativeShare: totalRevenue > 0 ? accumulated / totalRevenue : 0,
      className,
    };
  });
}
