import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { buildAuditoriaWhere, mapAuditoria } from "@/lib/auditoria-utils";

const esc = (v: unknown) => { const s = String(v ?? ""); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export async function GET(request: Request) {
  const access = await requirePermission("usuariosyroles", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const params = new URL(request.url).searchParams;
  // CHAVIX solo filtra el exporte por fecha_desde y fecha_hasta.
  const filtros = new URLSearchParams();
  for (const k of ["fecha_desde", "fecha_hasta"]) { const v = params.get(k); if (v) filtros.set(k, v); }
  const rows = await prisma.auditoriaSystem.findMany({ where: buildAuditoriaWhere(filtros), orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  const ids = [...new Set(rows.map((r) => r.idUsuario).filter((v): v is number => v !== null))];
  const users = ids.length ? await prisma.usuario.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true, apellidos: true } }) : [];
  const nombres = new Map(users.map((u) => [u.id, [u.nombre, u.apellidos].filter(Boolean).join(" ")]));
  const fmt = (iso: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/La_Paz", dateStyle: "short", timeStyle: "medium" }).format(new Date(iso));
  const lines = [["ID", "Usuario", "Módulo", "Tabla", "Acción", "IP", "Fecha"].join(";")];
  for (const r of rows) {
    const a = mapAuditoria(r, nombres);
    lines.push([a.id, a.usuario?.name || "N/A", a.modulo, a.tabla, a.accion, a.ip_address ?? "", fmt(a.fecha_accion)].map(esc).join(";"));
  }
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const filename = `auditoria_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.csv`;
  return new NextResponse(lines.join("\n") + "\n", { headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="${filename}"` } });
}
