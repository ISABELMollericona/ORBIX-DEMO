import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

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
}: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  const content = sections[section];
  return { title: content?.title ?? "Página no encontrada" };
}

export default async function SectionPage({
  params,
}: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (section === "marca") redirect("/productos/catalogos?tab=marca");
  if (section === "categoria") redirect("/productos/catalogos?tab=categoria");
  if (section === "subcategoria") redirect("/productos/catalogos?tab=subcategoria");
  if (section === "unidadmedida") redirect("/productos/catalogos?tab=unidad");
  if (section === "laboratorio" || section === "formafarmaceutica") redirect("/productos/catalogos");
  if (section === "analisis") redirect("/reportes");
  if (section === "contabilidad") redirect("/finanzas/contabilidad");

  notFound();
}
