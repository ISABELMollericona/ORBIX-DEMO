/** Port de EstadoRecepcionSiat: 901 pendiente, 902 rechazado, 903/908 validado, 904 observado. */
export type EstadoRecepcion = "pendiente" | "rechazado" | "validado" | "observado" | "desconocido";
const POR_CODIGO: Record<number, EstadoRecepcion> = { 901: "pendiente", 902: "rechazado", 903: "validado", 904: "observado", 908: "validado" };
const POR_DESC: Record<string, EstadoRecepcion> = {
  PENDIENTE: "pendiente", RECHAZADA: "rechazado", RECHAZADO: "rechazado", PROCESADA: "validado", PROCESADO: "validado",
  VALIDADA: "validado", VALIDADO: "validado", OBSERVADA: "observado", OBSERVADO: "observado",
};
export function resolverEstado(r: any): EstadoRecepcion {
  const c = r?.codigoEstado ?? r?.codigoRecepcionEstado;
  if (c != null && c !== "" && POR_CODIGO[Number(c)]) return POR_CODIGO[Number(c)];
  const d = String(r?.codigoDescripcion ?? "").trim().toUpperCase();
  return (d && POR_DESC[d]) || "desconocido";
}
