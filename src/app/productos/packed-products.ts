import type { Product } from "./product-row";

// Miles de productos viajan al navegador: los nombres de los campos van una sola vez y cada producto es una fila.
export type PackedProducts = { keys: Array<keyof Product>; rows: unknown[][] };

export function packProducts(products: Product[]): PackedProducts {
  const keys = products.length ? (Object.keys(products[0]) as Array<keyof Product>) : [];
  return { keys, rows: products.map((product) => keys.map((key) => product[key])) };
}

export function unpackProducts({ keys, rows }: PackedProducts): Product[] {
  return rows.map((row) => Object.fromEntries(keys.map((key, index) => [key, row[index]])) as Product);
}
