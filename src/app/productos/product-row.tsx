"use client";

import type { MouseEvent } from "react";

export type ProductColumnKey =
  | "codigo"
  | "nombre"
  | "nombreGenerico"
  | "presentacion"
  | "marca"
  | "categoria"
  | "subcategoria"
  | "unidadMedida"
  | "codigoBarras"
  | "codigoProductoSin"
  | "productoSin"
  | "codigoActividadSin"
  | "precioCompra"
  | "margenUtilidad"
  | "precioVenta"
  | "disponible"
  | "cantMinInventario"
  | "cantMaxInventario"
  | "controlInventario"
  | "estado"
  | "createdAt"
  | "updatedAt";

export type Product = {
  id: number;
  codigo: string | null;
  codigoBarras: string | null;
  nombre: string;
  nombreGenerico: string | null;
  presentacion: string | null;
  precioCompra: number;
  precioVenta: number;
  margenUtilidad: number | null;
  codigoProductoSin: number | null;
  productoSin: string | null;
  codigoActividadSin: string | null;
  cantMinInventario: number | null;
  cantMaxInventario: number | null;
  idSubcategoria: number | null;
  idMarca: number | null;
  estado: string;
  createdAt: string;
  updatedAt: string;
  granel: boolean;
  perecedero: boolean;
  controlInventario: boolean;
  disponible: number;
  subcategoria: { nombre: string | null; idCategoria: number; categoria: { nombre: string } } | null;
  marca: { nombre: string } | null;
  unidadMedida: { nombre: string; abreviatura: string | null } | null;
};

// Fecha «Y-m-d H:i» en hora de Bolivia, igual en el servidor y en el navegador.
const dateTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/La_Paz",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

export function productColumnValue(product: Product, column: ProductColumnKey): string | number | null {
  switch (column) {
    case "marca":
      return product.marca?.nombre ?? null;
    case "categoria":
      return product.subcategoria?.categoria.nombre ?? null;
    case "subcategoria":
      return product.subcategoria?.nombre ?? null;
    case "unidadMedida":
      return product.unidadMedida?.nombre ?? null;
    case "margenUtilidad":
      return product.margenUtilidad ??
        (product.precioCompra > 0
          ? ((product.precioVenta - product.precioCompra) / product.precioCompra) * 100
          : null);
    case "disponible":
      return product.controlInventario ? product.disponible : null;
    case "controlInventario":
      return product.controlInventario ? "SI" : "NO";
    default:
      return product[column];
  }
}

export function productColumnText(product: Product, column: ProductColumnKey): string {
  const value = productColumnValue(product, column);
  if (value === null || value === "") return "";
  if (column === "precioCompra" || column === "precioVenta" || column === "margenUtilidad") return Number(value).toFixed(2);
  if (column === "createdAt" || column === "updatedAt") return dateTime.format(new Date(value));
  return String(value);
}

const rightColumns: ProductColumnKey[] = ["precioCompra", "margenUtilidad", "precioVenta", "disponible", "cantMinInventario", "cantMaxInventario"];

export function ProductRow({
  product,
  visibleColumns,
  selected,
  onSelect,
  onContextMenu,
}: {
  product: Product;
  visibleColumns: ProductColumnKey[];
  selected: boolean;
  onSelect: () => void;
  onContextMenu: (event: MouseEvent<HTMLTableRowElement>) => void;
}) {
  return (
    <tr
      aria-selected={selected}
      tabIndex={0}
      onClick={onSelect}
      onContextMenu={onContextMenu}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      className={`cursor-pointer ${selected ? "bg-[var(--orbix-brand-soft)]" : "bg-white hover:bg-slate-50"}`}
    >
      {visibleColumns.map((column) => (
        <td
          key={column}
          className={`truncate px-3 py-2.5 text-slate-700 ${rightColumns.includes(column) ? "text-right tabular-nums" : ""}`}
        >
          {productColumnText(product, column)}
        </td>
      ))}
    </tr>
  );
}
