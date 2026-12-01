import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Tags } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { CatalogManager } from "./catalog-manager";

export const metadata: Metadata = { title: "Categorías y catálogos" };
export const dynamic = "force-dynamic";

export default async function CatalogsPage() {
  const access = await requirePermission("productos", "VER");
  if ("error" in access) {
    if (access.status === 401) redirect("/login");
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
        {access.error}
      </div>
    );
  }

  const [categories, subcategories, brands, units, createAccess, editAccess, deleteAccess] =
    await Promise.all([
      prisma.categoria.findMany({
        orderBy: { nombre: "asc" },
        select: { id: true, nombre: true, descripcion: true, estado: true },
      }),
      prisma.subcategoria.findMany({
        orderBy: [{ categoria: { nombre: "asc" } }, { nombre: "asc" }],
        select: {
          id: true,
          nombre: true,
          descripcion: true,
          estado: true,
          idCategoria: true,
          categoria: { select: { id: true, nombre: true } },
        },
      }),
      prisma.marca.findMany({
        orderBy: { nombre: "asc" },
        select: { id: true, nombre: true, descripcion: true, estado: true },
      }),
      prisma.unidadMedida.findMany({
        orderBy: { nombre: "asc" },
        select: { id: true, nombre: true, abreviatura: true, codigoSiat: true, estado: true },
      }),
      requirePermission("productos", "CREAR"),
      requirePermission("productos", "EDITAR"),
      requirePermission("productos", "ELIMINAR"),
    ]);

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Catálogo</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
            Categorías y catálogos
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Administra categorías, subcategorías, marcas y unidades de medida sin borrar el historial.
          </p>
        </div>
        <Tags size={22} className="text-emerald-700" />
      </header>

      <CatalogManager
        categories={categories}
        subcategories={subcategories}
        brands={brands}
        units={units}
        canCreate={!("error" in createAccess)}
        canEdit={!("error" in editAccess)}
        canDeactivate={!("error" in deleteAccess)}
      />

      <Link
        href="/productos"
        className="inline-flex items-center gap-2 text-sm font-medium text-emerald-700 hover:text-emerald-900"
      >
        <ArrowLeft size={15} /> Volver a productos
      </Link>
    </div>
  );
}
