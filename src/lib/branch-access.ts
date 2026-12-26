import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

export const branchAccessModeKey = "multisucursal_modo_acceso";
export const branchSelectionCookieName = "orbix-sucursal-id";
export type BranchAccessMode = "asignacion" | "libre";

/** Valor de la cookie para «Todas (consolidado)»: vista de solo lectura, como en CHAVIX. */
export const consolidatedSelection = 0;

export type AccessibleBranch = {
  id: number;
  nombre: string;
  tipo: "SUCURSAL" | "ALMACEN";
  codigoSin: number | null;
};

export async function getBranchAccess(userId: number) {
  const [role, activeBranches, memberships, modeSetting] = await Promise.all([
    // Desde el rol, para que sea una sola consulta.
    prisma.rol.findFirst({
      where: { estado: 1, usuarios: { some: { id: userId, estado: "ACTIVO" } } },
      select: { esAdmin: true },
    }),
    prisma.sucursal.findMany({
      where: { estado: 1 },
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, tipo: true, codigoSin: true },
    }),
    prisma.sucursalUsuario.findMany({
      where: { activo: true, usuarioId: userId, sucursal: { estado: 1 } },
      select: { sucursalId: true },
    }),
    prisma.configuracion.findUnique({
      where: { clave: branchAccessModeKey },
      select: { valor: true },
    }),
  ]);
  if (!role) return null;

  const mode: BranchAccessMode = modeSetting?.valor === "libre" ? "libre" : "asignacion";
  const isAdmin = role.esAdmin;
  const assignedIds = new Set(memberships.map(({ sucursalId }) => sucursalId));
  let branches = mode === "libre" || isAdmin
    ? activeBranches
    : activeBranches.filter(({ id }) => assignedIds.has(id));

  if (branches.length === 0) {
    const principal = activeBranches.find(({ id }) => id === 1) ?? activeBranches[0];
    branches = principal ? [principal] : [];
  }

  const cookieStore = await cookies();
  const rawSelection = cookieStore.get(branchSelectionCookieName)?.value;
  const requestedSelection = Number(rawSelection);
  // En la vista consolidada las lecturas suman todas las sucursales; selectedBranchId queda en la principal.
  const consolidated = isAdmin && rawSelection === String(consolidatedSelection);
  const selectedBranchId = branches.some(({ id }) => id === requestedSelection)
    ? requestedSelection
    : branches.find(({ id }) => id === 1)?.id ?? branches[0]?.id ?? null;
  const orderedBranches = selectedBranchId === null
    ? branches
    : [
        ...branches.filter(({ id }) => id === selectedBranchId),
        ...branches.filter(({ id }) => id !== selectedBranchId),
      ];

  return {
    mode,
    isAdmin,
    branches: orderedBranches as AccessibleBranch[],
    branchIds: orderedBranches.map(({ id }) => id),
    selectedBranchId,
    consolidated,
  };
}
