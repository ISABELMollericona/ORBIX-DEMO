"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Boxes, Eye, MoreVertical, Pencil } from "lucide-react";
import { BranchViewSelect } from "@/components/branch-view-select";
import { ProductDetailsDialog, type ProductDetailField } from "@/components/product-details-dialog";
import { ProductEditDialogLauncher } from "@/components/product-edit-dialog-launcher";
import { useRowContextMenu } from "@/components/row-context-menu";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { BotonesExportar } from "@/components/exportar";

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
type StockAlert = Product & { fecha: string | null };
type ProductContextTarget = {
  id: number;
  name: string;
  fields: ProductDetailField[];
};
type InventoryResponse = {
  error?: string;
  branches?: Branch[];
  selectedBranchId?: number | null;
  lotes?: Lot[];
};

const expiryPeriods = [
  { days: 7, label: "1 Semana" },
  { days: 30, label: "1 Mes" },
  { days: 60, label: "2 Meses" },
  { days: 90, label: "3 Meses" },
  { days: 150, label: "5 Meses" },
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

function stockTarget(product: StockAlert): ProductContextTarget {
  return {
    id: product.id,
    name: product.nombre,
    fields: [
      { label: "Código", value: product.codigo ?? "—" },
      { label: "Código de barras", value: product.codigoBarras ?? "—" },
      { label: "Ubicación", value: product.ubicacion ?? "—" },
      { label: "Disponible", value: product.disponible.toLocaleString("es-BO") },
      { label: "Stock mínimo", value: product.minimo.toLocaleString("es-BO") },
    ],
  };
}

function lotTarget(lot: Lot, estado: string): ProductContextTarget {
  return {
    id: lot.producto.id,
    name: lot.producto.nombre,
    fields: [
      { label: "Ubicación", value: lot.producto.ubicacion ?? "—" },
      { label: "Lote", value: lot.numeroLote },
      { label: "Vencimiento", value: formatExpiryDate(lot.fechaVencimiento!) },
      { label: "Disponible", value: lot.cantidadDisponible.toLocaleString("es-BO") },
      { label: "Proveedor", value: lot.proveedor ?? "—" },
      { label: "Estado", value: estado },
    ],
  };
}

function alertDate(value: string | null) {
  return value ? formatExpiryDate(new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date(value))) : "—";
}

