import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { buildAuditoriaWhere, mapAuditoria } from "@/lib/auditoria-utils";

const PER_PAGE = 100;

export async function GET(request: Request) {
  const access = await requirePermission("usuariosyroles", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const params = new URL(request.url).searchParams;
  const where = buildAuditoriaWhere(params);
  const total = await prisma.auditoriaSystem.count({ where });
  // Al exportar se piden tandas grandes para no hacer cientos de consultas.
  const porPagina = params.get("exportar") === "1" ? 5000 : PER_PAGE;
  const lastPage = Math.max(1, Math.ceil(total / porPagina));
  const page = Math.min(Math.max(1, Number(params.get("page")) || 1), lastPage);
  const rows = await prisma.auditoriaSystem.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * porPagina, take: porPagina });
  const ids = [...new Set(rows.map((r) => r.idUsuario).filter((v): v is number => v !== null))];
  const users = ids.length ? await prisma.usuario.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true, apellidos: true } }) : [];
  const nombres = new Map(users.map((u) => [u.id, [u.nombre, u.apellidos].filter(Boolean).join(" ")]));
  return NextResponse.json({ data: rows.map((r) => mapAuditoria(r, nombres)), current_page: page, last_page: lastPage, per_page: porPagina, total });
}
