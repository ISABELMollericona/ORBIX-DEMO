"use client";

import { FormEvent, useEffect, useState } from "react";
import { Boxes, ClipboardCheck, Eye, MoreVertical, PackageSearch, Pencil } from "lucide-react";
import { ProductDetailsDialog, type ProductDetailField } from "@/components/product-details-dialog";
import { ProductEditDialogLauncher } from "@/components/product-edit-dialog-launcher";
import { useRowContextMenu } from "@/components/row-context-menu";
import { useShowMore } from "@/components/show-more";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { BotonesExportar } from "@/components/exportar";

type Branch = { id: number; nombre: string };
type InventoryProduct = {
  id: number;
  codigo: string | null;
  codigoBarras: string | null;
  nombre: string;
  ubicacion: string | null;
  precioVenta: number;
  minimo: number;
  disponible: number;
  subcategoria: { nombre: string; categoria: { nombre: string } } | null;
  categoria: { nombre: string } | null;
};
type InventoryMovement = {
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
type InventoryContextTarget = {
  id: number;
  name: string;
  fields: ProductDetailField[];
};

const money = new Intl.NumberFormat("es-BO", {
  style: "currency",
  currency: "BOB",
});
const dateTime = new Intl.DateTimeFormat("es-BO", {
  dateStyle: "short",
  timeStyle: "short",
});

const movementLabels: Record<string, string> = {
  AJUSTE: "Ajuste",
  ANULACION_COMPRA: "Anulación de compra",
  ANULACION_VENTA: "Anulación de venta",
  COMPRA: "Compra",
  CONTEO_FISICO: "Conteo físico",
  DESCARTE: "Descarte",
  DEVOLUCION_VENTA: "Devolución de venta",
  EDICION_COMPRA: "Edición de compra",
  INGRESO: "Ingreso",
  INGRESO_MANUAL: "Ingreso manual",
  SALIDA: "Salida",
  SALIDA_MANUAL: "Salida manual",
  TRASPASO_CANCELADO: "Traspaso cancelado",
  TRASPASO_ENTRADA: "Traspaso recibido",
  TRASPASO_SALIDA: "Traspaso enviado",
  VENTA: "Venta",
};

function movementLabel(movement: InventoryMovement) {
  const code = movement.subtipo || movement.tipo;
  return movementLabels[code] ?? code.replaceAll("_", " ").toLowerCase();
}

export default function InventoryPage() {
  const touchLayout = useTouchLayout();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState("");
  const [products, setProducts] = useState<InventoryProduct[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [detailsTarget, setDetailsTarget] = useState<InventoryContextTarget | null>(null);
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const inventoryContextMenu = useRowContextMenu<InventoryContextTarget>((target) => [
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

  const productList = useShowMore(products, { resetKey: branchId });
  const movementList = useShowMore(movements, { resetKey: branchId, desktop: 25 });

  useEffect(() => {
    let active = true;
    const url = branchId
      ? `/api/inventario?branchId=${encodeURIComponent(branchId)}`
      : "/api/inventario";

    void fetch(url, { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as {
          error?: string;
          branches?: Branch[];
          selectedBranchId?: number | null;
          products?: InventoryProduct[];
          movements?: InventoryMovement[];
        };
        if (!response.ok) throw new Error(result.error || "No se pudo consultar el inventario.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        const availableBranches = result.branches ?? [];
        setBranches(availableBranches);
        setProducts(result.products ?? []);
        setMovements(result.movements ?? []);
        if (!branchId && result.selectedBranchId) {
          setBranchId(String(result.selectedBranchId));
        }
        setError("");
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "No se pudo consultar el inventario.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [branchId, refreshVersion]);

  return (
    <div className="gd-inv space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">
            Operaciones
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
            Inventario
          </h1>
          <p className="mt-2 text-sm text-slate-500">Existencias y productos por sucursal.</p>
        </div>
        {branches.length > 0 && (
          <label className="min-w-56">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Sucursal</span>
            <select
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800"
            >
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>{branch.nombre}</option>
              ))}
              {branchId === "todas" && <option value="todas">Todas (consolidado)</option>}
              </select>
          </label>
        )}
      </header>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </p>
      )}

      {branches.length > 0 && (
        <InventoryAdjustmentForm
          key={branchId}
          branchId={branchId}
          products={products}
          onSaved={(message) => {
            setNotice(message);
            setRefreshVersion((version) => version + 1);
          }}
          onStale={() => {
            setNotice("");
            setRefreshVersion((version) => version + 1);
          }}
        />
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          Cargando existencias…
        </div>
      ) : products.length > 0 ? (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-4">
            <Boxes size={17} className="text-emerald-700" />
            <p className="text-sm font-medium text-slate-700">
              {products.length} productos con control de inventario
            </p>
            <BotonesExportar className="ml-auto" informe={() => ({
              title: "Existencias",
              tables: [{ headers: ["Código", "Producto", "Ubicación", "Categoría", "Existencia", "Mínimo", "Precio venta"], rows: products.map((product) => [product.codigo ?? "", product.nombre, product.ubicacion ?? "", product.subcategoria ? `${product.subcategoria.categoria.nombre} / ${product.subcategoria.nombre}` : product.categoria?.nombre ?? "", product.disponible, product.minimo, product.precioVenta.toFixed(2)]) }],
              summary: [["Sucursal", branches.find((branch) => String(branch.id) === branchId)?.nombre ?? "Todas"], ["Productos", String(products.length)]],
            })} />
          </div>
          <div className="overflow-x-auto gd-wide-table">
            <table className="w-full min-w-[690px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Producto</th>
                  <th className="px-5 py-3 font-medium">Ubicación</th>
                  <th className="px-5 py-3 font-medium">Categoría</th>
                  <th className="px-5 py-3 text-right font-medium">Existencia</th>
                  <th className="px-5 py-3 text-right font-medium">Mínimo</th>
                  <th className="px-5 py-3 text-right font-medium">Precio venta</th>
                  <th className="px-5 py-3 text-center font-medium">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {productList.visible.map((product) => {
                  const low = product.disponible <= product.minimo;
                  return (
                    <tr
                      key={product.id}
                      onContextMenu={(event) => inventoryContextMenu.openContextMenu(event, {
                        id: product.id,
                        name: product.nombre,
                        fields: [
                          { label: "Código", value: product.codigo ?? "—" },
                          { label: "Código de barras", value: product.codigoBarras ?? "—" },
                          { label: "Ubicación", value: product.ubicacion ?? "—" },
                          { label: "Categoría", value: product.subcategoria ? `${product.subcategoria.categoria.nombre} / ${product.subcategoria.nombre}` : product.categoria?.nombre ?? "—" },
                          { label: "Existencia", value: product.disponible.toLocaleString("es-BO") },
                          { label: "Stock mínimo", value: product.minimo.toLocaleString("es-BO") },
                          { label: "Precio de venta", value: money.format(product.precioVenta) },
                        ],
                      })}
                    >
                      <td className="px-5 py-3.5">
                        <span className="block font-medium text-slate-800">{product.nombre}</span>
                        <span className="mt-0.5 block text-xs text-slate-500">
                          {product.codigoBarras || product.codigo || "Sin código"}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">{product.ubicacion || "—"}</td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {product.subcategoria
                          ? `${product.subcategoria.categoria.nombre} / ${product.subcategoria.nombre}`
                          : product.categoria?.nombre ?? "Sin categoría"}
                      </td>
                      <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-slate-800">
                        {product.disponible.toLocaleString("es-BO")}
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-slate-500">
                        {product.minimo.toLocaleString("es-BO")}
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-slate-700">
                        {money.format(product.precioVenta)}
                      </td>
                      <td className="px-5 py-3.5 text-center">
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${low ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>
                          {low ? "Stock bajo" : "Disponible"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {touchLayout === "mobile" && (
            <ul className="gd-cards">
              {productList.visible.map((product) => {
                const low = product.disponible <= product.minimo;
                return (
                  <li key={product.id} className="gd-card">
                    <div className="gd-card-head">
                      <div className="gd-card-title">
                        <strong>{product.nombre}</strong>
                        <span>{product.codigoBarras || product.codigo || "Sin código"}</span>
                      </div>
                      <button
                        type="button"
                        className="gd-card-menu"
                        aria-label={`Acciones de ${product.nombre}`}
                        onClick={(event) => inventoryContextMenu.openContextMenu(event, {
                          id: product.id,
                          name: product.nombre,
                          fields: [
                            { label: "Código", value: product.codigo ?? "—" },
                            { label: "Código de barras", value: product.codigoBarras ?? "—" },
                            { label: "Ubicación", value: product.ubicacion ?? "—" },
                            { label: "Categoría", value: product.subcategoria ? `${product.subcategoria.categoria.nombre} / ${product.subcategoria.nombre}` : product.categoria?.nombre ?? "—" },
                            { label: "Existencia", value: product.disponible.toLocaleString("es-BO") },
                            { label: "Stock mínimo", value: product.minimo.toLocaleString("es-BO") },
                            { label: "Precio de venta", value: money.format(product.precioVenta) },
                          ],
                        })}
                      >
                        <MoreVertical size={18} />
                      </button>
                    </div>
                    <dl className="gd-card-grid">
                      <div><dt>Existencia</dt><dd className="gd-strong">{product.disponible.toLocaleString("es-BO")}</dd></div>
                      <div><dt>Mínimo</dt><dd>{product.minimo.toLocaleString("es-BO")}</dd></div>
                      <div><dt>Precio</dt><dd>{money.format(product.precioVenta)}</dd></div>
                      <div>
                        <dt>Estado</dt>
                        <dd>
                          <span className={`gd-badge ${low ? "gd-badge-warn" : "gd-badge-ok"}`}>
                            {low ? "Stock bajo" : "Disponible"}
                          </span>
                        </dd>
                      </div>
                    </dl>
                  </li>
                );
              })}
            </ul>
          )}
          {productList.moreButton}
        </section>
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center shadow-sm">
          <PackageSearch size={28} className="mx-auto text-slate-300" />
          <p className="mt-3 font-semibold text-slate-800">
            {branches.length ? "No hay productos con inventario" : "No tienes sucursales asignadas"}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {branches.length
              ? "Registra una compra para aumentar las existencias de la sucursal."
              : "Solicita que te asignen una sucursal activa."}
          </p>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-4">
          <ClipboardCheck size={17} className="text-emerald-700" />
          <h2 className="text-sm font-semibold text-slate-800">Historial de movimientos</h2>
          <span className="ml-auto text-xs text-slate-500">Últimos {movements.length}</span>
          <BotonesExportar informe={() => ({
            title: "Historial de movimientos",
            tables: [{ headers: ["Fecha", "Producto", "Movimiento", "Motivo", "Cantidad", "Existencia anterior", "Existencia posterior"], rows: movements.map((movement) => [dateTime.format(new Date(movement.createdAt)), movement.producto.nombre, movementLabel(movement), movement.motivo ?? "", movement.cantidad, movement.stockAnterior ?? "", movement.stockPosterior ?? ""]) }],
            summary: [["Sucursal", branches.find((branch) => String(branch.id) === branchId)?.nombre ?? "Todas"]],
          })} />
        </div>
        {movements.length ? (
          <>
          <div className="overflow-x-auto gd-wide-table">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Fecha</th>
                  <th className="px-5 py-3 font-medium">Producto</th>
                  <th className="px-5 py-3 font-medium">Movimiento</th>
                  <th className="px-5 py-3 font-medium">Motivo</th>
                  <th className="px-5 py-3 text-right font-medium">Cambio de existencia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movementList.visible.map((movement) => (
                  <tr
                    key={movement.id}
                    onContextMenu={(event) => inventoryContextMenu.openContextMenu(event, {
                      id: movement.producto.id,
                      name: movement.producto.nombre,
                      fields: [
                        { label: "Movimiento", value: movementLabel(movement) },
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
                    <td className="px-5 py-3 text-slate-600">{movementLabel(movement)}</td>
                    <td className="max-w-[280px] truncate px-5 py-3 text-slate-500" title={movement.motivo || ""}>{movement.motivo || "—"}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-700">
                      {movement.stockAnterior === null || movement.stockPosterior === null
                        ? movement.cantidad.toLocaleString("es-BO")
                        : `${movement.stockAnterior.toLocaleString("es-BO")} → ${movement.stockPosterior.toLocaleString("es-BO")}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {touchLayout === "mobile" && (
            <ul className="gd-cards">
              {movementList.visible.map((movement) => (
                <li key={movement.id} className="gd-card">
                  <div className="gd-card-head">
                    <div className="gd-card-title">
                      <strong>{movement.producto.nombre}</strong>
                      <span>{dateTime.format(new Date(movement.createdAt))}</span>
                    </div>
                  </div>
                  <dl className="gd-card-grid">
                    <div><dt>Movimiento</dt><dd>{movementLabel(movement)}</dd></div>
                    <div>
                      <dt>Existencia</dt>
                      <dd className="gd-strong">
                        {movement.stockAnterior === null || movement.stockPosterior === null
                          ? movement.cantidad.toLocaleString("es-BO")
                          : `${movement.stockAnterior.toLocaleString("es-BO")} → ${movement.stockPosterior.toLocaleString("es-BO")}`}
                      </dd>
                    </div>
                    <div className="gd-span-2"><dt>Motivo</dt><dd>{movement.motivo || "—"}</dd></div>
                  </dl>
                </li>
              ))}
            </ul>
          )}
          {movementList.moreButton}
          </>
        ) : (
          <p className="px-5 py-8 text-center text-sm text-slate-500">Todavía no hay movimientos registrados para esta sucursal.</p>
        )}
      </section>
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
          description="Información del producto y del movimiento seleccionado."
          fields={detailsTarget.fields}
          onClose={() => setDetailsTarget(null)}
        />
      )}
    </div>
  );
}

function InventoryAdjustmentForm({
  branchId,
  products,
  onSaved,
  onStale,
}: {
  branchId: string;
  products: InventoryProduct[];
  onSaved: (message: string) => void;
  onStale: () => void;
}) {
  const [productId, setProductId] = useState("");
  const [countedQuantity, setCountedQuantity] = useState("");
  // Existencia que se mostraba al contar; si ya es otra, el servidor no aplica el ajuste.
  const [seenQuantity, setSeenQuantity] = useState(0);
  const [reason, setReason] = useState("");
  const [lotNumber, setLotNumber] = useState("");
  const [lotExpiry, setLotExpiry] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const selectedProduct = products.find((product) => product.id === Number(productId));
  const adds = !!productId && Number(countedQuantity) > seenQuantity;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/inventario", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId: Number(branchId),
          productId: Number(productId),
          countedQuantity: Number(countedQuantity),
          expectedQuantity: seenQuantity,
          reason,
          ...(adds ? { numeroLote: lotNumber, vencimiento: lotExpiry } : {}),
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        adjustment?: { productName: string; previous: number; counted: number };
        message?: string;
        offline?: boolean;
      };
      if (response.ok && result.offline) {
        window.alert(result.message);
        setProductId("");
        setCountedQuantity("");
        setReason("");
        return;
      }
      if (response.status === 409) {
        // Se vuelve a elegir el producto para contar contra la existencia actual.
        setProductId("");
        setCountedQuantity("");
        onStale();
      }
      if (!response.ok || !result.adjustment) {
        throw new Error(result.error || "No se pudo registrar el ajuste.");
      }
      onSaved(
        `Existencia de ${result.adjustment.productName} ajustada de ${result.adjustment.previous.toLocaleString("es-BO")} a ${result.adjustment.counted.toLocaleString("es-BO")}.`,
      );
      setReason("");
      setLotNumber("");
      setLotExpiry("");
      setSeenQuantity(result.adjustment.counted);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "No se pudo registrar el ajuste.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center gap-2">
        <ClipboardCheck size={17} className="text-emerald-700" />
        <h2 className="text-sm font-semibold text-slate-800">Ajuste por conteo físico</h2>
      </div>
      {error && <p role="alert" className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
      {products.length ? (
        <form onSubmit={submit} className="gd-count-form grid gap-3 md:grid-cols-2 md:items-end xl:grid-cols-[minmax(0,1.3fr)_minmax(150px,0.65fr)_minmax(200px,1.4fr)_auto]">
          <label className="space-y-1 text-xs font-medium text-slate-600">
            Producto *
            <select required value={productId} onChange={(event) => {
              const nextProductId = event.target.value;
              setProductId(nextProductId);
              const nextProduct = products.find((product) => product.id === Number(nextProductId));
              setCountedQuantity(nextProduct ? String(nextProduct.disponible) : "");
              setSeenQuantity(nextProduct?.disponible ?? 0);
            }} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">
              <option value="">Selecciona un producto</option>
              {products.map((product) => <option key={product.id} value={product.id}>{product.nombre}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium text-slate-600">
            Existencia contada *
            <input required type="number" min="0" max="1000000" step="0.001" value={countedQuantity} onChange={(event) => setCountedQuantity(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm" />
          </label>
          <label className="space-y-1 text-xs font-medium text-slate-600">
            Motivo del ajuste *
            <input required minLength={3} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Conteo físico, merma, corrección…" className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm" />
          </label>
          {adds && (
            <>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Número de lote *
                <input required maxLength={100} value={lotNumber} onChange={(event) => setLotNumber(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm" />
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-600">
                Vencimiento *
                <input required type="date" value={lotExpiry} onChange={(event) => setLotExpiry(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm" />
              </label>
            </>
          )}
          <button type="submit" disabled={submitting || !branchId || !productId} className="h-10 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
            {submitting ? "Guardando…" : "Aplicar ajuste"}
          </button>
          {selectedProduct && (
            <p className="text-xs text-slate-500 md:col-span-2 xl:col-span-4">
              Existencia registrada: {selectedProduct.disponible.toLocaleString("es-BO")}
            </p>
          )}
        </form>
      ) : (
        <p className="text-sm text-slate-500">Registra productos con control de inventario para poder ajustar sus existencias.</p>
      )}
    </section>
  );
}
