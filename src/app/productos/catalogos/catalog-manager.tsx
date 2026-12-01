"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, CirclePlus, Pencil, RotateCcw, X } from "lucide-react";

type CatalogEntity = "categoria" | "subcategoria" | "marca" | "unidad";
type CatalogCategory = {
  id: number;
  nombre: string;
  descripcion: string | null;
  estado: string;
};
type CatalogItem = {
  id: number;
  entity: CatalogEntity;
  nombre: string;
  descripcion: string | null;
  estado: string;
  categoriaId?: number;
  categoriaNombre?: string;
  abreviatura?: string | null;
  codigoSiat?: number | null;
};

const entityNames: Record<CatalogEntity, string> = {
  categoria: "categoría",
  subcategoria: "subcategoría",
  marca: "marca",
  unidad: "unidad de medida",
};

export function CatalogManager({
  categories,
  subcategories,
  brands,
  units,
  canCreate,
  canEdit,
  canDeactivate,
}: {
  categories: CatalogCategory[];
  subcategories: Array<{
    id: number;
    nombre: string;
    descripcion: string | null;
    estado: string;
    idCategoria: number;
    categoria: { id: number; nombre: string };
  }>;
  brands: Array<{ id: number; nombre: string; descripcion: string | null; estado: string }>;
  units: Array<{
    id: number;
    nombre: string;
    abreviatura: string | null;
    codigoSiat: number | null;
    estado: string;
  }>;
  canCreate: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
}) {
  const activeCategories = categories.filter((category) => category.estado === "ACTIVO");
  const entries: Record<CatalogEntity, CatalogItem[]> = {
    categoria: categories.map((item) => ({ ...item, entity: "categoria" })),
    subcategoria: subcategories.map((item) => ({
      ...item,
      entity: "subcategoria",
      categoriaId: item.idCategoria,
      categoriaNombre: item.categoria.nombre,
    })),
    marca: brands.map((item) => ({ ...item, entity: "marca" })),
    unidad: units.map((item) => ({ ...item, descripcion: null, entity: "unidad" })),
  };

  return (
    <div className="space-y-5">
      <CatalogGroup
        entity="categoria"
        items={entries.categoria}
        categories={activeCategories}
        canCreate={canCreate}
        canEdit={canEdit}
        canDeactivate={canDeactivate}
        extra={<span className="text-xs text-slate-500">Clasifica el catálogo por familias.</span>}
      />
      <CatalogGroup
        entity="subcategoria"
        items={entries.subcategoria}
        categories={activeCategories}
        canCreate={canCreate}
        canEdit={canEdit}
        canDeactivate={canDeactivate}
        extra={<span className="text-xs text-slate-500">Cada subcategoría pertenece a una categoría.</span>}
      />
      <CatalogGroup
        entity="marca"
        items={entries.marca}
        categories={activeCategories}
        canCreate={canCreate}
        canEdit={canEdit}
        canDeactivate={canDeactivate}
      />
      <CatalogGroup
        entity="unidad"
        items={entries.unidad}
        categories={activeCategories}
        canCreate={canCreate}
        canEdit={canEdit}
        canDeactivate={canDeactivate}
      />
    </div>
  );
}

function CatalogGroup({
  entity,
  items,
  categories,
  canCreate,
  canEdit,
  canDeactivate,
  extra,
}: {
  entity: CatalogEntity;
  items: CatalogItem[];
  categories: CatalogCategory[];
  canCreate: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
  extra?: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="font-semibold capitalize text-slate-900">
            {entity === "unidad" ? "Unidades de medida" : `${entityNames[entity]}s`}
          </h2>
          {extra && <div className="mt-1">{extra}</div>}
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
          {items.length} registros
        </span>
      </header>

      {canCreate && (
        <details className="border-b border-slate-100 px-5 py-3">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-emerald-800">
            <CirclePlus size={16} /> Agregar {entityNames[entity]}
          </summary>
          <CatalogForm
            key={`${entity}-new-${items.length}`}
            entity={entity}
            categories={categories}
          />
        </details>
      )}

      {items.length ? (
        <div className="divide-y divide-slate-100">
          {items.map((item) => (
            <CatalogRow
              key={`${item.entity}-${item.id}`}
              item={item}
              categories={categories}
              canEdit={canEdit}
              canDeactivate={canDeactivate}
            />
          ))}
        </div>
      ) : (
        <p className="px-5 py-7 text-center text-sm text-slate-500">
          No hay {entity === "unidad" ? "unidades" : `${entityNames[entity]}s`} registradas.
        </p>
      )}
    </section>
  );
}

