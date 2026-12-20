import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { accionBase, moduloDeTabla } from "@/lib/auditoria-utils";

const esc = (v: unknown) => { const s = String(v ?? ""); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export async function GET(request: Request) {
  const access = await requirePermission("usuariosyroles", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const params = new URL(request.url).searchParams;
  // CHAVIX solo filtra el exporte por fecha_desde y fecha_hasta.
  const filtros = [Prisma.sql`TRUE`];
  const desde = params.get("fecha_desde");
  const hasta = params.get("fecha_hasta");
  if (desde && /^\d{4}-\d{2}-\d{2}$/.test(desde)) filtros.push(Prisma.sql`a.created_at >= ${new Date(`${desde}T00:00:00-04:00`)}`);
  if (hasta && /^\d{4}-\d{2}-\d{2}$/.test(hasta)) filtros.push(Prisma.sql`a.created_at <= ${new Date(`${hasta}T23:59:59.999-04:00`)}`);
  // Una sola consulta y solo las columnas del archivo: sin traer los datos de antes y después.
  const rows = await prisma.$queryRaw<{ id: number; tabla: string; accion: string; ip: string | null; fecha: Date; usuario: string | null }[]>`
    SELECT a.id, a.tabla, a.accion, COALESCE(a.ip, a.datos_despues->>'ip') AS ip, a.created_at AS fecha,
           concat_ws(' ', NULLIF(u.nombre, ''), NULLIF(u.apellidos, '')) AS usuario
    FROM auditoria_system a LEFT JOIN usuarios u ON u.id = a.id_usuario
    WHERE ${Prisma.join(filtros, " AND ")}
    ORDER BY a.created_at DESC, a.id DESC`;
  const fecha = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/La_Paz", dateStyle: "short", timeStyle: "medium" });
  const lines = [["ID", "Usuario", "Módulo", "Tabla", "Acción", "IP", "Fecha"].join(";")];
  for (const r of rows) {
    lines.push([r.id, r.usuario || "N/A", moduloDeTabla(r.tabla), r.tabla, accionBase(r.accion), r.ip ?? "", fecha.format(r.fecha)].map(esc).join(";"));
  }
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const filename = `auditoria_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.csv`;
  return new NextResponse(lines.join("\n") + "\n", { headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="${filename}"` } });
}
