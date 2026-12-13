import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { decryptSiatCredential, isSiatCredentialEncrypted } from "@/lib/siat-credentials";

// Panel lateral «Estado SIAT» (como /api/siat/panel de CHAVIX): el código completo no viaja al navegador.
function plain(value: string | null | undefined) {
  if (!value) return "";
  try { return isSiatCredentialEncrypted(value) ? decryptSiatCredential(value) : value; } catch { return ""; }
}
const pad = (n: number) => String(n).padStart(2, "0");
const day = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;

export async function GET() {
  const access = await requirePermission("siat", "VER");
  if ("error" in access) return NextResponse.json({ success: false, error: access.error }, { status: access.status });
  const config = await prisma.siatConfig.findFirst({ where: { activo: true }, orderBy: { id: "desc" } });
  const now = new Date();
  let cuis = null;
  const cuisCode = plain(config?.cuis);
  if (cuisCode) {
    const until = config?.fechaVigenciaCuis ?? null;
    const days = until ? Math.floor((until.getTime() - now.getTime()) / 86_400_000) : null;
    cuis = {
      codigo: `${cuisCode.slice(0, 4)}••••`,
      fecha_vigencia: until ? day(until) : "Sin fecha",
      dias_restantes: days,
      vigente: days === null || days >= 0,
      alerta: days !== null && days >= 0 && days <= 30,
    };
  }
  let cufd = null;
  const cufdCode = plain(config?.cufd);
  if (cufdCode) {
    const until = config?.fechaVigenciaCufd ?? null;
    const minutes = until ? Math.floor((until.getTime() - now.getTime()) / 60_000) : null;
    const hours = minutes !== null ? Math.floor(minutes / 60) : null;
    cufd = {
      codigo: `${cufdCode.slice(0, 4)}…[${cufdCode.length}]`,
      fecha_vigencia: until ? `${day(until)} ${pad(until.getHours())}:${pad(until.getMinutes())}` : "Sin fecha",
      horas_restantes: hours,
      minutos_restantes: minutes,
      vigente: minutes === null || minutes >= 0,
      alerta: (minutes === null || minutes >= 0) && hours !== null && hours <= 2,
    };
  }
  return NextResponse.json({ success: true, cuis, cufd, timestamp: `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}` });
}
