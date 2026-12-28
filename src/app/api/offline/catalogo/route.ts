import { NextResponse } from "next/server";
import { leerConfiguracionVenta, leerProductosVenta } from "@/app/api/ventas/productos/consulta";
import { databaseUnavailableMessage, isDatabaseUnavailableError } from "@/lib/database-errors";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export const dynamic = "force-dynamic";

/** Todo lo que el punto de venta necesita guardar en el equipo para vender sin internet. */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  const access = await requirePermission("ventas", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;

  try {
    const cashier = await prisma.cajaSesion.findFirst({
      where: { idUsuario: userId, estado: "ABIERTA" },
      orderBy: { fechaApertura: "desc" },
      select: { sucursalId: true },
    });
    if (!cashier) {
      return NextResponse.json({ error: "Abre una caja antes de iniciar una venta.", userId }, { status: 409, headers });
    }

    const canSeeCustomers = !("error" in (await requirePermission("clientes", "VER")));
    const [salesConfig, products, customers] = await Promise.all([
      leerConfiguracionVenta(),
      leerProductosVenta(cashier.sucursalId, {}),
      canSeeCustomers
        ? prisma.cliente.findMany({
            where: { estado: "ACTIVO" },
            orderBy: { id: "desc" },
            select: { id: true, nombre: true, tipoDocumento: true, nitCi: true, complemento: true, correo: true },
          })
        : [],
    ]);
    return NextResponse.json({ userId, salesConfig, products, customers }, { headers });
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.error("No se pudo preparar la copia para vender sin internet.", error);
    return NextResponse.json({ error: databaseUnavailableMessage }, { status: 503, headers });
  }
}
