import { redirect } from "next/navigation";
import { AccountingWorkspace } from "./accounting-workspace";
import { requirePermission } from "@/lib/require-permission";

export const dynamic = "force-dynamic";

export default async function AccountingPage() {
  const access = await requirePermission("finanzas", "VER");
  if ("error" in access) {
    if (access.status === 401) redirect("/login");
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
        {access.error}
      </div>
    );
  }
  const [createAccess, editAccess, deleteAccess] = await Promise.all([
    requirePermission("finanzas", "CREAR"),
    requirePermission("finanzas", "EDITAR"),
    requirePermission("finanzas", "ELIMINAR"),
  ]);
  return (
    <AccountingWorkspace
      canCreate={!("error" in createAccess)}
      canEdit={!("error" in editAccess)}
      canDeactivate={!("error" in deleteAccess)}
      canMap={!("error" in editAccess)}
    />
  );
}
