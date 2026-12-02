"use client";

import { useEffect, useState } from "react";
import { Eye, Pencil } from "lucide-react";
import { ProductDetailsDialog, type ProductDetailField } from "@/components/product-details-dialog";
import { ProductEditDialogLauncher } from "@/components/product-edit-dialog-launcher";
import { useRowContextMenu } from "@/components/row-context-menu";

type Branch = { id: number; nombre: string };
type Lot = {
  id: number;
  numeroLote: string;
  fechaVencimiento: string | null;
  cantidadInicial: number;
  cantidadDisponible: number;
  estado: string;
  proveedor: string | null;
  producto: {
    id: number;
    nombre: string;
    codigo: string | null;
    ubicacion: string | null;
  };
};
type LotsResponse = {
  error?: string;
  branches?: Branch[];
  selectedBranchId?: number | null;
  lotes?: Lot[];
};
type LotContextTarget = {
  id: number;
  name: string;
  fields: ProductDetailField[];
};

function formatDate(value: string | null) {
  if (!value) return "Sin fecha";
  const date = new Date(`${value.slice(0, 10)}T12:00:00-04:00`);
  return new Intl.DateTimeFormat("es-BO", {
    dateStyle: "medium",
    timeZone: "America/La_Paz",
  }).format(date);
}

export default function LotsPage() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState("");
  const [lots, setLots] = useState<Lot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [detailsTarget, setDetailsTarget] = useState<LotContextTarget | null>(null);
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const lotContextMenu = useRowContextMenu<LotContextTarget>((target) => [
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
    const url = branchId ? `/api/lotes?branchId=${encodeURIComponent(branchId)}` : "/api/lotes";
    void fetch(url, { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as LotsResponse;
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar los lotes.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        const availableBranches = result.branches ?? [];
        setBranches(availableBranches);
        setLots(result.lotes ?? []);
        if (!branchId && result.selectedBranchId) {
          setBranchId(String(result.selectedBranchId));
        }
        setError("");
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "No se pudieron cargar los lotes.",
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
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">
            Inventario
          </p>
          <h1 className="mt-2 text-3xl font-semibold">Control de lotes</h1>
          <p className="mt-2 text-sm text-slate-500">
            Lotes y existencias vinculados a las compras de cada sucursal.
          </p>
        </div>
        {branches.length > 0 && (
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
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>{branch.nombre}</option>
              ))}
            </select>
          </label>
        )}
      </header>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </p>
      )}

      {loading ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          Cargando lotes…
        </section>
      ) : branches.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500">
          No tienes sucursales activas asignadas.
        </section>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <p className="text-sm font-medium text-slate-700">{lots.length} lotes registrados</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Producto</th>
                  <th className="px-5 py-3 font-medium">Ubicación</th>
                  <th className="px-5 py-3 font-medium">N.º de lote</th>
                  <th className="px-5 py-3 font-medium">Vencimiento</th>
                  <th className="px-5 py-3 font-medium">Proveedor</th>
                  <th className="px-5 py-3 text-right font-medium">Disponible</th>
                  <th className="px-5 py-3 text-right font-medium">Recibido</th>
                  <th className="px-5 py-3 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lots.map((lot) => (
                  <tr
                    key={lot.id}
                    onContextMenu={(event) => lotContextMenu.openContextMenu(event, {
                      id: lot.producto.id,
                      name: lot.producto.nombre,
                      fields: [
                        { label: "Código", value: lot.producto.codigo ?? "—" },
                        { label: "Ubicación", value: lot.producto.ubicacion ?? "—" },
                        { label: "N.º de lote", value: lot.numeroLote },
                        { label: "Vencimiento", value: formatDate(lot.fechaVencimiento) },
                        { label: "Proveedor", value: lot.proveedor ?? "—" },
                        { label: "Disponible", value: lot.cantidadDisponible.toLocaleString("es-BO") },
                        { label: "Recibido", value: lot.cantidadInicial.toLocaleString("es-BO") },
                        { label: "Estado del lote", value: lot.estado },
                      ],
                    })}
                  >
                    <td className="px-5 py-3.5">
                      <span className="block font-medium text-slate-800">{lot.producto.nombre}</span>
                      <span className="text-xs text-slate-500">{lot.producto.codigo ?? "Sin código"}</span>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{lot.producto.ubicacion || "—"}</td>
                    <td className="px-5 py-3.5">{lot.numeroLote}</td>
                    <td className="px-5 py-3.5">{formatDate(lot.fechaVencimiento)}</td>
                    <td className="px-5 py-3.5 text-slate-600">{lot.proveedor || "—"}</td>
                    <td className="px-5 py-3.5 text-right font-semibold tabular-nums">{lot.cantidadDisponible}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-slate-600">{lot.cantidadInicial}</td>
                    <td className="px-5 py-3.5">{lot.estado}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {lots.length === 0 && (
            <p className="px-5 py-10 text-center text-sm text-slate-500">
              No hay lotes registrados para esta sucursal.
            </p>
          )}
        </section>
      )}
      {lotContextMenu.contextMenu}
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
          description="Información del producto y del lote seleccionado."
          fields={detailsTarget.fields}
          onClose={() => setDetailsTarget(null)}
        />
      )}
    </div>
  );
}
