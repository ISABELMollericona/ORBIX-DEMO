import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export async function GET(request: Request) {
  const access = await requirePermission("usuarios", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const url = new URL(request.url);
  const table = url.searchParams.get("table")?.trim();
  const records = await prisma.auditoriaSystem.findMany({
    where: table ? { tabla: { contains: table, mode: "insensitive" } } : undefined,
    orderBy: { createdAt: "desc" },
    take: 250,
  });
  return NextResponse.json({ records });
}
