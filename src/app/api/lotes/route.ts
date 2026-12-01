import { NextResponse } from "next/server";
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
  const access = await requirePermission("inventario", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const { userId } = access;
  const [user, memberships] = await Promise.all([
    prisma.usuario.findFirst({
      where: { id: userId, estado: "ACTIVO" },
      select: { id: true },
    }),
    prisma.sucursalUsuario.findMany({
      where: { usuarioId: userId, sucursal: { estado: 1 } },
      orderBy: { sucursal: { nombre: "asc" } },
      select: { sucursal: { select: { id: true, nombre: true } } },
    }),
  ]);
  if (!user) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const branches = memberships.map(({ sucursal }) => sucursal);
  const params = new URL(request.url).searchParams;
  const rawBranchId = params.get("branchId");
  let selectedBranchId = branches[0]?.id ?? null;
  if (rawBranchId !== null) {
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
          sucursalId: selectedBranchId,
          ...(alertMode
            ? {
                estado: "ACTIVO",
                fechaVencimiento: { lte: expiryLimit },
                stockLotes: { some: { cantidad: { gt: 0 } } },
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
            where: { compra: { sucursalId: selectedBranchId } },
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
    selectedBranchId,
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
