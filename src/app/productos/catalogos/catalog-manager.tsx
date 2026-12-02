"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import ExcelJS from "exceljs";
import {
  Check,
  CirclePlus,
  FileSpreadsheet,
  FileUp,
  Menu,
  Pencil,
  RefreshCw,
  ToggleLeft,
} from "lucide-react";
import { ModalDialog } from "@/components/modal-dialog";

type CatalogEntity = "categoria" | "subcategoria" | "marca" | "unidad";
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
  abreviatura?: string | null;
  codigoSiat?: number | null;
};

const entityNames: Record<CatalogEntity, string> = {
  categoria: "categoría",
  subcategoria: "subcategoría",
  marca: "marca",
  unidad: "unidad de medida",
};

const catalogImportHeaders: Record<string, string> = {
  nombre: "nombre",
  categoria: "categoria",
  categorianombre: "categoria",
  descripcion: "descripcion",
  mostrarentienda: "mostrarEnTienda",
  estado: "estado",
  abreviatura: "abreviatura",
  codigosiat: "codigoSiat",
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
        } else if (key === "codigoSiat") {
          const parsed = Number(normalized);
          if (!Number.isSafeInteger(parsed) || parsed <= 0) {
            throw new Error("El código SIAT debe ser un número entero positivo.");
          }
          row[key] = parsed;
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
  units,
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
    <div className="flex min-h-[min(70vh,720px)] flex-1 flex-col">
      <CatalogGroup
        entity={initialEntity}
        items={entries[initialEntity]}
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
}: {
  entity: CatalogEntity;
  items: CatalogItem[];
  categories: CatalogCategory[];
  canCreate: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [creatingSaving, setCreatingSaving] = useState(false);
  const [editingSaving, setEditingSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [importing, setImporting] = useState(false);
  const [importReport, setImportReport] = useState<CatalogImportReport | null>(null);
  const [importError, setImportError] = useState("");
  const importInputRef = useRef<HTMLInputElement>(null);
  const actionsMenuRef = useRef<HTMLDetailsElement>(null);
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [savingStatus, setSavingStatus] = useState(false);
  const [actionError, setActionError] = useState("");
  const [confirmingStatus, setConfirmingStatus] = useState(false);
  const normalizedQuery = query.trim().toLocaleLowerCase("es");
  const visibleItems = useMemo(
    () =>
      items.filter((item) =>
        [
          item.nombre,
          item.descripcion,
          item.categoriaNombre,
          item.abreviatura,
          item.codigoSiat ? String(item.codigoSiat) : "",
          item.estado,
          item.mostrarEnTienda ? "si tienda" : "no tienda",
        ]
          .filter(Boolean)
          .some((value) => String(value).toLocaleLowerCase("es").includes(normalizedQuery)),
      ),
    [items, normalizedQuery],
  );
  const selectedItem = visibleItems.find((item) => item.id === selectedItemId) ?? null;

  async function changeSelectedStatus() {
    if (!selectedItem) return;
    const nextStatus = selectedItem.estado === "ACTIVO" ? "INACTIVO" : "ACTIVO";
    setActionError("");
    setSavingStatus(true);
    try {
      const response = await fetch("/api/catalogos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity,
          id: selectedItem.id,
          operation: "estado",
          estado: nextStatus,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo cambiar el estado.");
      router.refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "No se pudo cambiar el estado.");
    } finally {
      setSavingStatus(false);
    }
  }

  async function exportCatalog() {
    try {
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet(entity === "unidad" ? "Unidades" : entityNames[entity]);
      const columns =
        entity === "subcategoria"
          ? ["Categoría", "Nombre", "Descripción", "Mostrar en tienda", "Estado"]
          : entity === "unidad"
            ? ["Nombre", "Abreviatura", "Código SIAT", "Estado"]
            : ["Nombre", "Descripción", "Mostrar en tienda", "Estado"];
      worksheet.addRow(columns);
      for (const item of visibleItems) {
        worksheet.addRow(
          entity === "subcategoria"
            ? [item.categoriaNombre ?? "", item.nombre, item.descripcion ?? "", item.mostrarEnTienda ? "Sí" : "No", item.estado]
            : entity === "unidad"
              ? [item.nombre, item.abreviatura ?? "", item.codigoSiat ?? "", item.estado]
              : [item.nombre, item.descripcion ?? "", item.mostrarEnTienda ? "Sí" : "No", item.estado],
        );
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
      link.download = `${entity === "unidad" ? "unidades-medida" : `${entity}s`}-${new Date().toISOString().slice(0, 10)}.xlsx`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "No se pudo exportar el archivo XLSX.");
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
      <div className="shrink-0 px-3.5 py-2.5">
        <label className="block">
          <span className="mb-1 block text-xs text-slate-600">Buscar en la tabla</span>
          <span className="flex items-center gap-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar..."
              aria-label={`Buscar ${entity === "unidad" ? "unidades" : `${entityNames[entity]}s`}`}
              className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-[var(--orbix-brand)]"
            />
            <details ref={actionsMenuRef} className="relative">
              <summary aria-label="Opciones del catálogo" className="flex h-9 w-10 cursor-pointer list-none items-center justify-center rounded-md bg-[var(--orbix-brand)] text-white hover:opacity-90">
                <Menu size={19} />
              </summary>
              <div className="absolute right-0 z-30 mt-1 min-w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
                <button type="button" onClick={() => void exportCatalog()} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50">
                  <FileSpreadsheet size={15} /> Exportar Excel
                </button>
                {canCreate && (
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => {
                      if (actionsMenuRef.current) actionsMenuRef.current.open = false;
                      importInputRef.current?.click();
                    }}
                    className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <FileUp size={15} /> {importing ? "Importando…" : "Importar"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    router.refresh();
                    if (actionsMenuRef.current) actionsMenuRef.current.open = false;
                  }}
                  className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw size={15} /> Actualizar
                </button>
              </div>
            </details>
          </span>
        </label>
      </div>

      {canCreate && (
        <input
          ref={importInputRef}
          type="file"
          accept=".csv,.xlsx"
          className="hidden"
          aria-label={`Importar ${entity === "unidad" ? "unidades" : `${entityNames[entity]}s`} desde CSV o XLSX`}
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

      {actionError && <p role="alert" className="mx-3 mb-2 text-xs text-rose-700">{actionError}</p>}

      <div className="min-h-0 flex-1 overflow-auto">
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
              {items.length
                ? "No hay registros que coincidan con la búsqueda."
                : `No hay ${entity === "unidad" ? "unidades" : `${entityNames[entity]}s`} registradas.`}
            </p>
          )}
        </div>
      </div>

      <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-3.5 py-2.5">
        {canCreate && (
          <button type="button" onClick={() => setCreating(true)} className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800">
            <CirclePlus size={15} /> Agregar nuevo
          </button>
        )}
        {canEdit && (
          <button
            type="button"
            disabled={!selectedItem}
            onClick={() => selectedItem && setEditingItem(selectedItem)}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-slate-600 px-4 text-xs font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Pencil size={14} /> Editar
          </button>
        )}
        {(selectedItem?.estado === "ACTIVO" ? canDeactivate : canEdit) && selectedItem && (
          <button
            type="button"
            disabled={savingStatus}
            onClick={() => setConfirmingStatus(true)}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-orange-600 px-4 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-45"
          >
            <ToggleLeft size={15} /> Activar/Desactivar
          </button>
        )}
        <span className="ml-auto text-xs text-slate-500">
          {visibleItems.length} de {items.length} registros
        </span>
      </footer>

      {creating && (
        <ModalDialog
          title={`Agregar ${entityNames[entity]}`}
          description="Completa los datos del registro."
          size="lg"
          scrollable
          busy={creatingSaving}
          onClose={() => setCreating(false)}
        >
          <CatalogForm
            key={`${entity}-new-${items.length}`}
            entity={entity}
            categories={categories}
            onSavingChange={setCreatingSaving}
            onCancel={() => setCreating(false)}
          />
        </ModalDialog>
      )}

      {editingItem && (
        <ModalDialog
          title={`Editar ${entityNames[entity]}`}
          description="Actualiza los datos del registro."
          size="lg"
          scrollable
          busy={editingSaving}
          onClose={() => setEditingItem(null)}
        >
          <CatalogForm
            entity={entity}
            item={editingItem}
            categories={categories}
            onSavingChange={setEditingSaving}
            onCancel={() => setEditingItem(null)}
          />
        </ModalDialog>
      )}

      {confirmingStatus && selectedItem && (
        <ModalDialog
          title={selectedItem.estado === "ACTIVO" ? "Desactivar registro" : "Activar registro"}
          description={`¿${selectedItem.estado === "ACTIVO" ? "Desactivar" : "Activar"} "${selectedItem.nombre}"?`}
          confirmLabel={selectedItem.estado === "ACTIVO" ? "Desactivar" : "Activar"}
          destructive={selectedItem.estado === "ACTIVO"}
          busy={savingStatus}
          onClose={() => setConfirmingStatus(false)}
          onConfirm={() => {
            setConfirmingStatus(false);
            void changeSelectedStatus();
          }}
        />
      )}
    </section>
  );
}

function getCatalogColumns(entity: CatalogEntity): string {
  if (entity === "subcategoria") return "minmax(150px,1fr) minmax(150px,1fr) minmax(180px,1.3fr) 130px 100px";
  if (entity === "unidad") return "minmax(180px,1fr) minmax(110px,0.7fr) minmax(120px,0.7fr) 100px";
  return "minmax(180px,1fr) minmax(220px,1.4fr) 150px 100px";
}

function getCatalogHeaders(entity: CatalogEntity): string[] {
  if (entity === "subcategoria") return ["Categoría", "Nombre", "Descripción", "Mostrar en tienda", "Estado"];
  if (entity === "unidad") return ["Nombre", "Abreviatura", "Código SIAT", "Estado"];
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
      className={`grid w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-slate-50 ${
        selected ? "bg-[var(--orbix-brand-soft)] ring-1 ring-inset ring-[var(--orbix-brand)]" : "bg-white"
      }`}
      style={{ gridTemplateColumns: getCatalogColumns(item.entity) }}
      title={onOpenEdit ? "Selecciona la fila; haz doble clic para editar" : undefined}
    >
      {item.entity === "subcategoria" && (
        <span className="truncate text-slate-700" title={item.categoriaNombre}>
          {item.categoriaNombre || "—"}
        </span>
      )}
      <span className="truncate font-medium text-slate-800" title={item.nombre}>{item.nombre}</span>
      {item.entity === "unidad" ? (
        <>
          <span className="truncate text-slate-600">{item.abreviatura || "—"}</span>
          <span className="truncate text-slate-600">{item.codigoSiat ?? "—"}</span>
        </>
      ) : (
        <>
          <span className="truncate text-slate-600" title={item.descripcion ?? undefined}>
            {item.descripcion || ""}
          </span>
          <span className="text-slate-700">{item.mostrarEnTienda ? "Sí" : "No"}</span>
        </>
      )}
      <span className={`w-fit text-xs ${item.estado === "ACTIVO" ? "text-emerald-700" : "text-slate-500"}`}>
        {item.estado}
      </span>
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
  onCancel?: () => void;
  onSavingChange?: (saving: boolean) => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(item?.nombre ?? "");
  const [description, setDescription] = useState(item?.descripcion ?? "");
  const [categoryId, setCategoryId] = useState(String(item?.categoriaId ?? ""));
  const [abbreviation, setAbbreviation] = useState(item?.abreviatura ?? "");
  const [siatCode, setSiatCode] = useState(item?.codigoSiat ? String(item.codigoSiat) : "");
  const [showInStore, setShowInStore] = useState(item?.mostrarEnTienda ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const isEditing = Boolean(item);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    onSavingChange?.(true);
    setError("");
    const payload: Record<string, unknown> = {
      entity,
      nombre: name,
      descripcion: description,
      ...(entity !== "unidad" ? { mostrarEnTienda: showInStore } : {}),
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
        setShowInStore(true);
      }
      onCancel?.();
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar el registro.");
    } finally {
      setSaving(false);
      onSavingChange?.(false);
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
        <>
          <label className="space-y-1 text-xs font-medium text-slate-600 sm:col-span-2">
            Descripción
            <input maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm" />
          </label>
          <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={showInStore}
              onChange={(event) => setShowInStore(event.target.checked)}
              className="size-4 accent-emerald-700"
            />
            Mostrar en tienda
          </label>
        </>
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
