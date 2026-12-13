import { NextResponse } from "next/server";
import { getBranchAccess, branchSelectionCookieName, consolidatedSelection } from "@/lib/branch-access";
import { getCurrentUserId } from "@/lib/current-user";

export async function GET() {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "No autorizado." }, { status: 401 });

  const access = await getBranchAccess(userId);
  if (!access) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  return NextResponse.json({
    branches: access.branches,
    selectedBranchId: access.selectedBranchId,
    mode: access.mode,
    consolidated: access.consolidated,
    canViewAll: access.isAdmin,
  });
}

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "No autorizado." }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud JSON inválida." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("branchId" in body) ||
      typeof body.branchId !== "number" || !Number.isSafeInteger(body.branchId) || body.branchId < consolidatedSelection) {
    return NextResponse.json({ error: "Selecciona una sucursal válida." }, { status: 400 });
  }

  const access = await getBranchAccess(userId);
  if (!access) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  if (body.branchId === consolidatedSelection ? !access.isAdmin : !access.branchIds.includes(body.branchId)) {
    return NextResponse.json({ error: "No tienes acceso a esta sucursal." }, { status: 403 });
  }

  const response = NextResponse.json({ ok: true, selectedBranchId: body.branchId });
  response.cookies.set(branchSelectionCookieName, String(body.branchId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
  return response;
}
