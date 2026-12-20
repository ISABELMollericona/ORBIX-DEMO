"use client";

import { desktopApi, printPage } from "@/lib/desktop";
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { loadColumnWidths, productColumnResizeKey, saveColumnWidths } from "@/lib/column-resize";
import { useRouter } from "next/navigation";
import ExcelJS from "exceljs";
import { Columns3, Download, Eye, FileSpreadsheet, FileText, FileUp, MoreVertical, Pencil, Plus, RefreshCw, Search, Tags, ToggleLeft, Wrench } from "lucide-react";
import { ActionsMenu, type MenuItem } from "@/components/actions-menu";
import { useRowContextMenu } from "@/components/row-context-menu";
import { confirmDialog, toast } from "@/lib/notify";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { ProductForm } from "./product-form";
import { ProductRow, productColumnText, productColumnValue, type Product, type ProductColumnKey } from "./product-row";

type Subcategory = {
  id: number;
  nombre: string;
  estado: string;
  categoria: { id: number; nombre: string; estado: string };
};
type CatalogOption = { id: number; nombre: string; estado: string };
type ImportField =
  | "codigo"
  | "nombre"
  | "nombreGenerico"
  | "presentacion"
  | "marca"
  | "categoria"
  | "subcategoria"
  | "unidadMedida"
  | "codigoBarras"
  | "codigoProductoSin"
  | "codigoActividadSin"
  | "precioCompra"
  | "precioVenta"
  | "margenUtilidad"
  | "cantMinInventario"
  | "cantMaxInventario"
  | "cantMinPedido"
  | "controlInventario"
  | "granel"
  | "perecedero"
  | "alertaCaducidadDias"
  | "ubicacion";
type ImportValue = string | number | boolean;
type ImportIssue = { row: number; reason: string };
type ImportReport = {
  created: number;
  skipped: number;
  errors: ImportIssue[];
  additionalErrors: number;
  concurrentDuplicates: number;
};
const columnOptions: Array<{ key: ProductColumnKey; label: string }> = [
  { key: "codigo", label: "Código" },
  { key: "nombre", label: "Nombre Comercial" },
  { key: "nombreGenerico", label: "Nombre Genérico" },
  { key: "presentacion", label: "Presentación" },
  { key: "marca", label: "Marca" },
  { key: "categoria", label: "Categoría" },
  { key: "subcategoria", label: "Sub Categoría" },
  { key: "unidadMedida", label: "Unidad Medida" },
  { key: "codigoBarras", label: "Código Barras" },
  { key: "codigoProductoSin", label: "Código Impuestos" },
  { key: "productoSin", label: "Producto Impuestos" },
  { key: "codigoActividadSin", label: "Código Actividad" },
  { key: "precioCompra", label: "Precio Compra" },
  { key: "margenUtilidad", label: "Margen Utilidad[%]" },
  { key: "precioVenta", label: "Precio Venta" },
  { key: "disponible", label: "Stock" },
  { key: "cantMinInventario", label: "Mínimo Stock" },
  { key: "cantMaxInventario", label: "Máximo Stock" },
  { key: "controlInventario", label: "Ctrl. Inventario" },
  { key: "estado", label: "Estado" },
  { key: "createdAt", label: "Fecha creación" },
  { key: "updatedAt", label: "Fecha actualización" },
];

const searchColumns: ProductColumnKey[] = ["codigo", "nombre", "nombreGenerico", "presentacion", "marca", "categoria", "subcategoria", "codigoBarras"];

// Se dibujan por tandas: con miles de productos, dibujarlos todos traba el equipo.
const pageSize = 100;
const columnStorageKey = "orbix_product_columns_v3";
const columnWidthsStorageKey = productColumnResizeKey;
const allColumnKeys = columnOptions.map((column) => column.key);
const defaultColumnWidths: Partial<Record<ProductColumnKey, number>> = {
  codigo: 100,
  nombre: 220,
  nombreGenerico: 160,
  presentacion: 145,
  marca: 125,
  categoria: 150,
  subcategoria: 150,
  unidadMedida: 125,
  codigoBarras: 150,
  codigoProductoSin: 155,
  productoSin: 220,
  codigoActividadSin: 155,
  precioCompra: 125,
  margenUtilidad: 135,
  precioVenta: 125,
  disponible: 100,
  cantMinInventario: 115,
  cantMaxInventario: 115,
  controlInventario: 135,
  estado: 105,
  createdAt: 135,
  updatedAt: 145,
};
const importHeaderAliases: Record<string, ImportField> = {
  codigo: "codigo",
  codigointerno: "codigo",
  codigodeproducto: "codigo",
  nombre: "nombre",
  nombrecomercial: "nombre",
  nombregenerico: "nombreGenerico",
  presentacion: "presentacion",
  marca: "marca",
  categoria: "categoria",
  subcategoria: "subcategoria",
  unidad: "unidadMedida",
  unidadmedida: "unidadMedida",
  codigobarras: "codigoBarras",
  codigodebarras: "codigoBarras",
  codigoproductosin: "codigoProductoSin",
  codigodeproductosin: "codigoProductoSin",
  codigosin: "codigoProductoSin",
  codigoactividadsin: "codigoActividadSin",
  codigodeactividadsin: "codigoActividadSin",
  preciocompra: "precioCompra",
  preciodecompra: "precioCompra",
  precioventa: "precioVenta",
  preciodeventa: "precioVenta",
  margenutilidad: "margenUtilidad",
  margendeutilidad: "margenUtilidad",
  stockminimo: "cantMinInventario",
  minimostock: "cantMinInventario",
  minstock: "cantMinInventario",
  cantmininventario: "cantMinInventario",
  stockmaximo: "cantMaxInventario",
  maximostock: "cantMaxInventario",
  maxstock: "cantMaxInventario",
  cantmaxinventario: "cantMaxInventario",
  cantidadminimadepedido: "cantMinPedido",
  cantminpedido: "cantMinPedido",
  controlinventario: "controlInventario",
  agranel: "granel",
  perecedero: "perecedero",
  alertadecaducidaddias: "alertaCaducidadDias",
  ubicacion: "ubicacion",
};

