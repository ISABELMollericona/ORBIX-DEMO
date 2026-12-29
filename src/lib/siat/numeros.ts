/** Redondeo estilo PHP round() (mitad hacia afuera, tolera 1.005 → 1.01). */
export function round(x: number, dec = 2): number {
  const s = x < 0 ? -1 : 1, a = Math.abs(x);
  return s * Number(Math.round(Number(a + "e" + dec)) + "e-" + dec) || 0;
}
/** number_format($x, 2, '.', '') */
export const fmt = (x: number, dec = 2) => round(x, dec).toFixed(dec);
export const num = (v: unknown, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
