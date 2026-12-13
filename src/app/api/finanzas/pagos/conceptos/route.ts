import { NextResponse } from "next/server";
import { fail, financeContext, readBody, text } from "@/lib/finance";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const context = await financeContext("VER");
  if ("response" in context) return context.response;
  const conceptos = await prisma.conceptoPago.findMany({
    where: { activo: true },
    orderBy: { nombre: "asc" },
    select: { id: true, nombre: true },
  });
  return NextResponse.json(conceptos);
}

export async function POST(request: Request) {
  const context = await financeContext("CREAR");
  if ("response" in context) return context.response;
  const nombre = text((await readBody(request)).nombre);
  if (!nombre) return fail("Ingrese el nombre del concepto");
  const concepto = await prisma.conceptoPago.create({
    data: { nombre, idUsuario: context.userId },
    select: { id: true, nombre: true },
  });
  return NextResponse.json(concepto, { status: 201 });
}
