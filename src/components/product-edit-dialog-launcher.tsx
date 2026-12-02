"use client";

import { useEffect, useState } from "react";
import { ModalDialog } from "@/components/modal-dialog";
import { ProductRow, type CatalogOption, type Product, type Subcategory } from "@/app/productos/product-row";

type ProductEditData = {
  product: Product;
  subcategories: Subcategory[];
  brands: CatalogOption[];
  units: CatalogOption[];
};

export function ProductEditDialogLauncher({
  productId,
  onClose,
}: {
  productId: number;
  onClose: () => void;
}) {
  const [data, setData] = useState<ProductEditData | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/productos/${productId}/edicion`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = (await response.json()) as ProductEditData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo cargar el producto.");
        return result;
      })
      .then(setData)
      .catch((loadError: unknown) => {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : "No se pudo cargar el producto.");
        }
      });
    return () => controller.abort();
  }, [attempt, productId]);

  if (data) {
    return (
      <ProductRow
        product={data.product}
        subcategories={data.subcategories}
        brands={data.brands}
        units={data.units}
        visibleColumns={[]}
        canEdit
        selected={false}
        editing
        onSelect={() => {}}
        onContextMenu={() => {}}
        onCancelEdit={onClose}
        dialogOnly
      />
    );
  }

  return (
    <ModalDialog
      title={error ? "No se pudo abrir la edición" : "Cargando producto"}
      description={error || "Obteniendo los datos necesarios para editar el producto."}
      cancelLabel="Cerrar"
      onClose={onClose}
      onConfirm={error ? () => {
        setData(null);
        setError("");
        setAttempt((current) => current + 1);
      } : undefined}
      confirmLabel="Reintentar"
    />
  );
}
