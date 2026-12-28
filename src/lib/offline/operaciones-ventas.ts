import type { Operacion } from "./tipos";

/** Operaciones del punto de venta que funcionan sin internet. */
export const operacionesVentas: Operacion[] = [
  {
    metodo: "POST",
    ruta: /^\/api\/ventas$/,
    titulo: (body) => `Venta de Bs ${(Number(body.total) || 0).toFixed(2).replace(".", ",")}`,
    // A crédito solo se puede fiar a un cliente que ya está registrado.
    aplica: (body) => body.method !== "CREDITO" || typeof body.customerId === "number",
  },
];
