import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const access = await requirePermission("facturas", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;

  const [user, memberships] = await Promise.all([
    prisma.usuario.findFirst({
      where: { id: userId, estado: "ACTIVO" },
      select: { id: true },
    }),
    prisma.sucursalUsuario.findMany({
      where: { usuarioId: userId, sucursal: { estado: 1 } },
      select: { sucursalId: true },
    }),
  ]);
  if (!user) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const branchIds = memberships.map(({ sucursalId }) => sucursalId);
  if (branchIds.length === 0) return NextResponse.json({ invoices: [] });

  const invoices = await prisma.factura.findMany({
    where: { sucursalId: { in: branchIds } },
    orderBy: { fecha: "desc" },
    take: 100,
    select: {
      id: true,
      numeroFactura: true,
      nombreCliente: true,
      metodoPago: true,
      tipoVenta: true,
      estado: true,
      fecha: true,
      montoTotal: true,
      sucursal: { select: { nombre: true } },
    },
  });
  return NextResponse.json({
    invoices: invoices.map((invoice) => ({
      ...invoice,
      montoTotal: Number(invoice.montoTotal),
    })),
  });
}
