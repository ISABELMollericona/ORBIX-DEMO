import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export const paymentMethods = ["EFECTIVO", "TRANSFERENCIA", "QR", "TARJETA", "CHEQUE"];

export const fail = (error: string, status = 422) => NextResponse.json({ error }, { status });

// Permiso de Finanzas y sucursal seleccionada.
export async function financeContext(action: "VER" | "CREAR" | "EDITAR") {
  const access = await requirePermission("finanzas", action);
  if ("error" in access) return { response: fail(access.error ?? "No autorizado.", access.status) };
  const branches = await getBranchAccess(access.userId);
  const branchId = branches?.selectedBranchId;
  if (!branchId) return { response: fail("No tienes una sucursal asignada.", 403) };
  // scope es solo para consultar: en «Todas (consolidado)» abarca todas las sucursales.
  const scope = branches.consolidated ? { in: branches.branchIds } : branchId;
  return { userId: access.userId, branchId, scope };
}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

export const text = (value: unknown, max = 200) => (typeof value === "string" ? value.trim().slice(0, max) : "");

// Importe en Bs o $us: número no negativo con dos decimales; null si no es válido.
export function money(value: unknown) {
  const amount = Number(value || 0);
  return Number.isFinite(amount) && amount >= 0 && amount < 1e9 ? Math.round(amount * 100) / 100 : null;
}

export const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" });
export const boliviaDay = (date: Date) => dayFormat.format(date);

export async function userNames() {
  const users = await prisma.usuario.findMany({
    where: { estado: "ACTIVO" },
    orderBy: { nombre: "asc" },
    select: { nombre: true },
  });
  return [...new Set(users.map((user) => user.nombre))];
}

export async function companyName() {
  const settings = await prisma.configuracion.findMany({
    where: { clave: { in: ["nombre_comercial", "empresa_nombre_negocio", "razon_social", "empresa_nombre"] } },
    select: { clave: true, valor: true },
  });
  const value = (key: string) => settings.find((item) => item.clave === key)?.valor?.trim();
  return (value("nombre_comercial") ?? value("empresa_nombre_negocio")) || (value("razon_social") ?? value("empresa_nombre")) || "ORBIX";
}
