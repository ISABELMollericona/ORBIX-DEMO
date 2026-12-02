import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

const labels: Record<string, string> = {
  "pedidos": "Pedidos",
  "registro": "Registro de compra",
  "reportes": "Informes de compras",
  "sugerencias-reorden": "Sugerencias de reorden",
  "alertas": "Alertas de stock",
  "lotes": "Control de lotes",
  "ingresos": "Ingresos de inventario",
  "salidas": "Salidas de inventario",
  "movimientos": "Movimientos de inventario",
  "clasificacion-abc": "Clasificación ABC",
  "dashboard": "Reportes avanzados",
  "plan-cuentas": "Plan de cuentas",
  "libro-diario": "Libro diario",
  "libro-mayor": "Libro mayor",
  "cobros-ingresos": "Cobros e ingresos",
  "pagos-compras": "Pagos y compras",
  "flujo-caja": "Flujo de caja",
  "caja-chica": "Caja chica",
  "conciliacion-bancaria": "Conciliación bancaria",
  "historial": "Historial / Anulación",
  "notas-credito-debito": "Notas Crédito/Débito",
  "impresoras": "Impresoras térmicas",
  "masiva": "Emisión masiva SIAT",
  "numeracion": "Numeración de facturas",
  "inspector": "Monitor de envíos SIAT",
  "homologacion": "Homologación de productos",
  "auditoria": "Auditoría",
  "seguridad": "Seguridad",
};

export async function generateMetadata({
  params,
}: { params: Promise<{ section: string; subpage: string[] }> }): Promise<Metadata> {
  const { section, subpage } = await params;
  const title = labels[subpage[subpage.length - 1]] ?? section;
  return { title };
}

export default async function SubmodulePage({
  params,
}: { params: Promise<{ section: string; subpage: string[] }> }) {
  const { section, subpage } = await params;
  const leaf = subpage[subpage.length - 1];

  if (section === "productos1") redirect("/productos");
  if (section === "contabilidad") {
    if (leaf === "libro-mayor") redirect("/contabilidad/libro-mayor");
    redirect("/finanzas/contabilidad");
  }
  if (section === "finanzas") {
    if (leaf === "cobros-ingresos") redirect("/finanzas/cobros-ingresos");
    if (leaf === "pagos-compras") redirect("/finanzas/pagos-compras");
    if (leaf === "libro-mayor") redirect("/contabilidad/libro-mayor");
    if (leaf === "flujo-caja" || leaf === "caja-chica" || leaf === "conciliacion-bancaria") redirect("/caja");
  }
  if (section === "inventario" && leaf === "alertas") redirect("/inventario/alertas");
  if (section === "inventario" && leaf === "lotes") redirect("/inventario/lotes");
  if (section === "inventario" && leaf === "ingresos") redirect("/inventario/ingresos");
  if (section === "inventario" && leaf === "salidas") redirect("/inventario/salidas");
  if (section === "inventario" && leaf === "reportes") redirect("/inventario/reportes");
  if (section === "inventario") redirect("/inventario");
  if (section === "compras") {
    if (leaf === "reportes") redirect("/compras/reportes");
    if (leaf === "sugerencias-reorden") redirect("/compras/sugerencias-reorden");
    redirect("/compras");
  }
  if (section === "analisis") {
    if (leaf === "clasificacion-abc") redirect("/analisis/clasificacion-abc");
    if (leaf === "movimientos") redirect("/analisis/movimientos");
    redirect("/analisis");
  }
  if (section === "siat" && !["inspector", "numeracion", "homologacion", "masiva"].includes(leaf)) redirect("/siat");
  if (section === "reportes" && leaf === "dashboard") redirect("/reportes/dashboard");
  if (section === "ventas" && leaf === "notas-credito-debito") redirect("/ventas/notas-credito-debito");
  notFound();
}
