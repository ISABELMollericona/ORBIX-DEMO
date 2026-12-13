"use client";

import { useState, type MouseEvent } from "react";
import { Eye, Pencil } from "lucide-react";
import { ProductDetailsDialog } from "@/components/product-details-dialog";
import { ProductEditDialogLauncher } from "@/components/product-edit-dialog-launcher";
import { useRowContextMenu } from "@/components/row-context-menu";

type MenuProduct = {
  id: number;
  nombre: string;
  codigo?: string;
  codigoBarras?: string;
  ubicacion?: string;
  minimo?: number;
  existencia?: number;
};

// Clic derecho propio de ORBIX en Ingresos y Salidas (se conserva por la decisión D1).
export function useInventoryProductMenu(onEdited: () => void) {
  const [details, setDetails] = useState<MenuProduct | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const menu = useRowContextMenu<MenuProduct>((product) => [
    { label: "Editar producto", icon: <Pencil size={14} />, onSelect: () => setEditingId(product.id) },
    { label: "Ver detalles", icon: <Eye size={14} />, onSelect: () => setDetails(product) },
  ]);

  return {
    open: (event: MouseEvent<HTMLElement>, product: MenuProduct | undefined) => {
      if (product) menu.openContextMenu(event, product);
    },
    elements: (
      <>
        {menu.contextMenu}
        {editingId !== null && (
          <ProductEditDialogLauncher
            productId={editingId}
            onClose={() => {
              setEditingId(null);
              onEdited();
            }}
          />
        )}
        {details && (
          <ProductDetailsDialog
            name={details.nombre}
            description="Información del producto y del registro seleccionado."
            fields={[
              { label: "Código", value: details.codigo || "—" },
              { label: "Código de barras", value: details.codigoBarras || "—" },
              { label: "Ubicación", value: details.ubicacion || "—" },
              { label: "Disponible", value: details.existencia?.toLocaleString("es-BO") ?? "—" },
              { label: "Stock mínimo", value: details.minimo?.toLocaleString("es-BO") ?? "—" },
            ]}
            onClose={() => setDetails(null)}
          />
        )}
      </>
    ),
  };
}

export const inventoryToolbarLinks = [
  { label: "Existencias", href: "/inventario" },
  { label: "Ingresos", href: "/inventario/ingresos" },
  { label: "Salidas", href: "/inventario/salidas" },
  { label: "Informes / Kardex", href: "/inventario/reportes" },
  { label: "Compras", href: "/compras" },
  { label: "Pedidos", href: "/compras/pedidos" },
  { label: "Proveedores", href: "/proveedores" },
  { label: "Productos", href: "/productos" },
];
