"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, ArrowDownToLine, ArrowUpFromLine, Boxes, Eye, Pencil } from "lucide-react";
import { ModuleToolbar } from "@/components/module-toolbar";
import { ProductDetailsDialog, type ProductDetailField } from "@/components/product-details-dialog";
import { ProductEditDialogLauncher } from "@/components/product-edit-dialog-launcher";
import { useRowContextMenu } from "@/components/row-context-menu";

type ActivityMode = "alerts" | "incomes" | "outflows";
type Branch = { id: number; nombre: string };
type Product = {
  id: number;
  codigo: string | null;
  codigoBarras: string | null;
  nombre: string;
  ubicacion: string | null;
  minimo: number;
  disponible: number;
};
type Lot = {
  id: number;
  numeroLote: string;
  fechaVencimiento: string | null;
  estado: string;
  proveedor: string | null;
  cantidadDisponible: number;
  producto: {
    id: number;
    nombre: string;
    codigo: string | null;
    ubicacion: string | null;
  };
};
type Movement = {
  id: number;
  tipo: string;
  subtipo: string | null;
  motivo: string | null;
  cantidad: number;
  stockAnterior: number | null;
  stockPosterior: number | null;
  createdAt: string;
  producto: { id: number; nombre: string };
};
type ProductContextTarget = {
  id: number;
  name: string;
  fields: ProductDetailField[];
};
type InventoryResponse = {
  error?: string;
  branches?: Branch[];
  selectedBranchId?: number | null;
  products?: Product[];
  movements?: Movement[];
  lotes?: Lot[];
};

const expiryPeriods = [
  { days: 7, label: "1 semana" },
  { days: 30, label: "1 mes" },
  { days: 60, label: "2 meses" },
  { days: 90, label: "3 meses" },
  { days: 150, label: "5 meses" },
];

function getBoliviaDateValue(date: Date) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/La_Paz",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((value) => value.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function getDaysRemaining(date: string, today: string) {
  return Math.round(
    (Date.parse(`${date.slice(0, 10)}T00:00:00Z`) -
      Date.parse(`${today}T00:00:00Z`)) /
      86_400_000,
  );
}

function formatExpiryDate(date: string) {
  return new Intl.DateTimeFormat("es-BO", {
    dateStyle: "medium",
    timeZone: "America/La_Paz",
  }).format(new Date(`${date.slice(0, 10)}T12:00:00-04:00`));
}

const configs: Record<ActivityMode, {
  title: string;
  description: string;
  movementType?: "INGRESO" | "SALIDA";
  icon: typeof Activity;
}> = {
  alerts: {
    title: "Alertas de stock",
    description: "Productos cuya existencia disponible está en el mínimo configurado o por debajo.",
    icon: Activity,
  },
  incomes: {
    title: "Ingresos de inventario",
    description: "Ingresos registrados por compras, devoluciones y recepciones de traspasos.",
    movementType: "INGRESO",
    icon: ArrowDownToLine,
  },
  outflows: {
    title: "Salidas de inventario",
    description: "Salidas registradas por ventas y despachos de traspasos.",
    movementType: "SALIDA",
    icon: ArrowUpFromLine,
  },
};

const dateTime = new Intl.DateTimeFormat("es-BO", {
  dateStyle: "short",
  timeStyle: "short",
});

