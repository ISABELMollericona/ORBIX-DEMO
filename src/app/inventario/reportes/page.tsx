import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/require-permission";
import { InventoryInsights } from "../inventory-insights";

export const dynamic = "force-dynamic";

export default async function InventoryReportsPage() {
  const access = await requirePermission("inventario", "VER");
  if ("error" in access) {
    if (access.status === 401) redirect("/login");
    return <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">{access.error}</div>;
  }
  return <InventoryInsights view="reports" />;
}
