import { redirect } from "next/navigation";

// Contabilidad quedó en tres pantallas, como en CHAVIX (src/app/contabilidad).
export default function AccountingPage() {
  redirect("/contabilidad/plan-cuentas");
}
