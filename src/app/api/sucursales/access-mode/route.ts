import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { branchAccessModeKey, type BranchAccessMode } from "@/lib/branch-access";
import { cashierNames, openCashRegisters } from "@/lib/open-cash";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const access = await requireAdmin();
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const setting = await prisma.configuracion.findUnique({
    where: { clave: branchAccessModeKey },
    select: { valor: true },
  });
  return NextResponse.json({ mode: setting?.valor === "libre" ? "libre" : "asignacion" });
}

export async function POST(request: Request) {
  const access = await requireAdmin();
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud JSON inválida." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("mode" in body) ||
      (body.mode !== "asignacion" && body.mode !== "libre")) {
    return NextResponse.json({ error: "Selecciona un modo de acceso válido." }, { status: 400 });
  }

  const mode: BranchAccessMode = body.mode;
  if (mode === "asignacion") {
    const [registers, memberships] = await Promise.all([
      openCashRegisters(prisma, { usuario: { rol: { esAdmin: false } } }),
      prisma.sucursalUsuario.findMany({ where: { activo: true, sucursal: { estado: 1 } }, select: { usuarioId: true, sucursalId: true } }),
    ]);
    const outside = registers.filter(({ idUsuario, sucursalId }) => {
      const own = memberships.filter(({ usuarioId }) => usuarioId === idUsuario);
      // Quien no tiene ninguna sucursal asignada trabaja en la principal (lib/branch-access).
      return own.length ? !own.some((membership) => membership.sucursalId === sucursalId) : sucursalId !== 1;
    });
    if (outside.length) {
      return NextResponse.json(
        { error: `No se guardó: ${cashierNames(outside)} tiene la caja abierta en una sucursal que no tiene asignada. Debe cerrarla primero.` },
        { status: 409 },
      );
    }
  }

  await prisma.configuracion.upsert({
    where: { clave: branchAccessModeKey },
    update: { valor: mode, tipo: "text", grupo: "multisucursal" },
    create: {
      clave: branchAccessModeKey,
      valor: mode,
      tipo: "text",
      grupo: "multisucursal",
    },
  });
  return NextResponse.json({ ok: true, mode });
}