function CatalogRow({
  item,
  categories,
  canEdit,
  canDeactivate,
}: {
  item: CatalogItem;
  categories: CatalogCategory[];
  canEdit: boolean;
  canDeactivate: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [error, setError] = useState("");

  async function changeStatus() {
    const nextStatus = item.estado === "ACTIVO" ? "INACTIVO" : "ACTIVO";
    setError("");
    setSavingStatus(true);
    try {
      const response = await fetch("/api/catalogos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: item.entity,
          id: item.id,
          operation: "estado",
          estado: nextStatus,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo cambiar el estado.");
      router.refresh();
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : "No se pudo cambiar el estado.");
    } finally {
      setSavingStatus(false);
    }
  }

  const canChangeStatus = item.estado === "ACTIVO" ? canDeactivate : canEdit;

  return (
    <div className="px-5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-slate-800">{item.nombre}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {item.entity === "subcategoria" && item.categoriaNombre
              ? `${item.categoriaNombre} · `
              : ""}
            {item.entity === "unidad"
              ? [item.abreviatura, item.codigoSiat ? `SIAT ${item.codigoSiat}` : null].filter(Boolean).join(" · ") || "Sin abreviatura"
              : item.descripcion || "Sin descripción"}
          </p>
          {error && <p role="alert" className="mt-2 text-xs text-rose-700">{error}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${item.estado === "ACTIVO" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
            {item.estado}
          </span>
          {canEdit && (
            <button type="button" onClick={() => setEditing((current) => !current)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Pencil size={13} />Editar
            </button>
          )}
          {canChangeStatus && (
            <button type="button" disabled={savingStatus} onClick={() => void changeStatus()} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              {item.estado === "ACTIVO" ? <X size={13} /> : <RotateCcw size={13} />}
              {item.estado === "ACTIVO" ? "Desactivar" : "Activar"}
            </button>
          )}
        </div>
      </div>
      {editing && canEdit && (
        <div className="mt-3 rounded-xl bg-slate-50 p-4">
          <CatalogForm
            entity={item.entity}
            item={item}
            categories={categories}
            onCancel={() => setEditing(false)}
          />
        </div>
      )}
    </div>
  );
}

function CatalogForm({
  entity,
  item,
  categories,
  onCancel,
}: {
  entity: CatalogEntity;
  item?: CatalogItem;
  categories: CatalogCategory[];
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(item?.nombre ?? "");
  const [description, setDescription] = useState(item?.descripcion ?? "");
  const [categoryId, setCategoryId] = useState(String(item?.categoriaId ?? ""));
  const [abbreviation, setAbbreviation] = useState(item?.abreviatura ?? "");
  const [siatCode, setSiatCode] = useState(item?.codigoSiat ? String(item.codigoSiat) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const isEditing = Boolean(item);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const payload: Record<string, unknown> = {
      entity,
      nombre: name,
      descripcion: description,
    };
    if (entity === "subcategoria") payload.categoriaId = Number(categoryId);
    if (entity === "unidad") {
      payload.abreviatura = abbreviation;
      payload.codigoSiat = siatCode ? Number(siatCode) : null;
    }
    if (item) payload.id = item.id;

    try {
      const response = await fetch("/api/catalogos", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar el registro.");
      if (!item) {
        setName("");
        setDescription("");
        setCategoryId("");
        setAbbreviation("");
        setSiatCode("");
      }
      onCancel?.();
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar el registro.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 sm:col-span-2 lg:col-span-4">{error}</p>}
      <label className="space-y-1 text-xs font-medium text-slate-600">
        Nombre
        <input required minLength={2} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm" />
      </label>
      {entity === "subcategoria" && (
        <label className="space-y-1 text-xs font-medium text-slate-600">
          Categoría
          <select required value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">
            <option value="">Selecciona categoría</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>{category.nombre}</option>
            ))}
          </select>
        </label>
      )}
      {entity === "unidad" ? (
        <>
          <label className="space-y-1 text-xs font-medium text-slate-600">
            Abreviatura
            <input maxLength={12} value={abbreviation} onChange={(event) => setAbbreviation(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm" placeholder="kg, L, un." />
          </label>
          <label className="space-y-1 text-xs font-medium text-slate-600">
            Código SIAT (opcional)
            <input type="number" min="1" step="1" value={siatCode} onChange={(event) => setSiatCode(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm" />
          </label>
        </>
      ) : (
        <label className="space-y-1 text-xs font-medium text-slate-600 sm:col-span-2">
          Descripción
          <input maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm" />
        </label>
      )}
      <div className="flex items-end gap-2">
        <button type="submit" disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white disabled:opacity-50">
          <Check size={15} />{saving ? "Guardando…" : isEditing ? "Guardar" : "Crear"}
        </button>
        {onCancel && <button type="button" onClick={onCancel} disabled={saving} className="h-10 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700">Cancelar</button>}
      </div>
    </form>
  );
}
