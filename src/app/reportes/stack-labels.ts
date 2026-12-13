import type { CSSProperties } from "react";

/** Encabezados de una tabla «ga-stack»: en el celular cada fila es una ficha y responsive-a.css rotula cada dato. */
export function stackLabels(headers: readonly string[]) {
  return Object.fromEntries(headers.map((header, index) => [`--ga-l${index + 1}`, JSON.stringify(header)])) as CSSProperties;
}
