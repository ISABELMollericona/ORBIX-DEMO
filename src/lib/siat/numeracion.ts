/** Contador propio de facturas por ambiente, el mismo de la pantalla «Numeración de Facturas». */
import { prisma } from "@/lib/prisma";

export const formatear = (n: number) => "F-" + String(n).padStart(6, "0");

/** Reserva el siguiente número de forma atómica. */
export async function siguiente(ambiente: number): Promise<number> {
  const clave = `siat_ultimo_numero_factura_${ambiente}`;
  const usado = await prisma.siatFactura.aggregate({ where: { ambiente }, _max: { numeroSiat: true } });
  const inicial = String((usado._max.numeroSiat ?? 0) + 1);
  const [fila] = await prisma.$queryRaw<{ valor: string }[]>`
    INSERT INTO configuraciones (clave, valor, tipo, grupo) VALUES (${clave}, ${inicial}, 'numero', 'facturacion')
    ON CONFLICT (clave) DO UPDATE SET valor = CASE WHEN configuraciones.valor ~ '^[0-9]+$' THEN (configuraciones.valor::bigint + 1)::text ELSE EXCLUDED.valor END
    RETURNING valor`;
  return Number(fila.valor);
}
