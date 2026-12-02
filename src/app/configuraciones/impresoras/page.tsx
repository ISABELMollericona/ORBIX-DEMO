import { redirect } from "next/navigation";

export default function PrinterSettingsRedirect() {
  redirect("/configuraciones#impresoras");
}
