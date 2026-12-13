// Anchos de columna: se guardan en el navegador y en el servidor, como en CHAVIX
// (Productos y catálogo de Facturación).
export const productColumnResizeKey = "orbix_product_column_widths_v1";
export const salesCatalogResizeKey = "orbix-sales-catalog-columns";
export const columnResizeKeys: string[] = [productColumnResizeKey, salesCatalogResizeKey];

type Widths = Record<string, number>;

export async function saveColumnWidths(key: string, widths: Widths): Promise<boolean> {
  const columnas = Object.entries(widths).map(([k, w]) => ({ k, w }));
  if (!columnResizeKeys.includes(key) || columnas.length === 0) return false;
  try {
    const response = await fetch(`/api/column-resize/${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ columnas }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Anchos guardados en el servidor, o null si no hay (o no se pudieron leer). */
export async function loadColumnWidths(key: string): Promise<Widths | null> {
  if (!columnResizeKeys.includes(key)) return null;
  try {
    const response = await fetch(`/api/column-resize/${encodeURIComponent(key)}`, { cache: "no-store" });
    if (!response.ok) return null;
    const result = (await response.json()) as { data?: { k: string; w: number }[] };
    return result.data?.length ? Object.fromEntries(result.data.map(({ k, w }) => [k, w])) : null;
  } catch {
    return null;
  }
}
