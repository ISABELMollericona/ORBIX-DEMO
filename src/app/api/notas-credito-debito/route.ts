import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export async function GET() {
  const access = await requirePermission("ventas", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const records = await prisma.notaCreditoDebito.findMany({
    orderBy: { createdAt: "desc" },
    take: 250,
  });
  return NextResponse.json({ records: records.map((record) => ({ ...record, importeFactura: record.importeFactura ? Number(record.importeFactura) : null, totalFactura: record.totalFactura ? Number(record.totalFactura) : null, importeDevolucion: record.importeDevolucion ? Number(record.importeDevolucion) : null, totalDevolucion: record.totalDevolucion ? Number(record.totalDevolucion) : null })) });
}

export async function POST(request: Request) {
  const access = await requirePermission("ventas", "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  const data = body as Record<string, unknown>;
  if ((data.tipo !== "CREDITO" && data.tipo !== "DEBITO") || typeof data.glosaObservacion !== "string" || data.glosaObservacion.trim().length < 3) {
    return NextResponse.json({ error: "Tipo y glosa son obligatorios." }, { status: 400 });
  }
  const record = await prisma.notaCreditoDebito.create({
    data: {
      tipo: data.tipo,
      nroNota: typeof data.nroNota === "string" ? data.nroNota.trim() || null : null,
      nitCiCex: typeof data.nitCiCex === "string" ? data.nitCiCex.trim() || null : null,
      nombreRazonSocial: typeof data.nombreRazonSocial === "string" ? data.nombreRazonSocial.trim() || null : null,
      glosaObservacion: data.glosaObservacion.trim(),
      estado: "ACTIVA",
      idUsuario: access.userId,
      fechaNota: new Date(),
    },
  });
  return NextResponse.json({ record }, { status: 201 });
}
