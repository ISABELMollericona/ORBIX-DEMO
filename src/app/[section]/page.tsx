import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowRight, Construction } from "lucide-react";

const sections: Record<string, { title: string; description: string; stage: string }> = {
  ventas: {
    title: "Punto de venta",
    description: "Búsqueda por código de barras, carrito, pagos y emisión de comprobantes.",
    stage: "Primera etapa de operación",
  },
  facturas: {
    title: "Facturas",
    description: "Historial de ventas, comprobantes fiscales, anulaciones y notas de crédito.",
    stage: "Primera etapa de operación",
  },
  cotizaciones: {
    title: "Cotizaciones",
    description: "Preparación y seguimiento de propuestas de venta.",
    stage: "Segunda etapa de operación",
  },
  devoluciones: {
    title: "Devoluciones",
    description: "Registro, autorización y seguimiento de devoluciones de venta.",
    stage: "Segunda etapa de operación",
  },
  inventario: {
    title: "Inventario",
    description: "Existencias por sucursal, lotes, vencimientos y movimientos de productos.",
    stage: "Primera etapa de operación",
  },
  compras: {
    title: "Compras",
    description: "Proveedores, pedidos y recepción de mercadería.",
    stage: "Primera etapa de operación",
  },
  proveedores: {
    title: "Proveedores",
    description: "Directorio de proveedores y relación con los productos del catálogo.",
    stage: "Primera etapa de operación",
  },
  traspasos: {
    title: "Traspasos",
    description: "Movimiento de mercadería entre sucursales y almacenes.",
    stage: "Segunda etapa de operación",
  },
  clientes: {
    title: "Clientes",
    description: "Datos de facturación y registro de clientes.",
    stage: "Primera etapa de operación",
  },
  finanzas: {
    title: "Caja y finanzas",
    description: "Aperturas, cierres de caja, ingresos, egresos y cuentas por pagar o cobrar.",
    stage: "Segunda etapa de operación",
  },
  reportes: {
    title: "Reportes",
    description: "Ventas, compras, existencias y desempeño de productos.",
    stage: "Segunda etapa de operación",
  },
  sucursales: {
    title: "Sucursales",
    description: "Puntos de venta, almacenes, configuración y existencias por ubicación.",
    stage: "Segunda etapa de operación",
  },
  usuarios: {
    title: "Usuarios y roles",
    description: "Cuentas del equipo, roles, permisos y acceso por sucursal.",
    stage: "Segunda etapa de operación",
  },
  siat: {
    title: "Facturación SIAT",
    description: "Configuración y operación de la facturación electrónica boliviana para supermercados.",
    stage: "Etapa de integración fiscal",
  },
  configuraciones: { title: "Configuraciones", description: "Parámetros generales, sucursales, correo, temas y opciones operativas.", stage: "Migración pendiente" },
  marca: { title: "Marca", description: "Alta, edición y estado de marcas del catálogo.", stage: "Migración pendiente" },
  categoria: { title: "Categoría", description: "Gestión de categorías de productos.", stage: "Migración pendiente" },
  subcategoria: { title: "Sub Categoría", description: "Gestión de subcategorías vinculadas a cada categoría.", stage: "Migración pendiente" },
  unidadmedida: { title: "Unidad de medida", description: "Catálogo de unidades y presentaciones.", stage: "Migración pendiente" },
  laboratorio: { title: "Laboratorios", description: "Catálogo de laboratorios y proveedores farmacéuticos.", stage: "Migración pendiente" },
  formafarmaceutica: { title: "Formas farmacéuticas", description: "Catálogo de formas farmacéuticas.", stage: "Migración pendiente" },
  analisis: { title: "Análisis", description: "Movimientos, clasificación ABC y reportes avanzados.", stage: "Migración pendiente" },
  contabilidad: { title: "Contabilidad", description: "Plan de cuentas, libro diario y libro mayor.", stage: "Migración pendiente" },
};

export async function generateMetadata({
  params,
}: PageProps<"/[section]">): Promise<Metadata> {
  const { section } = await params;
  const content = sections[section];
  return { title: content?.title ?? "Sección" };
}

export default async function SectionPage({
  params,
}: PageProps<"/[section]">) {
  const { section } = await params;
  if (section === "marca" || section === "categoria" || section === "subcategoria" || section === "unidadmedida") {
    redirect("/productos/catalogos");
  }
  if (section === "laboratorio" || section === "formafarmaceutica") redirect("/productos/catalogos");
  if (section === "analisis") redirect("/reportes");
  if (section === "contabilidad") redirect("/finanzas/contabilidad");

  const content = sections[section];

  if (!content) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">
          Módulo ORBIX
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
          {content.title}
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">{content.description}</p>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <span className="grid size-11 place-items-center rounded-xl bg-amber-50 text-amber-700">
          <Construction size={20} />
        </span>
        <h2 className="mt-5 text-lg font-semibold text-slate-900">
          Este módulo está en la hoja de ruta de migración
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          La aplicación anterior permanece intacta. Este espacio se implementará en Next.js y
          conectará los datos a PostgreSQL en Neon; no se muestran datos de prueba como si fueran
          reales.
        </p>
        <div className="mt-5 inline-flex rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
          {content.stage}
        </div>
      </section>

      <div className="flex flex-wrap gap-3">
        <Link
          href="/productos"
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          Abrir catálogo
          <ArrowRight size={15} />
        </Link>
        <Link
          href="/"
          className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Volver al resumen
        </Link>
      </div>
    </div>
  );
}
