/** La caja abierta es de una sucursal distinta a la elegida arriba (las ventas hechas sin internet no se frenan). */
export function otherBranchCashier(request: Request, branchId: number | null) {
  if (!branchId || request.headers.has("x-orbix-ocurrido")) return false;
  const selected = request.headers.get("cookie")?.match(/(?:^|;\s*)orbix-sucursal-id=(\d+)/)?.[1];
  return Boolean(selected) && Number(selected) !== branchId;
}
export const otherBranchMessage = "Tu caja abierta es de otra sucursal. Cambia a esa sucursal arriba, o cierra la caja y abre una aquí.";