export function InventoryActivity() {
  const mobile = useTouchLayout() === "mobile";
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState("");
  const [lots, setLots] = useState<Lot[]>([]);
  const [lowStock, setLowStock] = useState<StockAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [alertTab, setAlertTab] = useState<"stock" | "expiry">("stock");
  const [expiryPeriod, setExpiryPeriod] = useState(7);
  const [refreshVersion, setRefreshVersion] = useState(0);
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

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams();
    if (branchId) query.set("branchId", branchId);
    const read = async <T,>(url: string, init?: RequestInit) => {
      const response = await fetch(url, { cache: "no-store", ...init });
      const result = (await response.json()) as T & { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudieron consultar las alertas.");
      return result;
    };

    void read<InventoryResponse>(`/api/inventario?${query.toString()}`)
      .then(async (result) => {
        if (!active) return;
        setBranches(result.branches ?? []);
        if (!branchId && result.selectedBranchId) setBranchId(String(result.selectedBranchId));
        const branch = branchId || String(result.selectedBranchId ?? "");
        if (!branch) return;
        const [alerts, lotResult] = await Promise.all([
          read<{ alerts: StockAlert[] }>(`/api/inventario/alertas?branchId=${branch}`, { method: "POST" }),
          read<InventoryResponse>(`/api/lotes?${new URLSearchParams({ branchId: branch, periodo: String(expiryPeriod) })}`),
        ]);
        if (!active) return;
        setLowStock(alerts.alerts);
        setLots(lotResult.lotes ?? []);
        setError("");
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudieron consultar las alertas.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [branchId, expiryPeriod, refreshVersion]);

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
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">Alertas de Inventario</h1>
        {branches.length > 0 && (
          <BranchViewSelect branches={branches} value={branchId} onChange={(value) => { setLoading(true); setBranchId(value); }} />
        )}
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
      ) : (
        <div className="space-y-4">
          <div className="flex gap-5 border-b border-slate-200">
            <button
              type="button"
              aria-pressed={alertTab === "stock"}
              onClick={() => setAlertTab("stock")}
              className={`border-b-2 px-1 pb-3 text-sm font-semibold ${alertTab === "stock" ? "border-emerald-700 text-emerald-800" : "border-transparent text-slate-500 hover:text-slate-800"}`}
            >
              Stock Bajo
            </button>
            <button
              type="button"
              aria-pressed={alertTab === "expiry"}
              onClick={() => setAlertTab("expiry")}
              className={`border-b-2 px-1 pb-3 text-sm font-semibold ${alertTab === "expiry" ? "border-emerald-700 text-emerald-800" : "border-transparent text-slate-500 hover:text-slate-800"}`}
            >
              Lotes por Vencer
            </button>
          </div>

          {alertTab === "stock" ? (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
                <h2 className="text-base font-semibold text-emerald-700">Reporte de Alertas de Stock Bajo</h2>
                <BotonesExportar informe={() => ({
                  title: "Alertas de Stock Bajo",
                  tables: [{ headers: ["Producto", "Stock Actual", "Stock Mínimo", "Diferencia", "Estado", "Fecha Alerta"], rows: lowStock.map((product) => [product.nombre, product.disponible, product.minimo, product.disponible - product.minimo, "ACTIVA", alertDate(product.fecha)]) }],
                  summary: [["Sucursal", branches.find((branch) => String(branch.id) === branchId)?.nombre ?? ""]],
                })} />
              </div>
              {lowStock.length ? (
                <>
                <div className="overflow-x-auto gd-wide-table">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr><th className="px-5 py-3 font-medium">Producto</th><th className="px-5 py-3 text-right font-medium">Stock Actual</th><th className="px-5 py-3 text-right font-medium">Stock Mínimo</th><th className="px-5 py-3 text-right font-medium">Diferencia</th><th className="px-5 py-3 text-center font-medium">Estado</th><th className="px-5 py-3 font-medium">Fecha Alerta</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lowStock.map((product) => (
                        <tr
                          key={product.id}
                          onContextMenu={(event) => inventoryContextMenu.openContextMenu(event, stockTarget(product))}
                        >
                          <td className="px-5 py-3.5 font-medium text-slate-800">{product.nombre}</td>
                          <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-slate-800">{product.disponible.toLocaleString("es-BO")}</td>
                          <td className="px-5 py-3.5 text-right tabular-nums text-slate-600">{product.minimo.toLocaleString("es-BO")}</td>
                          <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-rose-700">{(product.disponible - product.minimo).toLocaleString("es-BO")}</td>
                          <td className="px-5 py-3.5 text-center"><span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-800">ACTIVA</span></td>
                          <td className="px-5 py-3.5 text-slate-500">{alertDate(product.fecha)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {mobile && (
                  <ul className="gd-cards">
                    {lowStock.map((product) => (
                      <li key={product.id} className="gd-card">
                        <div className="gd-card-head">
                          <div className="gd-card-title">
                            <strong>{product.nombre}</strong>
                            <span>{product.codigoBarras || product.codigo || "Sin código"}</span>
                          </div>
                          <button type="button" className="gd-card-menu" aria-label={`Acciones de ${product.nombre}`} onClick={(event) => inventoryContextMenu.openContextMenu(event, stockTarget(product))}>
                            <MoreVertical size={18} />
                          </button>
                        </div>
                        <dl className="gd-card-grid">
                          <div><dt>Stock actual</dt><dd className="gd-strong">{product.disponible.toLocaleString("es-BO")}</dd></div>
                          <div><dt>Stock mínimo</dt><dd>{product.minimo.toLocaleString("es-BO")}</dd></div>
                          <div><dt>Diferencia</dt><dd className="gd-strong">{(product.disponible - product.minimo).toLocaleString("es-BO")}</dd></div>
                          <div><dt>Estado</dt><dd><span className="gd-badge gd-badge-warn">ACTIVA</span></dd></div>
                          <div className="gd-span-2"><dt>Fecha alerta</dt><dd>{alertDate(product.fecha)}</dd></div>
                        </dl>
                      </li>
                    ))}
                  </ul>
                )}
                </>
              ) : <p className="px-5 py-10 text-center text-sm text-slate-500">No hay alertas</p>}
            </section>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Próximos a vencer</p>
                  <p className="mt-1 text-2xl font-bold text-amber-900">{expiringLots.length}</p>
                </section>
                <section className="rounded-2xl border border-rose-200 bg-rose-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-rose-800">Vencidos Ya</p>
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
                  <BotonesExportar informe={() => ({
                    title: "Lotes por Vencer",
                    tables: [{ headers: ["Producto", "Lote #", "Fecha Vencimiento", "Días Restantes", "Proveedor", "Cantidad", "Estado"], rows: [...expiredLots, ...expiringLots].map((lot) => { const days = getDaysRemaining(lot.fechaVencimiento!, today); return [lot.producto.nombre, lot.numeroLote, formatExpiryDate(lot.fechaVencimiento!), Math.abs(days), lot.proveedor ?? "", lot.cantidadDisponible, expiredLots.includes(lot) ? "VENCIDO" : `Vence en ${days} días`]; }) }],
                    summary: [["Sucursal", branches.find((branch) => String(branch.id) === branchId)?.nombre ?? ""], ["Alertar dentro de", expiryPeriods.find((period) => period.days === expiryPeriod)?.label ?? ""], ["Vencidos", String(expiredLots.length)], ["Próximos a vencer", String(expiringLots.length)]],
                  })} />
                </div>

                {expiredLots.length + expiringLots.length > 0 ? (
                  <>
                  <div className="overflow-x-auto gd-wide-table">
                    <table className="w-full min-w-[1120px] text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3 font-medium">Producto</th>
                          <th className="px-5 py-3 font-medium">Lote #</th>
                          <th className="px-5 py-3 font-medium">Fecha Vencimiento</th>
                          <th className="px-5 py-3 text-right font-medium">Días Restantes</th>
                          <th className="px-5 py-3 font-medium">Proveedor</th>
                          <th className="px-5 py-3 text-right font-medium">Cantidad</th>
                          <th className="px-5 py-3 font-medium">Estado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {expiredLots.length > 0 && (
                          <>
                            <tr className="bg-rose-50">
                              <td colSpan={7} className="px-5 py-2 text-xs font-semibold uppercase text-rose-800">LOTES VENCIDOS</td>
                            </tr>
                            {expiredLots.map((lot) => {
                              const days = getDaysRemaining(lot.fechaVencimiento!, today);
                              return (
                                <tr
                                  key={lot.id}
                                  onContextMenu={(event) => inventoryContextMenu.openContextMenu(event, lotTarget(lot, "Vencido"))}
                                >
                                  <td className="px-5 py-3.5 font-medium text-slate-800">{lot.producto.nombre}</td>
                                  <td className="px-5 py-3.5">{lot.numeroLote}</td>
                                  <td className="px-5 py-3.5">{formatExpiryDate(lot.fechaVencimiento!)}</td>
                                  <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-rose-700">{Math.abs(days)} días</td>
                                  <td className="px-5 py-3.5 text-slate-600">{lot.proveedor || "—"}</td>
                                  <td className="px-5 py-3.5 text-right tabular-nums">{lot.cantidadDisponible}</td>
                                  <td className="px-5 py-3.5"><span className="rounded-full bg-rose-100 px-2.5 py-1 text-[10px] font-semibold text-rose-800">VENCIDO</span></td>
                                </tr>
                              );
                            })}
                          </>
                        )}
                        {expiringLots.length > 0 && (
                          <>
                            <tr className="bg-amber-50">
                              <td colSpan={7} className="px-5 py-2 text-xs font-semibold uppercase text-amber-800">PRÓXIMOS A VENCER</td>
                            </tr>
                            {expiringLots.map((lot) => {
                              const days = getDaysRemaining(lot.fechaVencimiento!, today);
                              return (
                                <tr
                                  key={lot.id}
                                  onContextMenu={(event) => inventoryContextMenu.openContextMenu(event, lotTarget(lot, `Vence en ${days} días`))}
                                >
                                  <td className="px-5 py-3.5 font-medium text-slate-800">{lot.producto.nombre}</td>
                                  <td className="px-5 py-3.5">{lot.numeroLote}</td>
                                  <td className="px-5 py-3.5">{formatExpiryDate(lot.fechaVencimiento!)}</td>
                                  <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-amber-700">{days} días</td>
                                  <td className="px-5 py-3.5 text-slate-600">{lot.proveedor || "—"}</td>
                                  <td className="px-5 py-3.5 text-right tabular-nums">{lot.cantidadDisponible}</td>
                                  <td className="px-5 py-3.5"><span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-semibold text-amber-800">Vence en {days}d</span></td>
                                </tr>
                              );
                            })}
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>
                  {mobile && (
                    <ul className="gd-cards">
                      {[...expiredLots, ...expiringLots].map((lot) => {
                        const days = getDaysRemaining(lot.fechaVencimiento!, today);
                        const expired = lot.fechaVencimiento!.slice(0, 10) <= today;
                        return (
                          <li key={lot.id} className={`gd-card ${expired ? "gd-lot-expired" : "gd-lot-soon"}`}>
                            <div className="gd-card-head">
                              <div className="gd-card-title">
                                <strong>{lot.producto.nombre}</strong>
                                <span>Lote {lot.numeroLote}</span>
                              </div>
                              <button type="button" className="gd-card-menu" aria-label={`Acciones de ${lot.producto.nombre}`} onClick={(event) => inventoryContextMenu.openContextMenu(event, lotTarget(lot, expired ? "Vencido" : `Vence en ${days} días`))}>
                                <MoreVertical size={18} />
                              </button>
                            </div>
                            <dl className="gd-card-grid">
                              <div><dt>Vencimiento</dt><dd>{formatExpiryDate(lot.fechaVencimiento!)}</dd></div>
                              <div><dt>{expired ? "Vencido hace" : "Días restantes"}</dt><dd className="gd-strong">{Math.abs(days)} días</dd></div>
                              <div><dt>Cantidad</dt><dd>{lot.cantidadDisponible}</dd></div>
                              <div><dt>Estado</dt><dd><span className={`gd-badge ${expired ? "gd-badge-bad" : "gd-badge-warn"}`}>{expired ? "VENCIDO" : "PRÓXIMO"}</span></dd></div>
                              <div className="gd-span-2"><dt>Proveedor</dt><dd>{lot.proveedor || "—"}</dd></div>
                            </dl>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  </>
                ) : (
                  <p className="px-5 py-10 text-center text-sm text-slate-500">
                    No hay lotes próximos a vencer
                  </p>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      <nav aria-label="Accesos de inventario" className="flex flex-wrap gap-3">
        <Link href="/inventario" className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Existencias y ajustes</Link>
        <Link href="/inventario/lotes" className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Control de lotes</Link>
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
