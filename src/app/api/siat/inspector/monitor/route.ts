import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { errorMessage, estadoGeneral, formatTime } from "@/lib/siat-inspector";

// GET /api/siat/inspector/monitor — últimos 12 envíos (auto-refresco)
export async function GET() {
  const access = await requirePermission("siat", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branchIds = branchAccess.branches.map((branch) => branch.id);

  const rows = branchIds.length
    ? await prisma.siatFactura.findMany({
        where: { factura: { is: { sucursalId: { in: branchIds } } } },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: 12,
        select: {
          id: true, idFactura: true, cuf: true, estado: true, respuestaSiat: true, updatedAt: true,
          factura: { select: { numeroFactura: true, montoTotal: true } },
        },
      })
    : [];
  const now = Date.now();
  return NextResponse.json({
    success: true,
    servidor: formatTime(new Date()),
    facturas: rows.map((row) => ({
      id: row.id,
      id_factura: row.idFactura,
      numero_factura: row.factura.numeroFactura,
      total: Number(row.factura.montoTotal),
      cuf_corto: row.cuf ? `${row.cuf.slice(0, 28)}…` : null,
      estado_siat: row.estado,
      estado_general: estadoGeneral(row.estado),
      mensaje_error: errorMessage(row.estado, row.respuestaSiat)?.slice(0, 70) ?? null,
      pv: null,
      fecha_envio: row.estado === "PENDIENTE" ? null : formatTime(row.updatedAt),
      updated_ago: Math.max(0, Math.floor((now - row.updatedAt.getTime()) / 1000)),
    })),
  });
}
