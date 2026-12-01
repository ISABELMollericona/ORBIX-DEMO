import { redirect } from "next/navigation";
import { Activity } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export const dynamic = "force-dynamic";

const quantity = new Intl.NumberFormat("es-BO", { maximumFractionDigits: 2 });
const validPeriods = [7, 30, 90, 365];
type SearchParams = Promise<{ branchId?: string; days?: string }>;

export default async function InventoryMovementsPage({ searchParams }: { searchParams: SearchParams }) {
  const access = await requirePermission("reportes_inventario", "VER");
  if ("error" in access) {
    if (access.status === 401) redirect("/login");
    return <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{access.error}</p>;
  }

  const { branchId: rawBranchId, days: rawDays } = await searchParams;
  const days = validPeriods.includes(Number(rawDays)) ? Number(rawDays) : 30;
  const memberships = await prisma.sucursalUsuario.findMany({
    where: { usuarioId: access.userId, sucursal: { estado: 1 } },
    orderBy: { sucursal: { nombre: "asc" } },
    select: { sucursal: { select: { id: true, nombre: true } } },
  });
  const branches = memberships.map(({ sucursal }) => sucursal);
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
  const where = { sucursalId: branch.id, createdAt: { gte: startDate } };
  const [summary, movements] = await Promise.all([
    prisma.movimientoInventario.groupBy({
      by: ["tipo"],
      where,
      _sum: { cantidad: true },
      _count: { _all: true },
      orderBy: { tipo: "asc" },
    }),
    prisma.movimientoInventario.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 500,
      select: {
        id: true,
        tipo: true,
        subtipo: true,
        motivo: true,
        cantidad: true,
        stockAnterior: true,
        stockPosterior: true,
        createdAt: true,
        producto: { select: { nombre: true, codigo: true } },
      },
    }),
  ]);
  const formatter = new Intl.DateTimeFormat("es-BO", { dateStyle: "short", timeStyle: "short", timeZone: "America/La_Paz" });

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
          <span className="mb-1.5 block text-xs font-medium text-slate-600">Período</span>
          <select name="days" defaultValue={String(days)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800">
            {validPeriods.map((period) => <option key={period} value={period}>Últimos {period} días</option>)}
          </select>
        </label>
        <button className="h-10 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">Aplicar</button>
      </form>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {summary.map((item) => (
          <article key={item.tipo} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">{item.tipo}</p>
            <p className="mt-3 text-2xl font-bold text-slate-950">{item._count._all} movimientos</p>
            <p className="mt-1 text-xs text-slate-500">{quantity.format(Number(item._sum.cantidad ?? 0))} unidades registradas</p>
          </article>
        ))}
        {summary.length === 0 && (
          <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">No hay movimientos en el período seleccionado.</p>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="font-semibold text-slate-900">Detalle de movimientos</h2>
            <p className="mt-1 text-xs text-slate-500">{branch.nombre} · últimos {days} días · hasta 500 registros</p>
          </div>
          <Activity size={18} className="text-emerald-700" />
        </div>
        {movements.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">No hay movimientos registrados para este período.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Fecha</th>
                  <th className="px-5 py-3 font-medium">Producto</th>
                  <th className="px-5 py-3 font-medium">Tipo / origen</th>
                  <th className="px-5 py-3 font-medium">Motivo</th>
                  <th className="px-5 py-3 text-right font-medium">Cantidad</th>
                  <th className="px-5 py-3 text-right font-medium">Existencia posterior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.map((movement) => (
                  <tr key={movement.id}>
                    <td className="whitespace-nowrap px-5 py-3.5 text-slate-500">{formatter.format(movement.createdAt)}</td>
                    <td className="px-5 py-3.5">
                      <span className="block font-medium text-slate-800">{movement.producto.nombre}</span>
                      <span className="text-xs text-slate-500">{movement.producto.codigo || "Sin código"}</span>
                    </td>
                    <td className="px-5 py-3.5 text-slate-700">{movement.subtipo || movement.tipo}</td>
                    <td className="max-w-[240px] truncate px-5 py-3.5 text-slate-500" title={movement.motivo || ""}>{movement.motivo || "—"}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{quantity.format(Number(movement.cantidad))}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{movement.stockPosterior === null ? "—" : quantity.format(Number(movement.stockPosterior))}</td>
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
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Movimientos de inventario</h1>
      <p className="mt-2 text-sm text-slate-500">Consulta los ingresos, salidas y ajustes registrados por sucursal.</p>
    </header>
  );
}
