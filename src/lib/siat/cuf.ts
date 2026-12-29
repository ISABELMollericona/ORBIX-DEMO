import { fechaCuf } from "./tiempo";

/** Módulo 11 del SIN (port de CufService::calcularBase11, incluida su regla de 10 → '1'). */
export function base11(cadena: string): string {
  let suma = 0, mult = 2;
  for (let i = cadena.length - 1; i >= 0; i--) {
    suma += mult * Number(cadena[i]);
    if (++mult > 9) mult = 2;
  }
  const dig = suma % 11;
  if (dig === 10) return "1";
  if (dig === 11) return "0";
  return String(dig);
}

export type CufParams = {
  nit: string | number; fecha: Date; sucursal: number; modalidad: number; tipoEmision: number;
  tipoFactura: number; tipoDocumentoSector: number; numeroFactura: number; puntoVenta: number;
  codigoControlCufd: string;
};

/** Port exacto de CufService::generar (53 dígitos + módulo 11 → base 16 + código de control del CUFD). */
export function generarCuf(p: CufParams): string {
  const control = String(p.codigoControlCufd ?? "").trim().toUpperCase();
  if (!control) throw new Error("generarCuf: codigoControlCufd está vacío.");
  const pad = (v: string | number, n: number) => String(v).padStart(n, "0");
  const cadena53 =
    pad(String(p.nit).trim(), 13) + fechaCuf(p.fecha) + pad(p.sucursal, 4) + pad(p.modalidad, 1) +
    pad(p.tipoEmision, 1) + pad(p.tipoFactura, 1) + pad(p.tipoDocumentoSector, 2) +
    pad(Math.abs(p.numeroFactura) % 10_000_000_000, 10) + pad(p.puntoVenta, 4);
  const cadena54 = cadena53 + base11(cadena53);
  const hex = BigInt(cadena54).toString(16).toUpperCase();
  return (hex + control).toUpperCase();
}

export const cufFormatoValido = (cuf: string) => /^[0-9A-F]{40,120}$/.test(cuf.trim().toUpperCase());
