import { ipDePeticion } from "@/lib/auditoria-utils";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export async function GET() {
  const access = await requirePermission("siat", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const [products, catalog] = await Promise.all([
    prisma.producto.findMany({
      where: { estado: "ACTIVO" },
      orderBy: [{ nombreGenerico: "asc" }, { nombre: "asc" }],
      select: {
        id: true,
        codigo: true,
        nombre: true,
        nombreGenerico: true,
        codigoProductoSin: true,
      },
    }),
    prisma.siatProductoServicio.findMany({
      orderBy: { descripcion: "asc" },
      select: { codigoProducto: true, descripcion: true },
    }),
  ]);

  const mapped = products.map((product) => ({
    id: product.id,
    codigo: product.codigo,
    nombre: product.nombre,
    nombreGenerico: product.nombreGenerico,
    // El código vigente es el del producto: Productos también lo cambia y no toca la tabla de homologación.
    effectiveCode: product.codigoProductoSin,
  }));
  const homologated = mapped.filter((product) => product.effectiveCode !== null).length;
  return NextResponse.json({
    products: mapped,
    catalog,
    summary: { total: mapped.length, homologated, pending: mapped.length - homologated },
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
    body.codigoProductoSin < 1
  )) {
    return NextResponse.json({ error: "Selecciona un código SIAT antes de guardar" }, { status: 400 });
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
          transaction.homologacionProducto.updateMany({
            where: { productoId: { in: productIds }, activo: true },
            data: { activo: false },
          }),
        ]);
        await transaction.auditoriaSystem.create({
          data: {
            tabla: "homologacion_productos",
            accion: "QUITAR_HOMOLOGACION",
            ip: ipDePeticion(request),
            idUsuario: access.userId,
            datosAntes: { productIds },
            datosDespues: { productIds, productosActualizados: productUpdate.count, homologacionesEliminadas: homologationDelete.count },
          },
        });
        return { action: body.action, updated: productUpdate.count };
      }

      const codigoProductoSin = body.codigoProductoSin as number;
      const entry = await transaction.siatProductoServicio.findFirst({ where: { codigoProducto: codigoProductoSin } });
      if (!entry) {
        throw new HomologationError(`El código ${codigoProductoSin} no existe en el catálogo SIN.`, 422);
      }
      const codigoActividad = entry.codigoActividad;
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
        data: { codigoProductoSin, codigoActividad, activo: true },
      });
      await transaction.auditoriaSystem.create({
        data: {
          tabla: "homologacion_productos",
          accion: "ASIGNAR_HOMOLOGACION",
            ip: ipDePeticion(request),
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
