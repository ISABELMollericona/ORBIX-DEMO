"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import ExcelJS from "exceljs";
import { CirclePlus, FileSpreadsheet, FileUp, Pencil, RefreshCw, Search } from "lucide-react";
import { ActionsMenu } from "@/components/actions-menu";
import { ModalDialog } from "@/components/modal-dialog";
import { confirmDialog, toast } from "@/lib/notify";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { useExportar } from "@/components/exportar";

type CatalogEntity = "categoria" | "subcategoria" | "marca";
type CatalogImportValue = string | number | boolean;
type CatalogImportIssue = { row: number; reason: string };
type CatalogImportReport = {
  created: number;
  skipped: number;
  errors: CatalogImportIssue[];
  additionalErrors: number;
};
type CatalogImportResult = {
  rows: Array<Record<string, CatalogImportValue>>;
  errors: CatalogImportIssue[];
};
type CatalogCategory = {
  id: number;
  nombre: string;
  descripcion: string | null;
  mostrarEnTienda?: boolean;
  estado: string;
};
type CatalogItem = {
  id: number;
  entity: CatalogEntity;
  nombre: string;
  descripcion: string | null;
  mostrarEnTienda?: boolean;
  estado: string;
  categoriaId?: number;
  categoriaNombre?: string;
};

const entityNames: Record<CatalogEntity, string> = {
  categoria: "categoría",
  subcategoria: "subcategoría",
  marca: "marca",
};
const pluralNames: Record<CatalogEntity, string> = {
  categoria: "categorías",
  subcategoria: "subcategorías",
  marca: "marcas",
};
// Textos de CHAVIX para el título del formulario y los avisos.
const formTitles: Record<CatalogEntity, [string, string]> = {
  categoria: ["Nueva Categoría", "Editar Categoría"],
  subcategoria: ["Nueva Subcategoría", "Editar Subcategoría"],
  marca: ["Nueva Marca", "Editar Marca"],
};
const feminineNames: Record<CatalogEntity, string> = {
  categoria: "Categoría",
  subcategoria: "Subcategoría",
  marca: "Marca",
};

const catalogImportHeaders: Record<string, string> = {
  nombre: "nombre",
  categoria: "categoria",
  categorianombre: "categoria",
  descripcion: "descripcion",
  mostrarentienda: "mostrarEnTienda",
  estado: "estado",
};

function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es")
    .replace(/[^a-z0-9]/g, "");
}

function parseCatalogCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  let delimiter = ",";
  let highestCount = -1;
  for (const candidate of [",", ";", "\t"]) {
    let count = 0;
    let quoted = false;
    for (let index = 0; index < firstLine.length; index += 1) {
      if (firstLine[index] === '"') {
        if (quoted && firstLine[index + 1] === '"') index += 1;
        else quoted = !quoted;
      } else if (!quoted && firstLine[index] === candidate) {
        count += 1;
      }
    }
    if (count > highestCount) {
      delimiter = candidate;
      highestCount = count;
    }
  }
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && character === delimiter) {
      row.push(cell);
      cell = "";
    } else if (!quoted && (character === "\n" || character === "\r")) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  if (quoted) throw new Error("El archivo CSV contiene comillas sin cerrar.");
  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

function parseCatalogBoolean(value: string): boolean {
  const normalized = normalizeHeader(value);
  if (["si", "true", "1", "yes"].includes(normalized)) return true;
  if (["no", "false", "0"].includes(normalized)) return false;
  throw new Error(`"${value}" debe ser Sí o No.`);
}

