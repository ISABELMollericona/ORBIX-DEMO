import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { dayEnd, dayStart, getAnalysisScope } from "@/lib/analysis-scope";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const pageSize = 50;

// Algunas opciones del filtro se guardan con otro nombre (DEVOLUCION_VENTA, TRASPASO_SALIDA…).
function typeFilter(type: string): Prisma.MovimientoInventarioWhereInput[] {
  const prefix = type === "DEVOLUCION" ? "DEVOLUCION" : type === "TRANSFERENCIA" ? "TRASPASO" : "";
  return [{ tipo: type }, { subtipo: type }, ...(prefix ? [{ subtipo: { startsWith: prefix } }] : [])];
}

export async function GET(request: Request) {
  const access = await requirePermission(["inventario_movimientos", "inventario_ingresos", "inventario_salidas"], "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const params = new URL(request.url).searchParams;
  const scope = await getAnalysisScope(access.userId, params.get("ver"));
  if (!scope) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  // Como en CHAVIX, la exportación solo respeta el rango de fechas.
  const exporting = params.get("exportar") === "1";
  const type = exporting ? "" : params.get("tipo") ?? "";
  const search = exporting ? "" : (params.get("buscar") ?? "").trim().slice(0, 100);
  const where: Prisma.MovimientoInventarioWhereInput = {
    sucursalId: { in: scope.branchIds },
    createdAt: { gte: dayStart(params.get("desde")), lte: dayEnd(params.get("hasta")) },
    // La lista muestra el subtipo cuando lo hay (p. ej. VENTA es tipo SALIDA con subtipo VENTA):
    // el filtro debe aceptar ambos o «Venta (Salida)» siempre devolvía 0 filas.
    ...(type ? { OR: typeFilter(type) } : {}),
    ...(search
      ? {
          producto: {
            OR: [
              { nombre: { contains: search, mode: "insensitive" as const } },
              { codigo: { contains: search, mode: "insensitive" as const } },
              { codigoBarras: { contains: search, mode: "insensitive" as const } },
            ],
          },
        }
      : {}),
  };
  const page = Math.max(1, Math.trunc(Number(params.get("pagina"))) || 1);

  const [total, rows] = await Promise.all([
    prisma.movimientoInventario.count({ where }),
    prisma.movimientoInventario.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...(exporting ? {} : { skip: (page - 1) * pageSize, take: pageSize }),
      select: {
        id: true,
        tipo: true,
        subtipo: true,
        cantidad: true,
        stockAnterior: true,
        stockPosterior: true,
        createdAt: true,
        producto: { select: { nombre: true } },
        usuario: { select: { nombre: true, apellidos: true } },
      },
    }),
  ]);

  return NextResponse.json({
    branches: scope.branches,
    view: scope.view,
    total,
    pages: Math.max(1, Math.ceil(total / pageSize)),
    movements: rows.map((row) => ({
      id: row.id,
      tipo: row.subtipo || row.tipo,
      producto: row.producto.nombre,
      cantidad: Number(row.cantidad),
      stockAnterior: Number(row.stockAnterior ?? 0),
      stockNuevo: Number(row.stockPosterior ?? 0),
      usuario: `${row.usuario?.nombre ?? ""} ${row.usuario?.apellidos ?? ""}`.trim() || "N/A",
      createdAt: row.createdAt,
    })),
  });
}
