/** Una operación que puede hacerse sin internet y enviarse después. */
export type Operacion = {
  metodo: "POST" | "PUT" | "PATCH";
  /** Ruta sin parámetros. */
  ruta: RegExp;
  /** Nombre corto para la lista de pendientes: «Venta de Bs 25,00», «Cliente Ana». */
  titulo: (body: Record<string, unknown>) => string;
  /** Si devuelve false, ese envío no se guarda (por ejemplo una anulación). */
  aplica?: (body: Record<string, unknown>) => boolean;
  /** Lo que la pantalla recibe mientras no hay internet (además de { offline: true }). */
  respuesta?: (body: Record<string, unknown>) => Record<string, unknown> | Promise<Record<string, unknown>>;
};

export type Envio = {
  id: string;
  usuarioId: number;
  creado: string;
  metodo: string;
  url: string;
  headers: Record<string, string>;
  body: string;
  titulo: string;
  estado: "pendiente" | "enviado" | "error" | "descartado";
  error?: string;
  respuesta?: string;
};