function buildCatalogImportRows(
  entity: CatalogEntity,
  matrix: string[][],
): CatalogImportResult {
  if (matrix.length < 2) throw new Error("El archivo debe tener encabezados y al menos un registro.");
  if (matrix.length > 501) throw new Error("La importación admite hasta 500 registros.");
  const headerRow = matrix.findIndex((row) => row?.some((value) => value.trim()));
  if (headerRow < 0 || !matrix[headerRow]) throw new Error("No se encontró la fila de encabezados.");
  const headers = matrix[headerRow].map((value) => catalogImportHeaders[normalizeHeader(value)]);
  if (!headers.includes("nombre") || (entity === "subcategoria" && !headers.includes("categoria"))) {
    throw new Error(entity === "subcategoria"
      ? "El archivo debe incluir las columnas Categoría y Nombre."
      : "El archivo debe incluir la columna Nombre.");
  }

  const rows: Array<Record<string, CatalogImportValue>> = [];
  const errors: CatalogImportIssue[] = [];
  matrix.slice(headerRow + 1).forEach((cells, index) => {
    const rowNumber = headerRow + index + 2;
    if (!cells?.some((value) => value.trim())) return;
    if (cells.length > 20) {
      errors.push({ row: rowNumber, reason: "La fila contiene más de 20 columnas." });
      return;
    }
    const row: Record<string, CatalogImportValue> = {};
    try {
      cells.forEach((value, columnIndex) => {
        const key = headers[columnIndex];
        const normalized = value.trim();
        if (!key || !normalized) return;
        if (key === "mostrarEnTienda") {
          row[key] = parseCatalogBoolean(normalized);
        } else {
          row[key] = normalized;
        }
      });
      if (!row.nombre || typeof row.nombre !== "string") {
        throw new Error("Falta el nombre del registro.");
      }
      row.__rowNumber = rowNumber;
      rows.push(row);
    } catch (error) {
      errors.push({
        row: rowNumber,
        reason: error instanceof Error ? error.message : "Fila inválida.",
      });
    }
  });
  return { rows, errors };
}

