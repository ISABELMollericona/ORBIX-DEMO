import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/require-admin";

// Sin latidos durante este tiempo se considera desconectado.
const onlineMilliseconds = 2 * 60 * 1000;

export async function GET() {
  const access = await requireAdmin();
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const now = new Date();
  const presences = await prisma.presenciaSesion.findMany({
    where: { vistoEn: { gt: new Date(now.getTime() - onlineMilliseconds) } },
    orderBy: { ultimaInteraccion: "desc" },
  });
  // Quien cerró sesión o fue revocado desaparece de inmediato.
  const [sessions, branches] = await Promise.all([
    prisma.sesionUsuario.findMany({
      where: { id: { in: presences.map((p) => p.sesionId) }, activa: true, revokedAt: null, expiresAt: { gt: now }, usuario: { estado: "ACTIVO" } },
      select: { id: true, agente: true, createdAt: true, usuario: { select: { nombre: true, username: true, rol: { select: { nombre: true } } } } },
    }),
    prisma.sucursal.findMany({ select: { id: true, nombre: true } }),
  ]);
  const sessionById = new Map(sessions.map((s) => [s.id, s]));
  const branchName = new Map(branches.map((b) => [b.id, b.nombre]));

  return NextResponse.json({
    serverTime: now.toISOString(),
    connections: presences.flatMap((presence, index) => {
      const session = sessionById.get(presence.sesionId);
      if (!session) return [];
      return [{
        key: index,
        userId: presence.usuarioId,
        nombre: session.usuario.nombre,
        username: session.usuario.username,
        rol: session.usuario.rol.nombre,
        sucursal: presence.sucursalId === 0 ? "Todas las sucursales" : branchName.get(presence.sucursalId ?? -1) ?? null,
        agente: session.agente,
        ingreso: session.createdAt,
        pantalla: presence.pantalla,
        detalle: presence.detalle,
        ultimaAccion: presence.ultimaAccion,
        ultimaAccionEn: presence.ultimaAccionEn,
        ultimaInteraccion: presence.ultimaInteraccion,
      }];
    }),
  });
}
