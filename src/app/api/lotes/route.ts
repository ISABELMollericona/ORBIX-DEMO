import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const expiryPeriods = [7, 30, 60, 90, 150] as const;

function getBoliviaDateValue(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/La_Paz",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((value) => value.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export async function GET(request: Request) {
  const access = await requirePermission("inventario_lotes", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  const params = new URL(request.url).searchParams;
  const rawBranchId = params.get("branchId");
  let selectedBranchId = branches[0]?.id ?? null;
  const all = rawBranchId === "todas" || (rawBranchId === null && branchAccess.consolidated);
  if (rawBranchId !== null && !all) {
    const requestedBranchId = Number(rawBranchId);
    if (!Number.isSafeInteger(requestedBranchId) || requestedBranchId <= 0) {
      return NextResponse.json({ error: "Sucursal inválida." }, { status: 400 });
    }
    if (!branches.some((branch) => branch.id === requestedBranchId)) {
      return NextResponse.json({ error: "No tienes acceso a esta sucursal." }, { status: 403 });
    }
    selectedBranchId = requestedBranchId;
  }

  const rawPeriod = params.get("periodo");
  const parsedPeriod = rawPeriod === null ? 30 : Number(rawPeriod);
  const period = expiryPeriods.includes(parsedPeriod as (typeof expiryPeriods)[number])
    ? parsedPeriod
    : 30;
  const alertMode = params.has("periodo");
  const expiryLimit = new Date(
    Date.parse(`${getBoliviaDateValue()}T00:00:00.000Z`) + period * 86_400_000,
  );

  const lotes = selectedBranchId
    ? await prisma.lote.findMany({
        where: {
          sucursalId: all ? { in: branchAccess.branchIds } : selectedBranchId,
          ...(alertMode
            ? {
                estado: "ACTIVO",
                fechaVencimiento: { lte: expiryLimit },
                stockLotes: { some: { cantidad: { gt: 0 } } },
                // Los productos inactivos no generan alertas.
                producto: { estado: "ACTIVO" },
              }
            : {}),
        },
        orderBy: [{ fechaVencimiento: "asc" }, { id: "desc" }],
        include: {
          producto: {
            select: { id: true, nombre: true, codigo: true, ubicacion: true },
          },
          proveedor: { select: { nombreFiscal: true } },
          stockLotes: { select: { cantidad: true } },
          detallesCompra: {
            where: all ? { activo: true } : { activo: true, compra: { sucursalId: selectedBranchId } },
            take: 1,
            select: {
              compra: {
                select: {
                  razonSocial: true,
                  proveedor: { select: { nombreFiscal: true } },
                },
              },
            },
          },
        },
      })
    : [];

  return NextResponse.json({
    branches,
    selectedBranchId: all && branchAccess.consolidated ? "todas" : selectedBranchId,
    period,
    lotes: lotes.map((lote) => ({
      id: lote.id,
      numeroLote: lote.numeroLote,
      fechaVencimiento: lote.fechaVencimiento,
      cantidadInicial: Number(lote.cantidadInicial),
      estado: lote.estado,
      producto: lote.producto,
      proveedor:
        lote.proveedor?.nombreFiscal ??
        lote.detallesCompra[0]?.compra.proveedor?.nombreFiscal ??
        lote.detallesCompra[0]?.compra.razonSocial ??
        null,
      cantidadDisponible: lote.stockLotes.reduce(
        (sum, stock) => sum + Number(stock.cantidad),
        0,
      ),
    })),
  });
}