export function InventoryActivity({ mode }: { mode: ActivityMode }) {
  const config = configs[mode];
  const Icon = config.icon;
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [alertTab, setAlertTab] = useState<"stock" | "expiry">("stock");
  const [expiryPeriod, setExpiryPeriod] = useState(7);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [panelVisible, setPanelVisible] = useState(true);
  const [filtersCollapsed, setFiltersCollapsed] = useState(false);
  const [detailsTarget, setDetailsTarget] = useState<ProductContextTarget | null>(null);
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const inventoryContextMenu = useRowContextMenu<ProductContextTarget>((target) => [
    {
      label: "Editar producto",
      icon: <Pencil size={14} />,
      onSelect: () => setEditingProductId(target.id),
    },
    {
      label: "Ver detalles",
      icon: <Eye size={14} />,
      onSelect: () => setDetailsTarget(target),
    },
  ]);
  const [productPanelSearch, setProductPanelSearch] = useState("");

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams();
    if (branchId) query.set("branchId", branchId);
    if (config.movementType) query.set("tipo", config.movementType);

    void fetch(`/api/inventario?${query.toString()}`, { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as InventoryResponse;
        if (!response.ok) throw new Error(result.error || "No se pudo consultar el inventario.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setBranches(result.branches ?? []);
        setProducts(result.products ?? []);
        setMovements(result.movements ?? []);
        if (!branchId && result.selectedBranchId) setBranchId(String(result.selectedBranchId));
        if (mode === "alerts" && result.selectedBranchId) {
          const lotQuery = new URLSearchParams({
            branchId: String(result.selectedBranchId),
            periodo: String(expiryPeriod),
          });
          return fetch(`/api/lotes?${lotQuery.toString()}`, { cache: "no-store" })
            .then(async (response) => {
              const lotResult = (await response.json()) as InventoryResponse;
              if (!response.ok) {
                throw new Error(lotResult.error || "No se pudieron consultar los lotes.");
              }
              return lotResult;
            })
            .then((lotResult) => {
              if (active) setLots(lotResult.lotes ?? []);
            });
        }
        setLots([]);
        return undefined;
      })
      .then(() => {
        if (!active) return;
        setError("");
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "No se pudo consultar el inventario.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [branchId, config.movementType, expiryPeriod, mode, refreshVersion]);

  const lowStock = products.filter((product) => product.disponible <= product.minimo);
  const panelProducts = products.filter((product) =>
    `${product.nombre} ${product.codigo ?? ""} ${product.codigoBarras ?? ""}`
      .toLocaleLowerCase("es").includes(productPanelSearch.trim().toLocaleLowerCase("es")),
  );
  const today = getBoliviaDateValue(new Date());
  const periodLimit = new Date(Date.parse(`${today}T00:00:00Z`) + expiryPeriod * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const expiringLots = lots.filter(
    (lot) =>
      lot.estado === "ACTIVO" &&
      lot.cantidadDisponible > 0 &&
      lot.fechaVencimiento !== null &&
      lot.fechaVencimiento.slice(0, 10) > today &&
      lot.fechaVencimiento.slice(0, 10) <= periodLimit,
  );
  const expiredLots = lots.filter(
    (lot) =>
      lot.estado === "ACTIVO" &&
      lot.cantidadDisponible > 0 &&
      lot.fechaVencimiento !== null &&
      lot.fechaVencimiento.slice(0, 10) <= today,
  );

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Inventario</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{config.title}</h1>
          <p className="mt-2 text-sm text-slate-500">{config.description}</p>
        </div>
        <div className="flex flex-wrap items-end justify-end gap-3">
          {!filtersCollapsed && branches.length > 0 && (
            <label className="min-w-56">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Sucursal</span>
              <select
                value={branchId}
                onChange={(event) => {
                  setLoading(true);
                  setBranchId(event.target.value);
                }}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800"
              >
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.nombre}</option>)}
              </select>
            </label>
          )}
          {mode !== "alerts" && (
            <ModuleToolbar
              links={[
                { label: "Existencias", href: "/inventario" },
                { label: "Ingresos", href: "/inventario/ingresos" },
                { label: "Salidas", href: "/inventario/salidas" },
                { label: "Informes / Kardex", href: "/inventario/reportes" },
                { label: "Compras", href: "/compras" },
                { label: "Pedidos", href: "/compras/pedidos" },
                { label: "Proveedores", href: "/proveedores" },
                { label: "Productos", href: "/productos" },
              ]}
              panelVisible={panelVisible}
              onTogglePanel={() => setPanelVisible((visible) => !visible)}
              collapsed={filtersCollapsed}
              onToggleCollapse={() => setFiltersCollapsed((collapsed) => !collapsed)}
              collapseLabel="filtros de inventario"
            />
          )}
        </div>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

      {loading ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Cargando inventario…</section>
      ) : branches.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <Boxes size={25} className="mx-auto text-slate-300" />
          <p className="mt-3 font-semibold text-slate-800">No tienes sucursales asignadas</p>
          <p className="mt-1 text-sm text-slate-500">Solicita que te asignen una sucursal activa para consultar sus movimientos.</p>
        </section>
      ) : mode === "alerts" ? (
        <div className="space-y-4">
          <div className="flex gap-5 border-b border-slate-200">
            <button
              type="button"
              aria-pressed={alertTab === "stock"}
              onClick={() => setAlertTab("stock")}
              className={`border-b-2 px-1 pb-3 text-sm font-semibold ${alertTab === "stock" ? "border-emerald-700 text-emerald-800" : "border-transparent text-slate-500 hover:text-slate-800"}`}
            >
              Stock bajo
            </button>
            <button
              type="button"
              aria-pressed={alertTab === "expiry"}
              onClick={() => setAlertTab("expiry")}
              className={`border-b-2 px-1 pb-3 text-sm font-semibold ${alertTab === "expiry" ? "border-emerald-700 text-emerald-800" : "border-transparent text-slate-500 hover:text-slate-800"}`}
            >
              Lotes por vencer
            </button>
          </div>

          {alertTab === "stock" ? (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
                <Icon size={17} className="text-amber-700" />
                <p className="text-sm font-medium text-slate-700">{lowStock.length} productos requieren reposición</p>
              </div>
              {lowStock.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr><th className="px-5 py-3 font-medium">Producto</th><th className="px-5 py-3 font-medium">Ubicación</th><th className="px-5 py-3 text-right font-medium">Disponible</th><th className="px-5 py-3 text-right font-medium">Mínimo</th><th className="px-5 py-3 text-center font-medium">Estado</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lowStock.map((product) => (
                        <tr
                          key={product.id}
                          onContextMenu={(event) => inventoryContextMenu.openContextMenu(event, {
                            id: product.id,
                            name: product.nombre,
                            fields: [
                              { label: "Código", value: product.codigo ?? "—" },
                              { label: "Código de barras", value: product.codigoBarras ?? "—" },
                              { label: "Ubicación", value: product.ubicacion ?? "—" },
                              { label: "Disponible", value: product.disponible.toLocaleString("es-BO") },
                              { label: "Stock mínimo", value: product.minimo.toLocaleString("es-BO") },
                            ],
                          })}
                        >
                          <td className="px-5 py-3.5"><span className="block font-medium text-slate-800">{product.nombre}</span><span className="text-xs text-slate-500">{product.codigoBarras || product.codigo || "Sin código"}</span></td>
                          <td className="px-5 py-3.5 text-slate-600">{product.ubicacion || "—"}</td>
                          <td className="px-5 py-3.5 text-right tabular-nums text-slate-800">{product.disponible.toLocaleString("es-BO")}</td>
                          <td className="px-5 py-3.5 text-right tabular-nums text-slate-600">{product.minimo.toLocaleString("es-BO")}</td>
                          <td className="px-5 py-3.5 text-center"><span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-800">{product.disponible === 0 ? "Agotado" : "Stock bajo"}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="px-5 py-10 text-center text-sm text-slate-500">No hay productos por debajo de su mínimo en esta sucursal.</p>}
            </section>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Próximos a vencer</p>
                  <p className="mt-1 text-2xl font-bold text-amber-900">{expiringLots.length}</p>
                </section>
                <section className="rounded-2xl border border-rose-200 bg-rose-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-rose-800">Vencidos</p>
                  <p className="mt-1 text-2xl font-bold text-rose-900">{expiredLots.length}</p>
                </section>
              </div>

              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-slate-700">Alertar dentro de:</span>
                    {expiryPeriods.map((period) => (
                      <button
                        key={period.days}
                        type="button"
                        aria-pressed={expiryPeriod === period.days}
                        onClick={() => {
                          setLoading(true);
                          setExpiryPeriod(period.days);
                        }}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${expiryPeriod === period.days ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
                      >
                        {period.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLoading(true);
                      setRefreshVersion((version) => version + 1);
                    }}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Actualizar
                  </button>
                </div>

                {expiredLots.length + expiringLots.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[1120px] text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3 font-medium">Producto</th>
                          <th className="px-5 py-3 font-medium">Ubicación</th>
                          <th className="px-5 py-3 font-medium">Lote #</th>
                          <th className="px-5 py-3 font-medium">Vencimiento</th>
                          <th className="px-5 py-3 text-right font-medium">Días restantes</th>
                          <th className="px-5 py-3 font-medium">Proveedor</th>
                          <th className="px-5 py-3 text-right font-medium">Cantidad</th>
                          <th className="px-5 py-3 font-medium">Estado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {expiredLots.length > 0 && (
                          <>
                            <tr className="bg-rose-50">
                              <td colSpan={8} className="px-5 py-2 text-xs font-semibold uppercase text-rose-800">Lotes vencidos</td>
                            </tr>
                            {expiredLots.map((lot) => {
                              const days = getDaysRemaining(lot.fechaVencimiento!, today);
                              return (
                                <tr
                                  key={lot.id}
                                  onContextMenu={(event) => inventoryContextMenu.openContextMenu(event, {
                                    id: lot.producto.id,
                                    name: lot.producto.nombre,
                                    fields: [
                                      { label: "Ubicación", value: lot.producto.ubicacion ?? "—" },
                                      { label: "Lote", value: lot.numeroLote },
                                      { label: "Vencimiento", value: formatExpiryDate(lot.fechaVencimiento!) },
                                      { label: "Disponible", value: lot.cantidadDisponible.toLocaleString("es-BO") },
                                      { label: "Proveedor", value: lot.proveedor ?? "—" },
                                      { label: "Estado", value: "Vencido" },
                                    ],
                                  })}
                                >
                                  <td className="px-5 py-3.5 font-medium text-slate-800">{lot.producto.nombre}</td>
                                  <td className="px-5 py-3.5 text-slate-600">{lot.producto.ubicacion || "—"}</td>
                                  <td className="px-5 py-3.5">{lot.numeroLote}</td>
                                  <td className="px-5 py-3.5">{formatExpiryDate(lot.fechaVencimiento!)}</td>
                                  <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-rose-700">{days}</td>
                                  <td className="px-5 py-3.5 text-slate-600">{lot.proveedor || "—"}</td>
                                  <td className="px-5 py-3.5 text-right tabular-nums">{lot.cantidadDisponible}</td>
                                  <td className="px-5 py-3.5"><span className="rounded-full bg-rose-100 px-2.5 py-1 text-[10px] font-semibold text-rose-800">Vencido</span></td>
                                </tr>
                              );
                            })}
                          </>
                        )}
                        {expiringLots.length > 0 && (
                          <>
                            <tr className="bg-amber-50">
                              <td colSpan={8} className="px-5 py-2 text-xs font-semibold uppercase text-amber-800">Próximos a vencer</td>
                            </tr>
                            {expiringLots.map((lot) => {
                              const days = getDaysRemaining(lot.fechaVencimiento!, today);
                              return (
                                <tr
                                  key={lot.id}
                                  onContextMenu={(event) => inventoryContextMenu.openContextMenu(event, {
                                    id: lot.producto.id,
                                    name: lot.producto.nombre,
                                    fields: [
                                      { label: "Ubicación", value: lot.producto.ubicacion ?? "—" },
                                      { label: "Lote", value: lot.numeroLote },
                                      { label: "Vencimiento", value: formatExpiryDate(lot.fechaVencimiento!) },
                                      { label: "Disponible", value: lot.cantidadDisponible.toLocaleString("es-BO") },
                                      { label: "Proveedor", value: lot.proveedor ?? "—" },
                                      { label: "Estado", value: `Vence en ${days} días` },
                                    ],
                                  })}
                                >
                                  <td className="px-5 py-3.5 font-medium text-slate-800">{lot.producto.nombre}</td>
                                  <td className="px-5 py-3.5 text-slate-600">{lot.producto.ubicacion || "—"}</td>
                                  <td className="px-5 py-3.5">{lot.numeroLote}</td>
                                  <td className="px-5 py-3.5">{formatExpiryDate(lot.fechaVencimiento!)}</td>
                                  <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-amber-700">{days}</td>
                                  <td className="px-5 py-3.5 text-slate-600">{lot.proveedor || "—"}</td>
                                  <td className="px-5 py-3.5 text-right tabular-nums">{lot.cantidadDisponible}</td>
                                  <td className="px-5 py-3.5"><span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-semibold text-amber-800">Vence en {days} días</span></td>
                                </tr>
                              );
                            })}
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="px-5 py-10 text-center text-sm text-slate-500">
                    No hay lotes vencidos ni próximos a vencer en este período.
                  </p>
                )}
              </section>
            </div>
          )}
        </div>
      ) : (
        <div className="flex min-h-[520px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm xl:h-[calc(100vh-250px)] xl:min-h-[560px] xl:flex-row">
          <section className="min-w-0 flex-1 overflow-hidden">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
              <Icon size={17} className="text-emerald-700" />
              <p className="text-sm font-medium text-slate-700">Últimos {movements.length} movimientos</p>
              <span className="ml-auto text-xs text-slate-500">Máximo 100 registros recientes</span>
            </div>
            {movements.length ? (
              <div className="h-full overflow-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr><th className="px-5 py-3 font-medium">Fecha</th><th className="px-5 py-3 font-medium">Producto</th><th className="px-5 py-3 font-medium">Origen</th><th className="px-5 py-3 font-medium">Motivo</th><th className="px-5 py-3 text-right font-medium">Cantidad</th><th className="px-5 py-3 text-right font-medium">Existencia posterior</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {movements.map((movement) => (
                      <tr
                        key={movement.id}
                        className="odd:bg-white even:bg-slate-50/60"
                        onContextMenu={(event) => inventoryContextMenu.openContextMenu(event, {
                          id: movement.producto.id,
                          name: movement.producto.nombre,
                          fields: [
                            { label: "Movimiento", value: movement.subtipo || movement.tipo },
                            { label: "Motivo", value: movement.motivo ?? "—" },
                            { label: "Cantidad", value: movement.cantidad.toLocaleString("es-BO") },
                            { label: "Existencia anterior", value: movement.stockAnterior?.toLocaleString("es-BO") ?? "—" },
                            { label: "Existencia posterior", value: movement.stockPosterior?.toLocaleString("es-BO") ?? "—" },
                            { label: "Fecha", value: dateTime.format(new Date(movement.createdAt)) },
                          ],
                        })}
                      >
                        <td className="whitespace-nowrap px-5 py-3 text-slate-500">{dateTime.format(new Date(movement.createdAt))}</td>
                        <td className="px-5 py-3 font-medium text-slate-800">{movement.producto.nombre}</td>
                        <td className="px-5 py-3 text-slate-600">{movement.subtipo || movement.tipo}</td>
                        <td className="max-w-[240px] truncate px-5 py-3 text-slate-500" title={movement.motivo || ""}>{movement.motivo || "—"}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-slate-700">{movement.cantidad.toLocaleString("es-BO")}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-slate-700">{movement.stockPosterior === null ? "—" : movement.stockPosterior.toLocaleString("es-BO")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="px-5 py-10 text-center text-sm text-slate-500">No hay movimientos de este tipo registrados en esta sucursal.</p>}
          </section>
          {panelVisible && (
            <aside className="flex min-h-[240px] min-w-0 flex-col border-t border-slate-200 bg-slate-50/70 xl:w-[38%] xl:flex-none xl:border-l xl:border-t-0">
              <div className="border-b border-slate-200 bg-white p-3">
                <h2 className="text-sm font-semibold text-slate-800">Productos</h2>
                <p className="mt-1 text-[10px] text-slate-500">{panelProducts.length} productos en esta sucursal</p>
                <input
                  value={productPanelSearch}
                  onChange={(event) => setProductPanelSearch(event.target.value)}
                  placeholder="Buscar por nombre o código…"
                  aria-label="Buscar productos del inventario"
                  className="mt-2 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs"
                />
              </div>
              <div className="min-h-0 flex-1 overflow-auto">
                <table className="w-full min-w-[420px] text-left text-xs">
                  <thead className="sticky top-0 bg-emerald-700 text-white">
                    <tr><th className="px-3 py-2.5">Producto</th><th className="px-3 py-2.5">Código</th><th className="px-3 py-2.5 text-right">Disponible</th><th className="px-3 py-2.5 text-right">Mínimo</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {panelProducts.map((product) => (
                      <tr
                        key={product.id}
                        className="odd:bg-white even:bg-slate-50/70"
                        onContextMenu={(event) => inventoryContextMenu.openContextMenu(event, {
                          id: product.id,
                          name: product.nombre,
                          fields: [
                            { label: "Código", value: product.codigo ?? "—" },
                            { label: "Código de barras", value: product.codigoBarras ?? "—" },
                            { label: "Ubicación", value: product.ubicacion ?? "—" },
                            { label: "Disponible", value: product.disponible.toLocaleString("es-BO") },
                            { label: "Stock mínimo", value: product.minimo.toLocaleString("es-BO") },
                          ],
                        })}
                      >
                        <td className="px-3 py-2 font-medium text-slate-800">{product.nombre}</td>
                        <td className="px-3 py-2 text-slate-500">{product.codigoBarras || product.codigo || "—"}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{product.disponible}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{product.minimo}</td>
                      </tr>
                    ))}
                    {panelProducts.length === 0 && <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-500">No se encontraron productos.</td></tr>}
                  </tbody>
                </table>
              </div>
            </aside>
          )}
        </div>
      )}

      <nav aria-label="Accesos de inventario" className="flex flex-wrap gap-3">
        <Link href="/inventario" className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Existencias y ajustes</Link>
        {mode === "alerts" && <Link href="/inventario/lotes" className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Control de lotes</Link>}
        {mode === "incomes" && <Link href="/compras" className="inline-flex h-10 items-center rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">Registrar compra</Link>}
        {mode === "outflows" && <><Link href="/ventas" className="inline-flex h-10 items-center rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">Ir al punto de venta</Link><Link href="/traspasos" className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Gestionar traspasos</Link></>}
      </nav>
      {inventoryContextMenu.contextMenu}
      {editingProductId !== null && (
        <ProductEditDialogLauncher
          productId={editingProductId}
          onClose={() => {
            setEditingProductId(null);
            setLoading(true);
            setRefreshVersion((version) => version + 1);
          }}
        />
      )}
      {detailsTarget && (
        <ProductDetailsDialog
          name={detailsTarget.name}
          description="Información del producto y del registro seleccionado."
          fields={detailsTarget.fields}
          onClose={() => setDetailsTarget(null)}
        />
      )}
    </div>
  );
}
