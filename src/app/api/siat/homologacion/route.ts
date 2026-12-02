import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export async function GET(request: Request) {
  const access = await requirePermission("siat", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const params = new URL(request.url).searchParams;
  const search = params.get("buscar")?.trim() ?? "";
  if (search.length > 100) return NextResponse.json({ error: "La búsqueda no puede superar 100 caracteres." }, { status: 400 });
  const filter = params.get("estado");
  if (filter && filter !== "TODOS" && filter !== "HOMOLOGADOS" && filter !== "SIN_HOMOLOGAR") {
    return NextResponse.json({ error: "El filtro de homologación no es válido." }, { status: 400 });
  }

  const products = await prisma.producto.findMany({
    where: {
      estado: "ACTIVO",
      ...(search
        ? {
            OR: [
              { nombre: { contains: search, mode: "insensitive" } },
              { nombreGenerico: { contains: search, mode: "insensitive" } },
              { codigo: { contains: search, mode: "insensitive" } },
              { codigoBarras: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
      ...(filter === "HOMOLOGADOS"
        ? { codigoProductoSin: { not: null } }
        : filter === "SIN_HOMOLOGAR"
          ? { codigoProductoSin: null }
          : {}),
    },
    orderBy: [{ nombreGenerico: "asc" }, { nombre: "asc" }],
    take: 500,
    select: {
      id: true,
      codigo: true,
      codigoBarras: true,
      nombre: true,
      nombreGenerico: true,
      presentacion: true,
      codigoProductoSin: true,
      codigoActividadSin: true,
      homologacion: {
        select: { id: true, codigoProductoSin: true, codigoActividad: true, updatedAt: true },
      },
    },
  });

  const homologated = products.filter((product) => product.codigoProductoSin !== null || product.homologacion !== null).length;
  return NextResponse.json({
    products: products.map((product) => ({
      ...product,
      effectiveCode: product.homologacion?.codigoProductoSin ?? product.codigoProductoSin,
      effectiveActivity: product.homologacion?.codigoActividad ?? product.codigoActividadSin,
    })),
    summary: {
      total: products.length,
      homologated,
      pending: products.length - homologated,
    },
  });
}

export async function POST(request: Request) {
  const access = await requirePermission("siat", "EDITAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud JSON inválida." }, { status: 400 });
  }
  if (!isRecord(body) || typeof body.action !== "string") {
    return NextResponse.json({ error: "Completa la operación solicitada." }, { status: 400 });
  }
  if (!["ASIGNAR", "QUITAR"].includes(body.action)) {
    return NextResponse.json({ error: "La operación no es válida." }, { status: 400 });
  }
  if (
    !Array.isArray(body.productIds) ||
    body.productIds.length < 1 ||
    body.productIds.length > 500 ||
    body.productIds.some((id) => typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) ||
    new Set(body.productIds).size !== body.productIds.length
  ) {
    return NextResponse.json({ error: "Selecciona entre 1 y 500 productos válidos." }, { status: 400 });
  }
  const productIds = body.productIds as number[];

  if (body.action === "ASIGNAR" && (
    typeof body.codigoProductoSin !== "number" ||
    !Number.isSafeInteger(body.codigoProductoSin) ||
    body.codigoProductoSin < 1 ||
    body.codigoProductoSin > 2_147_483_647 ||
    typeof body.codigoActividad !== "string" ||
    body.codigoActividad.trim().length < 1 ||
    body.codigoActividad.trim().length > 60
  )) {
    return NextResponse.json({ error: "El código de producto debe ser entero válido y el código de actividad no puede superar 60 caracteres." }, { status: 400 });
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const products = await transaction.producto.findMany({
        where: { id: { in: productIds }, estado: "ACTIVO" },
        select: { id: true },
      });
      if (products.length !== productIds.length) {
        throw new HomologationError("Uno o más productos no existen o están inactivos.", 404);
      }

      if (body.action === "QUITAR") {
        const [productUpdate, homologationDelete] = await Promise.all([
          transaction.producto.updateMany({
            where: { id: { in: productIds } },
            data: { codigoProductoSin: null, codigoActividadSin: null },
          }),
          transaction.homologacionProducto.deleteMany({
            where: { productoId: { in: productIds } },
          }),
        ]);
        await transaction.auditoriaSystem.create({
          data: {
            tabla: "homologacion_productos",
            accion: "QUITAR_HOMOLOGACION",
            idUsuario: access.userId,
            datosAntes: { productIds },
            datosDespues: { productIds, productosActualizados: productUpdate.count, homologacionesEliminadas: homologationDelete.count },
          },
        });
        return { action: body.action, updated: productUpdate.count };
      }

      const codigoProductoSin = body.codigoProductoSin as number;
      const codigoActividad = (body.codigoActividad as string).trim();
      await transaction.producto.updateMany({
        where: { id: { in: productIds } },
        data: { codigoProductoSin, codigoActividadSin: codigoActividad },
      });
      await transaction.homologacionProducto.createMany({
        data: productIds.map((productoId) => ({
          productoId,
          codigoProductoSin,
          codigoActividad,
        })),
        skipDuplicates: true,
      });
      await transaction.homologacionProducto.updateMany({
        where: { productoId: { in: productIds } },
        data: { codigoProductoSin, codigoActividad },
      });
      await transaction.auditoriaSystem.create({
        data: {
          tabla: "homologacion_productos",
          accion: "ASIGNAR_HOMOLOGACION",
          idUsuario: access.userId,
          datosAntes: { productIds },
          datosDespues: { productIds, codigoProductoSin, codigoActividad },
        },
      });
      return { action: body.action, updated: productIds.length };
    });
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    if (error instanceof HomologationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}

class HomologationError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