function isProductColumnKey(value: unknown): value is ProductColumnKey {
  return columnOptions.some((column) => column.key === value);
}

function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es")
    .replace(/[^a-z0-9]/g, "");
}

function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiters = [",", ";", "\t"];
  let delimiter = ",";
  let highestCount = -1;
  for (const candidate of delimiters) {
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

function parseImportNumber(value: string): number {
  let normalized = value.trim().replace(/[\s\u00a0$]/g, "");
  const comma = normalized.lastIndexOf(",");
  const period = normalized.lastIndexOf(".");
  if (comma >= 0 && period >= 0) {
    normalized = comma > period
      ? normalized.replace(/\./g, "").replace(",", ".")
      : normalized.replace(/,/g, "");
  } else if (comma >= 0) {
    normalized = normalized.replace(",", ".");
  }
  const number = Number(normalized);
  if (!Number.isFinite(number)) throw new Error(`El valor "${value}" no es un número válido.`);
  return number;
}

function parseImportBoolean(value: string): boolean {
  const normalized = normalizeHeader(value);
  if (["si", "true", "1", "yes"].includes(normalized)) return true;
  if (["no", "false", "0"].includes(normalized)) return false;
  throw new Error(`El valor "${value}" debe ser Sí o No.`);
}

function buildImportRows(matrix: string[][]): { rows: Record<string, ImportValue>[]; errors: ImportIssue[] } {
  if (matrix.length < 2) throw new Error("El archivo debe tener una fila de encabezados y al menos un producto.");
  if (matrix.length > 501) throw new Error("La importación admite hasta 500 productos por archivo.");
  const headerIndex = matrix.findIndex((row) => row?.some((cell) => cell.trim()));
  if (headerIndex < 0 || !matrix[headerIndex]) {
    throw new Error("No se encontró la fila de encabezados.");
  }
  const headers = matrix[headerIndex].map((header) => importHeaderAliases[normalizeHeader(header)]);
  const requiredFields: ImportField[] = ["codigo", "nombre", "precioVenta"];
  if (requiredFields.some((field) => !headers.includes(field))) {
    throw new Error("El archivo debe incluir las columnas Código, Nombre comercial y Precio de venta.");
  }

  const rows: Record<string, ImportValue>[] = [];
  const errors: ImportIssue[] = [];
  matrix.slice(headerIndex + 1).forEach((cells, index) => {
    const rowNumber = headerIndex + index + 2;
    if (!cells?.some((cell) => cell.trim())) return;
    if (cells.length > 40) {
      errors.push({ row: rowNumber, reason: "La fila contiene más de 40 columnas." });
      return;
    }
    const row: Record<string, ImportValue> = {};
    try {
      cells.forEach((value, columnIndex) => {
        const field = headers[columnIndex];
        const normalized = value.trim();
        if (!field || !normalized) return;
        if (
          ["precioCompra", "precioVenta", "margenUtilidad", "codigoProductoSin", "cantMinInventario", "cantMaxInventario", "cantMinPedido", "alertaCaducidadDias"].includes(field)
        ) {
          row[field] = parseImportNumber(normalized);
        } else if (["controlInventario", "granel", "perecedero"].includes(field)) {
          row[field] = parseImportBoolean(normalized);
        } else {
          row[field] = normalized;
        }
      });
      if (!row.codigo || !row.nombre || typeof row.precioVenta !== "number") {
        throw new Error("Faltan código, nombre comercial o precio de venta.");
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

export function ProductsTable({
  products,
  categories,
  subcategories,
  brands,
  sinCodes,
  viewBar,
  canCreate,
  canEdit,
  canDeactivate,
  initialEditProductId,
}: {
  products: Product[];
  categories: CatalogOption[];
  subcategories: Subcategory[];
  brands: CatalogOption[];
  sinCodes: Array<{ codigo: number; descripcion: string }>;
  viewBar: { current: string; value: string; options: Array<{ value: string; label: string }> } | null;
  canCreate: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
  initialEditProductId?: number;
}) {
  const router = useRouter();
  const touchLayout = useTouchLayout();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const gb = (name: string) => (touchLayout === "desktop" ? "" : ` ${name}`);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(pageSize);
  const [secondQuery, setSecondQuery] = useState("");
  const [searchColumn, setSearchColumn] = useState<"all" | ProductColumnKey>("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [subcategoryFilter, setSubcategoryFilter] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [visibleColumns, setVisibleColumns] = useState<ProductColumnKey[]>(allColumnKeys);
  const [draftColumns, setDraftColumns] = useState<ProductColumnKey[]>(allColumnKeys);
  const [columnWidths, setColumnWidths] = useState<Partial<Record<ProductColumnKey, number>>>({});
  const [columnWidthsLoaded, setColumnWidthsLoaded] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [actionError, setActionError] = useState("");
  const [printCatalog, setPrintCatalog] = useState(false);
  const [creating, setCreating] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const columnsMenuRef = useRef<HTMLDetailsElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const columnResizeRef = useRef<{ key: ProductColumnKey; startX: number; startWidth: number } | null>(null);
  const [importing, setImporting] = useState(false);
  const [importReport, setImportReport] = useState<ImportReport | null>(null);
  const availableInitialEditProductId =
    initialEditProductId && products.some((product) => product.id === initialEditProductId)
      ? initialEditProductId
      : null;
  const [sort, setSort] = useState<{
    column: ProductColumnKey;
    direction: "asc" | "desc";
  } | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<number | null>(
    () => availableInitialEditProductId,
  );
  const [editingProductId, setEditingProductId] = useState<number | null>(
    () => (canEdit ? availableInitialEditProductId : null),
  );
  const initialEditUrlCleared = useRef(false);
  const productContextMenu = useRowContextMenu<Product>((product) => [
    ...(canEdit
      ? [{
          label: "Editar producto",
          icon: <Pencil size={14} />,
          onSelect: () => {
            setSelectedProductId(product.id);
            setEditingProductId(product.id);
          },
        }]
      : []),
    {
      label: "Ver detalles",
      icon: <Eye size={14} />,
      onSelect: () => toast("Funcionalidad de ver detalles próximamente disponible", "info"),
    },
  ]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(columnStorageKey);
      if (saved !== null) {
        const parsed: unknown = JSON.parse(saved);
        if (!Array.isArray(parsed)) throw new Error("Formato de columnas inválido.");
        const savedColumns = parsed.filter(isProductColumnKey);
        if (savedColumns.length > 0) {
          // Restore browser-only preferences after server rendering.
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setVisibleColumns(savedColumns);
          setDraftColumns(savedColumns);
        }
      }
    } catch {
      setActionError("No se pudieron cargar las columnas guardadas en este navegador.");
    }
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(columnWidthsStorageKey);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("Formato de anchos inválido.");
        }
        const savedWidths = Object.fromEntries(
          Object.entries(parsed).filter(
            ([key, width]) =>
              isProductColumnKey(key) &&
              typeof width === "number" &&
              Number.isFinite(width) &&
              width >= 48 &&
              width <= 800,
          ),
        ) as Partial<Record<ProductColumnKey, number>>;
        // Restore browser-only preferences after server rendering.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setColumnWidths(savedWidths);
      }
    } catch {
      setActionError("No se pudieron cargar los anchos de columna guardados en este navegador.");
    } finally {
      setColumnWidthsLoaded(true);
    }
    // Los anchos del servidor mandan, como en CHAVIX.
    void loadColumnWidths(productColumnResizeKey).then((saved) => {
      if (saved) setColumnWidths(Object.fromEntries(Object.entries(saved).filter(([key]) => isProductColumnKey(key))));
    });
  }, []);

  // Se envía al servidor cuando el usuario deja de arrastrar.
  const serverWidthsTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!printCatalog) return;
    const handleAfterPrint = () => setPrintCatalog(false);
    window.addEventListener("afterprint", handleAfterPrint);
    const frame = window.requestAnimationFrame(() => void printPage("letter", true).then(() => { if (desktopApi()) handleAfterPrint(); }));
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", handleAfterPrint);
    };
  }, [printCatalog]);

  function setProductColumnWidth(key: ProductColumnKey, width: number) {
    const nextWidths = { ...columnWidths, [key]: width };
    setColumnWidths(nextWidths);
    if (!columnWidthsLoaded) return;
    try {
      localStorage.setItem(columnWidthsStorageKey, JSON.stringify(nextWidths));
    } catch {
      setActionError("No se pudieron guardar los anchos de columna en este navegador.");
    }
    window.clearTimeout(serverWidthsTimer.current);
    serverWidthsTimer.current = window.setTimeout(() => void saveColumnWidths(productColumnResizeKey, nextWidths as Record<string, number>), 600);
  }

  const effectiveColumns = visibleColumns.length ? visibleColumns : [columnOptions[0].key];
  const effectiveColumnWidths = effectiveColumns.map(
    (key) => columnWidths[key] ?? defaultColumnWidths[key] ?? 130,
  );
  const productsTableWidth = Math.max(100, effectiveColumnWidths.reduce((sum, width) => sum + width, 0));

  function resizeProductColumn(event: PointerEvent<HTMLSpanElement>, key: ProductColumnKey, index: number) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    columnResizeRef.current = {
      key,
      startX: event.clientX,
      startWidth: effectiveColumnWidths[index],
    };
  }

  function moveProductColumnResize(event: PointerEvent<HTMLSpanElement>) {
    const active = columnResizeRef.current;
    if (!active) return;
    const width = Math.max(48, Math.min(800, active.startWidth + event.clientX - active.startX));
    setProductColumnWidth(active.key, width);
  }

  function finishProductColumnResize() {
    columnResizeRef.current = null;
  }

  const filteredProducts = useMemo(() => {
    const matches = (product: Product, text: string, columns: ProductColumnKey[]) => {
      const term = text.trim().toLocaleLowerCase("es");
      return !term || columns.some((column) => productColumnText(product, column).toLocaleLowerCase("es").includes(term));
    };
    const everyColumn = columnOptions.map((column) => column.key);
    const filtered = products.filter((product) =>
      (!categoryFilter || String(product.subcategoria?.idCategoria ?? "") === categoryFilter) &&
      (!subcategoryFilter || String(product.idSubcategoria ?? "") === subcategoryFilter) &&
      (!brandFilter || String(product.idMarca ?? "") === brandFilter) &&
      matches(product, query, searchColumn === "all" || touchLayout === "mobile" ? searchColumns : [searchColumn]) &&
      matches(product, secondQuery, everyColumn),
    );

    if (!sort) return filtered;
    return filtered.sort((left, right) => {
      const leftValue = productColumnValue(left, sort.column);
      const rightValue = productColumnValue(right, sort.column);
      const comparison =
        typeof leftValue === "number" && typeof rightValue === "number"
          ? leftValue - rightValue
          : String(leftValue ?? "").localeCompare(String(rightValue ?? ""), "es", {
              numeric: true,
              sensitivity: "base",
            });
      return sort.direction === "asc" ? comparison : -comparison;
    });
  }, [products, query, secondQuery, searchColumn, categoryFilter, subcategoryFilter, brandFilter, sort, touchLayout]);

  const visibleProducts = filteredProducts.slice(0, shown);
  const remaining = filteredProducts.length - visibleProducts.length;
  const moreButton = (
    <button type="button" onClick={() => setShown((count) => count + pageSize)} className="h-9 rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50">
      Ver más (quedan {remaining})
    </button>
  );

  const selectedProduct =
    filteredProducts.find((product) => product.id === selectedProductId) ?? null;

  useEffect(() => {
    if (
      initialEditUrlCleared.current ||
      !initialEditProductId ||
      !products.some((product) => product.id === initialEditProductId)
    ) return;
    initialEditUrlCleared.current = true;
    window.history.replaceState(null, "", "/productos");
  }, [initialEditProductId, products]);
  function applyColumns() {
    if (!draftColumns.length) {
      toast("Selecciona al menos una columna para mostrar.", "warning");
      return;
    }
    const ordered = allColumnKeys.filter((key) => draftColumns.includes(key));
    setVisibleColumns(ordered);
    if (columnsMenuRef.current) columnsMenuRef.current.open = false;
    try {
      localStorage.setItem(columnStorageKey, JSON.stringify(ordered));
    } catch {
      setActionError("No se pudieron guardar las columnas en este navegador.");
    }
  }

  function toggleSort(column: ProductColumnKey) {
    setSort((current) =>
      current?.column === column
        ? { column, direction: current.direction === "asc" ? "desc" : "asc" }
        : { column, direction: "asc" },
    );
  }

  // Las columnas de exportación son fijas, como en CHAVIX.
  async function exportXlsx() {
    setActionError("");
    try {
      const columns: Array<[string, (product: Product) => string | number]> = [
        ["Código", (product) => product.codigo ?? ""],
        ["Nombre Comercial", (product) => product.nombre],
        ["Nombre Genérico", (product) => product.nombreGenerico ?? ""],
        ["Marca", (product) => product.marca?.nombre ?? ""],
        ["Categoría", (product) => product.subcategoria?.categoria.nombre ?? ""],
        ["Subcategoría", (product) => product.subcategoria?.nombre ?? ""],
        ["Precio Compra", (product) => product.precioCompra],
        ["Precio Venta", (product) => product.precioVenta],
        ["Stock Mínimo", (product) => product.cantMinInventario ?? ""],
        ["Código Barras", (product) => product.codigoBarras ?? ""],
        ["Unidad de Medida", (product) => product.unidadMedida?.nombre ?? ""],
      ];
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "ORBIX";
      const worksheet = workbook.addWorksheet("Productos");
      worksheet.addRows([
        columns.map(([header]) => header),
        ...filteredProducts.map((product) => columns.map(([, value]) => value(product))),
      ]);
      worksheet.getRow(1).font = { bold: true };
      worksheet.columns = columns.map(([header]) => ({ width: Math.max(header.length + 3, 14) }));

      const buffer = await workbook.xlsx.writeBuffer();
      const file = new Blob([new Uint8Array(buffer)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `productos_${new Date().toISOString().slice(0, 10)}.xlsx`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "No se pudo exportar el archivo XLSX.");
    }
  }

  async function importProducts(file: File) {
    setActionError("");
    setImportReport(null);
    if (file.size > 5 * 1024 * 1024) {
      setActionError("El archivo supera el límite de 5 MB.");
      return;
    }

    setImporting(true);
    try {
      let matrix: string[][];
      if (file.name.toLocaleLowerCase("es").endsWith(".csv")) {
        matrix = parseCsv(await file.text());
      } else if (file.name.toLocaleLowerCase("es").endsWith(".xlsx")) {
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(await file.arrayBuffer());
        const worksheet = workbook.worksheets[0];
        if (!worksheet) throw new Error("El archivo no contiene una hoja de cálculo.");
        if (worksheet.rowCount > 501 || worksheet.columnCount > 40) {
          throw new Error("El archivo admite hasta 500 productos y 40 columnas.");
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

      const parsed = buildImportRows(matrix);
      if (!parsed.rows.length) {
        setImportReport({
          created: 0,
          skipped: parsed.errors.length,
          errors: parsed.errors.slice(0, 100),
          additionalErrors: Math.max(0, parsed.errors.length - 100),
          concurrentDuplicates: 0,
        });
        return;
      }

      const response = await fetch("/api/productos/importar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: parsed.rows }),
      });
      const result = (await response.json()) as {
        error?: string;
        created?: number;
        skipped?: number;
        errors?: ImportIssue[];
        additionalErrors?: number;
        concurrentDuplicates?: number;
      };
      if (!response.ok || typeof result.created !== "number" || typeof result.skipped !== "number") {
        throw new Error(result.error || "No se pudo importar el archivo.");
      }

      const serverErrors = Array.isArray(result.errors) ? result.errors : [];
      const allErrors = [...parsed.errors, ...serverErrors];
      setImportReport({
        created: result.created,
        skipped: parsed.errors.length + result.skipped,
        errors: allErrors.slice(0, 100),
        additionalErrors:
          (typeof result.additionalErrors === "number" ? result.additionalErrors : 0) +
          Math.max(0, allErrors.length - 100),
        concurrentDuplicates: result.concurrentDuplicates ?? 0,
      });
      if (result.created > 0) router.refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "No se pudo importar el archivo.");
    } finally {
      setImporting(false);
    }
  }

  function editSelected() {
    if (!selectedProduct) {
      toast("Selecciona primero un producto haciendo clic en una fila.", "warning");
      return;
    }
    setEditingProductId(selectedProduct.id);
  }

  async function toggleSelectedProductStatus() {
    if (!canDeactivate) return;
    if (!selectedProduct) {
      toast("Selecciona un producto primero haciendo clic en una fila.", "warning");
      return;
    }
    const active = selectedProduct.estado === "ACTIVO";
    const accepted = await confirmDialog(
      `Producto: "${selectedProduct.nombre}"\nEstado actual: ${selectedProduct.estado}\n\n¿Deseas ${active ? "INACTIVAR" : "ACTIVAR"} este producto?`,
    );
    if (!accepted) return;

    setActionError("");
    setDeactivating(true);
    try {
      const response = await fetch("/api/productos/estado", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: selectedProduct.id }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo actualizar el estado del producto.");
      toast(`Producto ${active ? "inactivado" : "activado"} correctamente`, "success");
      router.refresh();
    } catch (deactivateError) {
      toast(deactivateError instanceof Error ? deactivateError.message : "No se pudo actualizar el estado del producto.", "error");
    } finally {
      setDeactivating(false);
    }
  }

  const menuItems: MenuItem[] = [
    ...(canEdit
      ? [{
          label: "Asignar código de impuestos",
          icon: <Tags size={14} />,
          onSelect: () => setAssigning(true),
        }]
      : []),
    {
      label: "Exportar",
      icon: <Download size={14} />,
      children: [
        { label: "Excel (XLSX)", icon: <FileSpreadsheet size={14} />, onSelect: () => void exportXlsx() },
        { label: "PDF", icon: <FileText size={14} />, onSelect: () => setPrintCatalog(true) },
      ],
    },
    ...(canCreate
      ? [{
          label: "Importar",
          icon: <FileUp size={14} />,
          children: [{ label: "Excel", icon: <FileSpreadsheet size={14} />, onSelect: () => importInputRef.current?.click() }],
        }]
      : []),
    {
      label: "Otras actualizaciones",
      icon: <Wrench size={14} />,
      onSelect: () => toast('Funcionalidad de "Otras actualizaciones" disponible próximamente.\n\nAquí podrás actualizar precios masivos, estados y otros campos de productos.', "info"),
    },
    { label: "Actualizar", icon: <RefreshCw size={14} />, hint: "F5", onSelect: () => router.refresh() },
  ];

  return (
    <section className="products-workspace flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
      {viewBar && (
        <div className={`flex shrink-0 items-center gap-2 border-b border-slate-200 px-3.5 py-1.5 text-xs text-slate-600 ${viewBar.value ? "bg-amber-50" : "bg-white"}`}>
          <label className="flex items-center gap-2 font-semibold">
            Ver datos de:
            <select
              value={viewBar.value}
              onChange={(event) => router.push(event.target.value ? `/productos?filtro_sucursal=${event.target.value}` : "/productos")}
              className="h-7 min-w-[210px] rounded-md border border-slate-300 bg-white px-2 text-xs font-normal"
            >
              <option value="">{viewBar.current}</option>
              {viewBar.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          {viewBar.value && (
            <span className="ml-auto rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] text-amber-800">
              Solo lectura · lo que registres se guarda en {viewBar.current}
            </span>
          )}
        </div>
      )}
      {touchLayout === "mobile" && (
        <button type="button" className="gb-filters-toggle" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}>
          <Search size={16} aria-hidden="true" /> Filtros{brandFilter || categoryFilter || subcategoryFilter ? " (activos)" : ""}
        </button>
      )}
      <div className="products-filter-panel shrink-0 space-y-2 border-b border-slate-200 bg-white px-3.5 py-2.5">
        <div className={`flex flex-wrap items-end gap-2${gb("gb-filter-row")}${filtersOpen ? " gb-open" : ""}`}>
          <div className={`w-52${gb("gb-filter-field")}`}>
            <Filter label="Marca">
              <select value={brandFilter} onChange={(event) => setBrandFilter(event.target.value)}>
                <option value="">Todos</option>
                {brands.filter((brand) => brand.estado === "ACTIVO").map((brand) => <option key={brand.id} value={brand.id}>{brand.nombre}</option>)}
              </select>
            </Filter>
          </div>
          <div className={`w-52${gb("gb-filter-field")}`}>
            <Filter label="Categoría">
              <select
                value={categoryFilter}
                onChange={(event) => {
                  setCategoryFilter(event.target.value);
                  setSubcategoryFilter("");
                }}
              >
                <option value="">Todos</option>
                {categories.filter((category) => category.estado === "ACTIVO").map((category) => <option key={category.id} value={category.id}>{category.nombre}</option>)}
              </select>
            </Filter>
          </div>
          <div className={`w-52${gb("gb-filter-field")}`}>
            <Filter label="Sub Categoría">
              <select value={subcategoryFilter} onChange={(event) => setSubcategoryFilter(event.target.value)}>
                <option value="">Todos</option>
                {subcategories
                  .filter((subcategory) => subcategory.estado === "ACTIVO" && (!categoryFilter || String(subcategory.categoria.id) === categoryFilter))
                  .map((subcategory) => <option key={subcategory.id} value={subcategory.id}>{subcategory.nombre}</option>)}
              </select>
            </Filter>
          </div>
          <ActionsMenu label="Más opciones del catálogo" items={menuItems} />
          <button type="button" onClick={() => router.refresh()} className="ml-auto inline-flex h-[31px] items-center gap-1.5 rounded-lg bg-[var(--orbix-brand)] px-4 text-xs font-semibold text-white">
            <Search size={14} /> Buscar
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".xlsx,.csv"
            className="hidden"
            aria-label="Importar productos desde Excel"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importProducts(file);
            }}
          />
        </div>

        <div className={`flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2${gb("gb-search-row")}`}>
          <span className="text-[11px] font-semibold text-slate-500">
            Selecciona la columna que deseas buscar
          </span>
          {touchLayout !== "mobile" && (
            <select
              aria-label="Columna para buscar"
              value={searchColumn}
              onChange={(event) => {
                const value = event.target.value;
                setSearchColumn(isProductColumnKey(value) ? value : "all");
              }}
              className="h-8 max-w-[190px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-[var(--orbix-brand)] focus:outline-none"
            >
              <option value="all">— Todos —</option>
              {searchColumns.map((key) => <option key={key} value={key}>{columnOptions.find((column) => column.key === key)?.label}</option>)}
            </select>
          )}
          <div className="flex h-8 min-w-[180px] flex-1 items-center gap-2 rounded-lg border border-slate-200 px-2.5 focus-within:border-[var(--orbix-brand)]">
            <Search size={14} className="shrink-0 text-slate-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar..."
              aria-label="Buscar productos"
              className="min-w-0 flex-1 text-xs text-slate-700 outline-none placeholder:text-slate-400"
            />
          </div>
          <input
            value={secondQuery}
            onChange={(event) => setSecondQuery(event.target.value)}
            placeholder="Buscar otro..."
            aria-label="Buscar otro término"
            className="h-8 min-w-[140px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-700 outline-none placeholder:text-slate-400 focus:border-[var(--orbix-brand)]"
          />
          <details ref={columnsMenuRef} className={`relative${gb("gb-columns-menu")}`}>
            <summary aria-label="Seleccionar columnas" title="Seleccionar columnas" className="flex h-8 cursor-pointer list-none items-center rounded-lg border border-slate-200 px-2.5 text-slate-700 hover:bg-slate-50">
              <Columns3 size={15} />
            </summary>
            <div className="absolute right-0 z-30 mt-1 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
              <p className="mb-2 border-b border-slate-100 pb-2 text-xs font-bold text-slate-700">Seleccionar columnas</p>
              <div className="max-h-64 space-y-1 overflow-y-auto">
                {columnOptions.map((column) => (
                  <label key={column.key} className="flex items-center gap-2 rounded px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={draftColumns.includes(column.key)}
                      onChange={(event) =>
                        setDraftColumns((current) =>
                          event.target.checked
                            ? [...current, column.key]
                            : current.filter((key) => key !== column.key),
                        )
                      }
                      className="size-4 accent-[var(--orbix-brand)]"
                    />
                    {column.label}
                  </label>
                ))}
              </div>
              <div className="mt-2 flex justify-between gap-2 border-t border-slate-100 pt-2">
                <div className="flex gap-2">
                  <button type="button" onClick={() => setDraftColumns(allColumnKeys)} className="text-[11px] font-semibold text-slate-600 hover:text-slate-900">Todas</button>
                  <button type="button" onClick={() => setDraftColumns([])} className="text-[11px] font-semibold text-slate-600 hover:text-slate-900">Ninguna</button>
                </div>
                <button type="button" onClick={applyColumns} className="rounded-md bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800">Aplicar</button>
              </div>
            </div>
          </details>
        </div>
        {actionError && <p role="alert" className="text-xs text-rose-700">{actionError}</p>}
        {importing && <p role="status" className="text-xs text-slate-600">Importando…</p>}
        {importReport && (
          <div role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
            <p>
              Importación terminada: {importReport.created} creados, {importReport.skipped} omitidos.
              {importReport.concurrentDuplicates > 0
                ? ` ${importReport.concurrentDuplicates} duplicado(s) detectado(s) durante la importación.`
                : ""}
            </p>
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
          </div>
        )}
      </div>

      {touchLayout === "mobile" ? (
        <ul className="gb-cards" aria-label="Productos">
          {visibleProducts.map((product) => (
            <li key={product.id} className="gb-card" data-selected={selectedProductId === product.id}>
              <button type="button" className="gb-card-main" onClick={() => setSelectedProductId(product.id)}>
                <strong>{product.nombre}</strong>
                <span>{product.codigo ? `Cód. ${product.codigo}` : "Sin código"}{product.marca ? ` · ${product.marca.nombre}` : ""}</span>
                <span className="gb-card-meta">
                  <b>Bs {product.precioVenta.toFixed(2)}</b>
                  {product.controlInventario && <span>Stock: {product.disponible}</span>}
                  <em data-status={product.estado}>{product.estado}</em>
                </span>
              </button>
              <button
                type="button"
                className="gb-card-more"
                aria-label={`Acciones de ${product.nombre}`}
                onClick={(event) => {
                  setSelectedProductId(product.id);
                  productContextMenu.openContextMenu(event, product);
                }}
              >
                <MoreVertical size={20} aria-hidden="true" />
              </button>
            </li>
          ))}
          {remaining > 0 && <li className="flex justify-center py-2">{moreButton}</li>}
          {!filteredProducts.length && (
            <li className="gb-empty">{products.length ? "No hay productos que coincidan con los filtros o la búsqueda." : "No hay productos registrados en esta sucursal."}</li>
          )}
        </ul>
      ) : (
      <div className="products-grid-scroll min-h-0 flex-1 overflow-auto bg-white">
        <table
          className="spreadsheet-grid w-full border-collapse text-xs"
          style={{ width: productsTableWidth, minWidth: "100%", tableLayout: "fixed" }}
        >
          <colgroup>
            {effectiveColumns.map((key, index) => (
              <col key={key} style={{ width: effectiveColumnWidths[index] }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-10 uppercase tracking-wide text-white">
            <tr>
              {effectiveColumns.map((key, index) => {
                const column = columnOptions.find((option) => option.key === key);
                if (!column) return null;
                return (
                  <th key={key} className="relative px-2 py-1.5 font-bold">
                    <div className="flex min-w-0 items-center justify-center">
                      <button type="button" onClick={() => toggleSort(key)} className="inline-flex min-w-0 items-center justify-center gap-1 text-center hover:text-white/80">
                        <span className="truncate">{column.label}</span>
                        {sort?.column === key ? (sort.direction === "asc" ? "↑" : "↓") : null}
                      </button>
                    </div>
                    <span
                      role="separator"
                      aria-label={`Cambiar ancho de ${column.label}`}
                      aria-orientation="vertical"
                      tabIndex={0}
                      onPointerDown={(event) => resizeProductColumn(event, key, index)}
                      onPointerMove={moveProductColumnResize}
                      onPointerUp={finishProductColumnResize}
                      onPointerCancel={finishProductColumnResize}
                      onKeyDown={(event) => {
                        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                        event.preventDefault();
                        const change = event.key === "ArrowRight" ? 16 : -16;
                        setProductColumnWidth(
                          key,
                          Math.max(48, Math.min(800, effectiveColumnWidths[index] + change)),
                        );
                      }}
                      className="absolute -right-0.5 top-0 z-10 h-full w-1 cursor-col-resize touch-none bg-transparent hover:bg-white/60 focus:bg-white/60 focus:outline-none"
                    />
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {visibleProducts.map((product) => (
              <ProductRow
                key={product.id}
                product={product}
                visibleColumns={effectiveColumns}
                selected={selectedProductId === product.id}
                onSelect={() => setSelectedProductId(product.id)}
                onContextMenu={(event) => {
                  setSelectedProductId(product.id);
                  productContextMenu.openContextMenu(event, product);
                }}
              />
            ))}
            {!filteredProducts.length && (
              <tr>
                <td colSpan={effectiveColumns.length} className="px-4 py-10 text-center text-sm text-slate-500">
                  {products.length ? "No hay productos que coincidan con los filtros o la búsqueda." : "No hay productos registrados en esta sucursal."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {remaining > 0 && <div className="sticky left-0 flex justify-center border-t border-slate-200 py-2">{moreButton}</div>}
      </div>
      )}

      <div className={`z-20 flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-3.5 py-2.5${gb("gb-actions")}`}>
        {canCreate && (
          <button type="button" onClick={() => setCreating(true)} className={`inline-flex h-9 items-center gap-2 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800${gb("gb-add-inline")}`}>
            <Plus size={14} /> Agregar nuevo
          </button>
        )}
        {canEdit && (
          <button type="button" onClick={editSelected} className="inline-flex h-9 items-center gap-2 rounded-md bg-[var(--orbix-brand)] px-4 text-xs font-semibold text-white hover:bg-[var(--orbix-brand-dark)]">
            <Pencil size={14} /> Editar
          </button>
        )}
        {canDeactivate && (
          <button type="button" disabled={deactivating} onClick={() => void toggleSelectedProductStatus()} className="inline-flex h-9 items-center gap-2 rounded-md bg-orange-600 px-4 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
            <ToggleLeft size={15} /> {deactivating ? "Guardando…" : "Inactivar / Activar"}
          </button>
        )}
      </div>
      {touchLayout === "mobile" && canCreate && (
        <button type="button" className="orbix-fab" onClick={() => setCreating(true)}><Plus size={20} aria-hidden="true" /> Agregar nuevo</button>
      )}
      {printCatalog && (
        <div className="products-print-document">
          <h1>Catálogo de Productos</h1>
          <p>Generado: {new Date().toLocaleString("es-BO")} — {filteredProducts.length} producto(s)</p>
          <table>
            <thead>
              <tr>{["Código", "Nombre Comercial", "Nombre Genérico", "Marca", "Precio Compra", "Precio Venta"].map((header) => <th key={header}>{header}</th>)}</tr>
            </thead>
            <tbody>
              {filteredProducts.map((product) => (
                <tr key={product.id}>
                  {(["codigo", "nombre", "nombreGenerico", "marca", "precioCompra", "precioVenta"] as const).map((key) => <td key={key}>{productColumnText(product, key)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <style>{`
        .products-print-document { display: none; }
        @media print {
          @page { size: landscape; margin: 10mm; }
          body * { visibility: hidden !important; }
          .products-print-document, .products-print-document * { visibility: visible !important; }
          .products-print-document {
            display: block !important;
            position: absolute;
            inset: 0;
            width: 100%;
            color: #25313b;
            font: 10px Arial, sans-serif;
          }
          .products-print-document h1 { margin: 0 0 5px; font-size: 18px; }
          .products-print-document p { margin: 0 0 10px; color: #64748b; }
          .products-print-document table { width: 100%; border-collapse: collapse; }
          .products-print-document th, .products-print-document td {
            border: 1px solid #cbd5e1;
            padding: 4px;
            text-align: left;
            vertical-align: top;
          }
          .products-print-document th {
            background: var(--orbix-brand);
            color: white;
            text-transform: uppercase;
          }
          .products-print-document tr:nth-child(even) { background: color-mix(in srgb, var(--orbix-brand) 3%, white); }
        }
      `}</style>
      {productContextMenu.contextMenu}
      {creating && <ProductForm onClose={() => setCreating(false)} onSaved={() => router.refresh()} />}
      {editingProductId !== null && (
        <ProductForm productId={editingProductId} onClose={() => setEditingProductId(null)} onSaved={() => router.refresh()} />
      )}
      {assigning && (
        <SinCodeDialog
          codes={sinCodes}
          productId={selectedProduct?.id ?? null}
          onClose={() => setAssigning(false)}
          onAssigned={() => router.refresh()}
        />
      )}
    </section>
  );
}

function SinCodeDialog({
  codes,
  productId,
  onClose,
  onAssigned,
}: {
  codes: Array<{ codigo: number; descripcion: string }>;
  productId: number | null;
  onClose: () => void;
  onAssigned: () => void;
}) {
  const [search, setSearch] = useState("");
  const [code, setCode] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const term = search.trim().toLocaleLowerCase("es");
  const matches = codes
    .filter((item) => `${item.codigo} ${item.descripcion}`.toLocaleLowerCase("es").includes(term))
    .slice(0, 200);
  const selected = codes.find((item) => item.codigo === code);

  async function assign() {
    if (code === null) {
      toast("Selecciona un código del catálogo primero.", "warning");
      return;
    }
    if (productId === null) {
      toast("Selecciona uno o más productos en la tabla de productos y luego abre esta opción.", "warning");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/productos/codigo-sin", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, codigoProductoSin: code }),
      });
      const result = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) throw new Error(result.error || "Error al asignar el código.");
      toast(result.message ?? "Código de impuestos asignado correctamente.", "success");
      onAssigned();
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Error al asignar el código.", "error");
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sin-code-title"
      onKeyDown={(event) => { if (event.key === "Escape") onClose(); }}
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
      className="orbix-modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3"
    >
      <section className="orbix-modal orbix-modal-scroll flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl bg-white p-5 shadow-2xl">
        <h2 id="sin-code-title" className="text-base font-bold text-slate-900">Catálogo de Productos/Servicios SIN</h2>
        <p className="mt-1 text-xs text-slate-500">Selecciona un código para asignarlo a los productos seleccionados en la tabla.</p>
        <input autoFocus value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar código o descripción..." className="mt-3 h-9 rounded-lg border border-slate-300 px-3 text-sm" />
        <ul className="mt-2 min-h-40 flex-1 overflow-y-auto rounded-lg border border-slate-200">
          {matches.map((item) => (
            <li key={item.codigo}>
              <button type="button" aria-pressed={code === item.codigo} onClick={() => setCode(item.codigo)} className={`block w-full px-3 py-1.5 text-left text-xs ${code === item.codigo ? "bg-[var(--orbix-brand-soft)]" : "hover:bg-slate-50"}`}>
                <strong>{item.codigo}</strong> — {item.descripcion}
              </button>
            </li>
          ))}
          {!matches.length && <li className="px-3 py-3 text-xs text-slate-500">Sin resultados</li>}
        </ul>
        <p className="mt-2 text-xs text-slate-600">{selected ? `${selected.codigo} — ${selected.descripcion}` : "Ningún código seleccionado"}</p>
        <div className="orbix-modal-actions mt-3 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-9 rounded-md border border-slate-300 px-4 text-sm font-semibold text-slate-700">Cancelar</button>
          <button type="button" disabled={saving} onClick={() => void assign()} className="h-9 rounded-md bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white disabled:opacity-50">Asignar</button>
        </div>
      </section>
    </div>
  );
}

function Filter({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="min-w-0">
      <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-[0.3px] text-slate-500">
        {label}:
      </span>
      <span className="block [&>select]:h-[31px] [&>select]:w-full [&>select]:rounded-lg [&>select]:border [&>select]:border-slate-200 [&>select]:bg-white [&>select]:px-2.5 [&>select]:text-xs [&>select]:text-slate-700 [&>select]:focus:border-[var(--orbix-brand)] [&>select]:focus:outline-none">
        {children}
      </span>
    </label>
  );
}
