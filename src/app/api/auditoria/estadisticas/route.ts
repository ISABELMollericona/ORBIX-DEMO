import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export async function GET() {
  const access = await requirePermission("usuariosyroles", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const ahora = new Date();
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora).split("-");
  const hoy = new Date(`${y}-${m}-${d}T00:00:00-04:00`);
  const mes = new Date(`${y}-${m}-01T00:00:00-04:00`);
  const [total, registrosHoy, registrosMes, usuarios] = await Promise.all([
    prisma.auditoriaSystem.count(),
    prisma.auditoriaSystem.count({ where: { createdAt: { gte: hoy } } }),
    prisma.auditoriaSystem.count({ where: { createdAt: { gte: mes } } }),
    // Se cuenta en la base: `distinct` de Prisma traería todas las filas al servidor.
    prisma.$queryRaw<{ total: number }[]>`SELECT COUNT(DISTINCT id_usuario)::int AS total FROM auditoria_system`,
  ]);
  return NextResponse.json({ total_registros: total, registros_hoy: registrosHoy, registros_mes: registrosMes, usuarios_activos: usuarios[0]?.total ?? 0 });
}