export function CatalogManager({
  initialEntity = "categoria",
  categories,
  subcategories,
  brands,
  canCreate,
  canEdit,
  canDeactivate,
}: {
  initialEntity?: CatalogEntity;
  categories: CatalogCategory[];
  subcategories: Array<{
    id: number;
    nombre: string;
    descripcion: string | null;
    mostrarEnTienda: boolean;
    estado: string;
    idCategoria: number;
    categoria: { id: number; nombre: string };
  }>;
  brands: Array<{
    id: number;
    nombre: string;
    descripcion: string | null;
    mostrarEnTienda: boolean;
    estado: string;
  }>;
  canCreate: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
}) {
  const entries: Record<CatalogEntity, CatalogItem[]> = {
    categoria: categories.map((item) => ({ ...item, entity: "categoria" })),
    subcategoria: subcategories.map((item) => ({
      ...item,
      entity: "subcategoria",
      categoriaId: item.idCategoria,
      categoriaNombre: item.categoria.nombre,
    })),
    marca: brands.map((item) => ({ ...item, entity: "marca" })),
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <CatalogGroup
        entity={initialEntity}
        items={entries[initialEntity]}
        categories={categories}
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
}: {
  entity: CatalogEntity;
  items: CatalogItem[];
  categories: CatalogCategory[];
  canCreate: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
}) {
  const router = useRouter();
  const touchLayout = useTouchLayout();
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [categoryChoice, setCategoryChoice] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [importing, setImporting] = useState(false);
  const [importReport, setImportReport] = useState<CatalogImportReport | null>(null);
  const [importError, setImportError] = useState("");
  const importInputRef = useRef<HTMLInputElement>(null);
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const normalizedQuery = query.trim().toLocaleLowerCase("es");
  const visibleItems = useMemo(
    () =>
      items.filter((item) =>
        (!categoryFilter || String(item.categoriaId) === categoryFilter) &&
        (!normalizedQuery ||
          [item.nombre, item.descripcion, item.categoriaNombre, item.estado, item.mostrarEnTienda ? "si" : "no"]
            .filter(Boolean)
            .some((value) => String(value).toLocaleLowerCase("es").includes(normalizedQuery))),
      ),
    [items, normalizedQuery, categoryFilter],
  );
  const selectedItem = visibleItems.find((item) => item.id === selectedItemId) ?? null;

  function editSelected() {
    if (!selectedItem) {
      toast(`Selecciona una ${entityNames[entity]} primero.`, "warning");
      return;
    }
    setEditingItem(selectedItem);
  }

  async function changeSelectedStatus() {
    if (!selectedItem) {
      toast(`Selecciona una ${entityNames[entity]} primero.`, "warning");
      return;
    }
    const activate = selectedItem.estado !== "ACTIVO";
    if (!(activate ? canEdit : canDeactivate)) {
      toast("No tienes permisos para realizar esta acción.", "error");
      return;
    }
    if (!(await confirmDialog(`¿${activate ? "Activar" : "Desactivar"} la ${entityNames[entity]} "${selectedItem.nombre}"?`))) return;
    setSaving(true);
    try {
      const response = await fetch("/api/catalogos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity, id: selectedItem.id, operation: "estado", estado: activate ? "ACTIVO" : "INACTIVO" }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo cambiar el estado.");
      toast(`${feminineNames[entity]} ${activate ? "activada" : "desactivada"} correctamente`, "success");
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "No se pudo cambiar el estado.", "error");
    } finally {
      setSaving(false);
    }
  }

  const output = useExportar();
  function printCatalog() {
    const sub = entity === "subcategoria";
    output.pdf(() => ({
      title: entityNames[entity],
      tables: [{
        headers: [...(sub ? ["Categoría"] : []), "Nombre", "Descripción", "Mostrar en tienda", "Estado"],
        rows: visibleItems.map((item) => [...(sub ? [item.categoriaNombre ?? ""] : []), item.nombre, item.descripcion ?? "", item.mostrarEnTienda ? "Sí" : "No", item.estado]),
      }],
    }));
  }

  async function exportCatalog() {
    try {
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet(entityNames[entity]);
      const columns =
        entity === "subcategoria"
          ? ["Categoría", "Nombre", "Descripción", "Mostrar en tienda", "Estado"]
          : ["Nombre", "Descripción", "Mostrar en tienda", "Estado"];
      worksheet.addRow(columns);
      for (const item of visibleItems) {
        const values = [item.nombre, item.descripcion ?? "", item.mostrarEnTienda ? "Sí" : "No", item.estado];
        worksheet.addRow(entity === "subcategoria" ? [item.categoriaNombre ?? "", ...values] : values);
      }
      worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      const themeColor = getComputedStyle(document.documentElement)
        .getPropertyValue("--orbix-brand")
        .trim()
        .replace(/^#/, "")
        .toUpperCase();
      worksheet.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: `FF${themeColor}` },
      };
      worksheet.views = [{ state: "frozen", ySplit: 1 }];
      worksheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: columns.length },
      };
      worksheet.columns = columns.map((column) => ({ width: Math.min(Math.max(column.length + 4, 16), 36) }));
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([new Uint8Array(buffer)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${entity}s-${new Date().toISOString().slice(0, 10)}.xlsx`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      toast(error instanceof Error ? error.message : "No se pudo exportar el archivo XLSX.", "error");
    }
  }

  async function importCatalog(file: File) {
    setImportError("");
    setImportReport(null);
    if (file.size > 5 * 1024 * 1024) {
      setImportError("El archivo supera el límite de 5 MB.");
      return;
    }

    setImporting(true);
    try {
      let matrix: string[][];
      if (file.name.toLocaleLowerCase("es").endsWith(".csv")) {
        matrix = parseCatalogCsv(await file.text());
      } else if (file.name.toLocaleLowerCase("es").endsWith(".xlsx")) {
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(await file.arrayBuffer());
        const worksheet = workbook.worksheets[0];
        if (!worksheet) throw new Error("El archivo no contiene una hoja de cálculo.");
        if (worksheet.rowCount > 501 || worksheet.columnCount > 20) {
          throw new Error("El archivo admite hasta 500 registros y 20 columnas.");
        }
        matrix = [];
        worksheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
          matrix[rowNumber - 1] = Array.from(
            { length: worksheet.columnCount },
            (_, index) => row.getCell(index + 1).text,
          );
        });
      } else {
        throw new Error("Selecciona un archivo CSV o XLSX.");
      }

      const parsed = buildCatalogImportRows(entity, matrix);
      if (!parsed.rows.length) {
        setImportReport({
          created: 0,
          skipped: parsed.errors.length,
          errors: parsed.errors.slice(0, 100),
          additionalErrors: Math.max(0, parsed.errors.length - 100),
        });
        return;
      }

      const response = await fetch("/api/catalogos/importar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity, rows: parsed.rows }),
      });
      const result = (await response.json()) as {
        error?: string;
        created?: number;
        skipped?: number;
        errors?: CatalogImportIssue[];
        additionalErrors?: number;
      };
      if (!response.ok || typeof result.created !== "number" || typeof result.skipped !== "number") {
        throw new Error(result.error || "No se pudo importar el archivo.");
      }

      const serverErrors = Array.isArray(result.errors) ? result.errors : [];
      const errors = [...parsed.errors, ...serverErrors];
      setImportReport({
        created: result.created,
        skipped: parsed.errors.length + result.skipped,
        errors: errors.slice(0, 100),
        additionalErrors:
          (typeof result.additionalErrors === "number" ? result.additionalErrors : 0) +
          Math.max(0, errors.length - 100),
      });
      if (result.created > 0) router.refresh();
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "No se pudo importar el archivo.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden border border-slate-200 bg-white">
      {entity === "subcategoria" && (
        <div className="shrink-0 px-3.5 pt-2.5">
          <label className="mb-1 block text-xs text-slate-600" htmlFor="catalog-category-filter">Categoría:</label>
          <div className="flex items-center gap-2">
            <select id="catalog-category-filter" value={categoryChoice} onChange={(event) => setCategoryChoice(event.target.value)} className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm">
              <option value="">Todos</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.nombre}</option>)}
            </select>
            <button type="button" onClick={() => setCategoryFilter(categoryChoice)} className="inline-flex h-9 items-center gap-2 rounded-md bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white">
              <Search size={14} /> Buscar
            </button>
          </div>
        </div>
      )}
      <div className="shrink-0 px-3.5 py-2.5">
        <label className="mb-1 block text-xs text-slate-600" htmlFor="catalog-search">Buscar en la tabla</label>
        <div className="flex items-center gap-2">
          <input
            id="catalog-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar..."
            className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-[var(--orbix-brand)]"
          />
          {output.preview}
          <ActionsMenu
            label="Opciones"
            items={[
              ...(canCreate
                ? [{
                    label: "Importar",
                    icon: <FileUp size={15} />,
                    children: [{ label: importing ? "Importando…" : "Excel", icon: <FileSpreadsheet size={15} />, onSelect: () => importInputRef.current?.click() }],
                  }]
                : []),
              {
                label: "Exportar",
                icon: <FileSpreadsheet size={15} />,
                children: [{ label: "Excel", icon: <FileSpreadsheet size={15} />, onSelect: () => void exportCatalog() }, { label: "PDF", icon: <FileSpreadsheet size={15} />, onSelect: printCatalog }],
              },
              { label: "Actualizar", hint: "F5", icon: <RefreshCw size={15} />, onSelect: () => router.refresh() },
            ]}
          />
        </div>
      </div>

      {canCreate && (
        <input
          ref={importInputRef}
          type="file"
          accept=".csv,.xlsx"
          className="hidden"
          aria-label={`Importar ${pluralNames[entity]} desde CSV o XLSX`}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importCatalog(file);
          }}
        />
      )}

      {(importError || importReport) && (
        <div className={`mx-3 mb-2 rounded-lg border px-3 py-2 text-xs ${importError ? "border-rose-200 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}>
          {importError ? (
            <p role="alert">{importError}</p>
          ) : importReport ? (
            <>
              <p role="status">Importación terminada: {importReport.created} creados, {importReport.skipped} omitidos.</p>
              {importReport.errors.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer font-semibold">
                    Ver filas omitidas{importReport.additionalErrors ? ` (y ${importReport.additionalErrors} más)` : ""}
                  </summary>
                  <ul className="mt-1 max-h-32 list-inside list-disc overflow-auto">
                    {importReport.errors.map((issue, index) => (
                      <li key={`${issue.row}-${index}`}>Fila {issue.row}: {issue.reason}</li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          ) : null}
        </div>
      )}

      {touchLayout === "mobile" ? (
        <ul className="gb-cat-list" aria-label={`Lista de ${pluralNames[entity]}`}>
          {visibleItems.map((item) => (
            <li key={`${item.entity}-${item.id}`} className="gb-cat-row" data-selected={selectedItemId === item.id}>
              <button type="button" className="gb-cat-main" aria-pressed={selectedItemId === item.id} onClick={() => setSelectedItemId(item.id)}>
                <span className="gb-cat-top">
                  <strong>{item.nombre}</strong>
                  <em data-status={item.estado}>{item.estado}</em>
                </span>
                <span className="gb-cat-sub">
                  {[item.categoriaNombre, item.descripcion, `Tienda: ${item.mostrarEnTienda ? "Sí" : "No"}`].filter(Boolean).join(" · ")}
                </span>
              </button>
              {canEdit && (
                <button type="button" className="gb-cat-edit" aria-label={`Editar ${item.nombre}`} onClick={() => { setSelectedItemId(item.id); setEditingItem(item); }}>
                  <Pencil size={18} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
          {!visibleItems.length && (
            <li className="gb-empty">{items.length ? "No hay registros que coincidan con la búsqueda." : `No hay ${pluralNames[entity]} registradas.`}</li>
          )}
        </ul>
      ) : (
      <div className="min-h-0 flex-1 overflow-auto gb-cat-scroll">
        <div className="min-w-[760px]">
          <div
            className="grid items-center gap-3 border-b border-slate-200 bg-[var(--orbix-brand)] px-3 py-2.5 text-center text-xs font-bold uppercase tracking-wide text-white"
            style={{ gridTemplateColumns: getCatalogColumns(entity) }}
          >
            {getCatalogHeaders(entity).map((header) => <span key={header}>{header}</span>)}
          </div>
          {visibleItems.length ? (
            <div className="divide-y divide-slate-200">
              {visibleItems.map((item) => (
                <CatalogRow
                  key={`${item.entity}-${item.id}`}
                  item={item}
                  selected={selectedItemId === item.id}
                  onSelect={() => setSelectedItemId(item.id)}
                  onOpenEdit={canEdit ? () => setEditingItem(item) : undefined}
                />
              ))}
            </div>
          ) : (
            <p className="px-4 py-10 text-center text-sm text-slate-500">
              {items.length ? "No hay registros que coincidan con la búsqueda." : `No hay ${pluralNames[entity]} registradas.`}
            </p>
          )}
        </div>
      </div>
      )}

      <footer className="gb-cat-footer flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-3.5 py-2.5">
        {canCreate && (
          <button type="button" onClick={() => setCreating(true)} className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800">
            <CirclePlus size={15} /> Agregar nuevo
          </button>
        )}
        {canEdit && (
          <button type="button" onClick={editSelected} className="inline-flex h-9 items-center gap-2 rounded-md bg-slate-600 px-4 text-xs font-semibold text-white hover:bg-slate-700">
            <Pencil size={14} /> Editar
          </button>
        )}
        {(canEdit || canDeactivate) && (
          <button type="button" disabled={saving} onClick={() => void changeSelectedStatus()} className="inline-flex h-9 items-center gap-2 rounded-md bg-orange-600 px-4 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-45">
            <RefreshCw size={15} /> Activar/Desactivar
          </button>
        )}
      </footer>

      {(creating || editingItem) && (
        <ModalDialog
          title={formTitles[entity][editingItem ? 1 : 0]}
          description=""
          busy={saving}
          scrollable
          onClose={() => { setCreating(false); setEditingItem(null); }}
        >
          <CatalogForm
            key={editingItem?.id ?? "new"}
            entity={entity}
            item={editingItem ?? undefined}
            categories={categories}
            onSavingChange={setSaving}
            onCancel={() => { setCreating(false); setEditingItem(null); }}
          />
        </ModalDialog>
      )}
    </section>
  );
}

function getCatalogColumns(entity: CatalogEntity): string {
  if (entity === "subcategoria") return "minmax(150px,1fr) minmax(150px,1fr) minmax(180px,1.3fr) 130px 100px";
  return "minmax(180px,1fr) minmax(220px,1.4fr) 150px 100px";
}

function getCatalogHeaders(entity: CatalogEntity): string[] {
  if (entity === "subcategoria") return ["Categoría", "Nombre", "Descripción", "Mostrar en tienda", "Estado"];
  return ["Nombre", "Descripción", "Mostrar en tienda", "Estado"];
}

function CatalogRow({
  item,
  selected,
  onSelect,
  onOpenEdit,
}: {
  item: CatalogItem;
  selected: boolean;
  onSelect: () => void;
  onOpenEdit?: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      onDoubleClick={onOpenEdit}
      className={`grid w-full items-center gap-3 px-3 py-2.5 text-left text-sm uppercase hover:bg-slate-50 ${
        selected ? "bg-[var(--orbix-brand-soft)] ring-1 ring-inset ring-[var(--orbix-brand)]" : "bg-white"
      }`}
      style={{ gridTemplateColumns: getCatalogColumns(item.entity) }}
    >
      {item.entity === "subcategoria" && (
        <span className="truncate text-slate-700" title={item.categoriaNombre}>{item.categoriaNombre || ""}</span>
      )}
      <span className="truncate font-medium text-slate-800" title={item.nombre}>{item.nombre}</span>
      <span className="truncate text-slate-600" title={item.descripcion ?? undefined}>{item.descripcion || ""}</span>
      <span className="text-center text-slate-700">{item.mostrarEnTienda ? "Sí" : "No"}</span>
      <span className={`text-center text-xs ${item.estado === "ACTIVO" ? "text-emerald-700" : "text-slate-500"}`}>{item.estado}</span>
    </button>
  );
}

function CatalogForm({
  entity,
  item,
  categories,
  onCancel,
  onSavingChange,
}: {
  entity: CatalogEntity;
  item?: CatalogItem;
  categories: CatalogCategory[];
  onCancel: () => void;
  onSavingChange: (saving: boolean) => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(item?.nombre ?? "");
  const [description, setDescription] = useState(item?.descripcion ?? "");
  const [categoryId, setCategoryId] = useState(String(item?.categoriaId ?? ""));
  // En CHAVIX la marca obliga a elegir; categoría y subcategoría empiezan en «No».
  const [showInStore, setShowInStore] = useState(item ? (item.mostrarEnTienda ? "1" : "0") : entity === "marca" ? "" : "0");
  const [status, setStatus] = useState(item?.estado === "INACTIVO" ? "INACTIVO" : "ACTIVO");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // Solo categorías activas, más la que ya tiene la subcategoría que se edita.
  const selectableCategories = categories.filter(
    (category) => category.estado === "ACTIVO" || category.id === item?.categoriaId,
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    onSavingChange(true);
    setError("");
    try {
      const response = await fetch("/api/catalogos", {
        method: item ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity,
          nombre: name,
          descripcion: description,
          mostrarEnTienda: showInStore === "1",
          estado: status,
          ...(entity === "subcategoria" ? { categoriaId: Number(categoryId) } : {}),
          ...(item ? { id: item.id } : {}),
        }),
      });
      const result = (await response.json()) as { error?: string; message?: string; offline?: boolean };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar el registro.");
      toast(result.offline ? result.message ?? "" : `${feminineNames[entity]} ${item ? "actualizada" : "creada"} correctamente`, "success");
      onCancel();
      if (!result.offline) router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar el registro.");
    } finally {
      setSaving(false);
      onSavingChange(false);
    }
  }

  const control = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm";
  const label = "block space-y-1 text-sm font-semibold text-slate-700";
  const required = <span className="text-rose-600"> *</span>;

  return (
    <form onSubmit={submit} className="space-y-3">
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
      {entity === "subcategoria" && (
        <label className={label}>
          <span>Categoría{required}</span>
          <select required value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className={control}>
            <option value="">Seleccione...</option>
            {selectableCategories.map((category) => <option key={category.id} value={category.id}>{category.nombre}</option>)}
          </select>
        </label>
      )}
      <label className={label}>
        <span>Nombre{required}</span>
        <input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} className={control} />
      </label>
      <label className={label}>
        <span>Descripción</span>
        <input maxLength={255} value={description} onChange={(event) => setDescription(event.target.value)} className={control} />
      </label>
      <label className={label}>
        <span>Mostrar en tienda{entity === "marca" && required}</span>
        <select required={entity === "marca"} value={showInStore} onChange={(event) => setShowInStore(event.target.value)} className={control}>
          {entity === "marca" && <option value="">-- Seleccionar --</option>}
          <option value="0">No</option>
          <option value="1">Si</option>
        </select>
      </label>
      <label className={label}>
        <span>Estado</span>
        <select value={status} onChange={(event) => setStatus(event.target.value)} className={control}>
          <option value="ACTIVO">Activo</option>
          <option value="INACTIVO">Inactivo</option>
        </select>
      </label>
      <div className="orbix-modal-actions flex justify-end gap-2 pt-2">
        <button type="button" onClick={onCancel} disabled={saving} className="h-10 rounded-lg border border-slate-300 px-5 text-sm font-medium text-slate-700">Cancelar</button>
        <button type="submit" disabled={saving} className="h-10 rounded-lg bg-[var(--orbix-brand)] px-6 text-sm font-semibold text-white disabled:opacity-50">
          {saving ? "Guardando…" : "Guardar"}
        </button>
      </div>
    </form>
  );
}
