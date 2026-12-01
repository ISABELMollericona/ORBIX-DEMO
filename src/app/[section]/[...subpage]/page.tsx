import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Construction } from "lucide-react";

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
}: PageProps<"/[section]/[...subpage]">): Promise<Metadata> {
  const { section, subpage } = await params;
  const title = labels[subpage[subpage.length - 1]] ?? section;
  return { title };
}

export default async function SubmodulePage({
  params,
}: PageProps<"/[section]/[...subpage]">) {
  const { section, subpage } = await params;
  const leaf = subpage[subpage.length - 1];

  if (section === "productos1") redirect("/productos");
  if (section === "contabilidad") {
    if (leaf === "libro-mayor") redirect("/finanzas/libro-mayor");
    redirect("/finanzas/contabilidad");
  }
  if (section === "finanzas") {
    if (leaf === "cobros-ingresos" || leaf === "pagos-compras") redirect("/finanzas");
    if (leaf === "libro-mayor") redirect("/finanzas/contabilidad");
    if (leaf === "flujo-caja" || leaf === "caja-chica" || leaf === "conciliacion-bancaria") redirect("/caja");
  }
  if (section === "inventario") redirect("/inventario");
  if (section === "compras") {
    if (leaf === "reportes") redirect("/reportes");
    if (leaf === "sugerencias-reorden") redirect("/compras");
    redirect("/compras");
  }
  if (section === "analisis") {
    if (leaf === "clasificacion-abc" || leaf === "movimientos") redirect("/reportes");
    redirect("/reportes");
  }
  if (section === "siat") redirect("/siat");
  if (section === "ventas" && leaf === "notas-credito-debito") redirect("/ventas/notas-credito-debito");

  const title = labels[subpage[subpage.length - 1]] ?? subpage.join(" / ");

  return (
    <div className="mx-auto max-w-3xl space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">{section}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{title}</h1>
      </header>
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <span className="grid size-11 place-items-center rounded-xl bg-amber-50 text-amber-700"><Construction size={20} /></span>
        <h2 className="mt-5 text-lg font-semibold text-slate-900">Módulo CHAVIX pendiente de migración</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Este submódulo está registrado en el menú y su ruta está trazada en ORBIX. La operación completa se migrará contra PostgreSQL sin datos simulados.
        </p>
      </section>
      <Link href="/" className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">
        Volver al resumen <ArrowRight size={15} />
      </Link>
    </div>
  );
}
