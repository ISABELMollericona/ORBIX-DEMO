import { requirePermission } from "@/lib/require-permission";
import { ChartOfAccounts } from "./chart-of-accounts";

export const dynamic = "force-dynamic";

export default async function ChartOfAccountsPage() {
  const edit = await requirePermission("contabilidad_plancuentas", "EDITAR");
  return <ChartOfAccounts canMap={!("error" in edit)} />;
}
