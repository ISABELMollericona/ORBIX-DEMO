import { getBranchAccess } from "@/lib/branch-access";

// Alcance de «Ver datos de:» en las pantallas de Análisis: una sucursal o "todas" (sumadas).
export async function getAnalysisScope(userId: number, view: string | null) {
  const access = await getBranchAccess(userId);
  if (!access) return null;
  const selected = access.selectedBranchId ?? access.branchIds[0] ?? 0;
  const requested = Number(view);
  const value = view === "todas" || (!view && access.consolidated) ? "todas" : access.branchIds.includes(requested) ? requested : selected;
  return {
    branches: access.branches.map(({ id, nombre }) => ({ id, nombre })),
    view: String(value),
    branchIds: value === "todas" ? access.branchIds : [value],
  };
}

const isDay = (value: string | null): value is string =>
  !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

// Los días se cuentan en hora de Bolivia.
export const dayStart = (value: string | null) => (isDay(value) ? new Date(`${value}T00:00:00.000-04:00`) : undefined);
export const dayEnd = (value: string | null) => (isDay(value) ? new Date(`${value}T23:59:59.999-04:00`) : undefined);
