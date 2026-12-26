import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Detalle de lote como CHAVIX (GET /api/siat/masiva/detalle/{id}).
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const access = await requirePermission("siat", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Lote no encontrado" }, { status: 404 });
  const lote = await prisma.siatPaquete.findFirst({
    where: { id, idEvento: null, estadoPaquete: { not: "anulado" } },
    select: { id: true, estadoPaquete: true, cantidadFacturas: true, codigoRecepcion: true, respuestaSiat: true },
  });
  if (!lote) return NextResponse.json({ error: "Lote no encontrado" }, { status: 404 });
  const detail = isRecord(lote.respuestaSiat) ? lote.respuestaSiat : {};
  return NextResponse.json({
    id: lote.id,
    estado: lote.estadoPaquete,
    cantidad: lote.cantidadFacturas,
    codigoRecepcion: lote.codigoRecepcion,
    params: detail.params_enviados ?? null,
    soapRequest: detail.soap_request ?? null,
    soapResponse: detail.soap_response ?? null,
    respuesta: detail.respuesta_siat ?? null,
  });
}
