"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ExcelJS from "exceljs";
import { Columns3, Download, Eye, FileSpreadsheet, FileUp, Menu, Pencil, Printer, RefreshCw, Search, ToggleLeft } from "lucide-react";
import { ModalDialog } from "@/components/modal-dialog";
import { ProductDetailsDialog } from "@/components/product-details-dialog";
import { useRowContextMenu } from "@/components/row-context-menu";
import { ProductCreator } from "./product-creator";
import { ProductRow, type ProductColumnKey } from "./product-row";

type Subcategory = {
  id: number;
  nombre: string;
  estado: string;
  categoria: { id: number; nombre: string; estado: string };
};
type CatalogOption = { id: number; nombre: string; estado: string; abreviatura?: string | null };
type CategoryOption = { id: number; nombre: string; estado: string };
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
type Product = {
  id: number;
  codigo: string | null;
  codigoBarras: string | null;
  nombre: string;
  nombreGenerico: string | null;
  presentacion: string | null;
  alertaCaducidadDias: number | null;
  ubicacion: string | null;
  precioCompra: number;
  precioVenta: number;
  margenUtilidad: number | null;
  codigoProductoSin: number | null;
  codigoActividadSin: string | null;
  cantMinInventario: number | null;
  cantMaxInventario: number | null;
  cantMinPedido: number | null;
  idSubcategoria: number | null;
  idMarca: number | null;
  idUnidadMedida: number | null;
  estado: string;
  createdAt: string;
  updatedAt: string;
  granel: boolean;
  perecedero: boolean;
  controlInventario: boolean;
  disponible: number;
  subcategoria: { nombre: string; categoria: { nombre: string } } | null;
  marca: { nombre: string } | null;
  unidadMedida: { nombre: string; abreviatura: string | null } | null;
};

const productMoney = new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" });

const columnOptions: Array<{ key: ProductColumnKey; label: string }> = [
  { key: "codigo", label: "Código" },
  { key: "nombre", label: "Nombre comercial" },
  { key: "nombreGenerico", label: "Nombre genérico" },
  { key: "presentacion", label: "Presentación" },
  { key: "marca", label: "Marca" },
  { key: "categoria", label: "Categoría" },
  { key: "subcategoria", label: "Sub categoría" },
  { key: "unidadMedida", label: "Unidad de medida" },
  { key: "codigoBarras", label: "Código de barras" },
  { key: "codigoProductoSin", label: "Código de producto SIN" },
  { key: "codigoActividadSin", label: "Código de actividad SIN" },
  { key: "precioCompra", label: "Precio de compra" },
  { key: "margenUtilidad", label: "Margen de utilidad (%)" },
  { key: "precioVenta", label: "Precio de venta" },
  { key: "disponible", label: "Stock" },
  { key: "cantMinInventario", label: "Mínimo stock" },
  { key: "cantMaxInventario", label: "Máximo stock" },
  { key: "cantMinPedido", label: "Cantidad mínima de pedido" },
  { key: "controlInventario", label: "Control inventario" },
  { key: "estado", label: "Estado" },
  { key: "createdAt", label: "Fecha creación" },
  { key: "updatedAt", label: "Fecha actualización" },
  { key: "alertaCaducidadDias", label: "Alerta de caducidad (días)" },
  { key: "ubicacion", label: "Ubicación" },
  { key: "granel", label: "A granel" },
  { key: "perecedero", label: "Perecedero" },
];

const columnStorageKey = "orbix_product_columns_v2";
const columnWidthsStorageKey = "orbix_product_column_widths_v1";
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
  codigoActividadSin: 155,
  precioCompra: 125,
  margenUtilidad: 135,
  precioVenta: 125,
  disponible: 100,
  cantMinInventario: 115,
  cantMaxInventario: 115,
  cantMinPedido: 130,
  controlInventario: 135,
  estado: 105,
  createdAt: 135,
  updatedAt: 145,
  alertaCaducidadDias: 150,
  ubicacion: 150,
  granel: 100,
  perecedero: 110,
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

function getColumnValue(product: Product, column: ProductColumnKey): string | number | null {
  switch (column) {
    case "codigo":
      return product.codigo;
    case "nombre":
      return product.nombre;
    case "nombreGenerico":
      return product.nombreGenerico;
    case "presentacion":
      return product.presentacion;
    case "marca":
      return product.marca?.nombre ?? null;
    case "subcategoria":
      return product.subcategoria?.nombre ?? null;
    case "unidadMedida":
      return product.unidadMedida?.abreviatura || product.unidadMedida?.nombre || null;
    case "alertaCaducidadDias":
      return product.alertaCaducidadDias;
    case "ubicacion":
      return product.ubicacion;
    case "categoria":
      return product.subcategoria?.categoria.nombre ?? null;
    case "codigoBarras":
      return product.codigoBarras;
    case "codigoProductoSin":
      return product.codigoProductoSin;
    case "codigoActividadSin":
      return product.codigoActividadSin;
    case "precioCompra":
      return product.precioCompra;
    case "margenUtilidad":
      return product.margenUtilidad ??
        (product.precioCompra > 0
          ? ((product.precioVenta - product.precioCompra) / product.precioCompra) * 100
          : null);
    case "disponible":
      return product.controlInventario ? product.disponible : null;
    case "precioVenta":
      return product.precioVenta;
    case "cantMinInventario":
      return product.cantMinInventario;
    case "cantMaxInventario":
      return product.cantMaxInventario;
    case "cantMinPedido":
      return product.cantMinPedido;
    case "controlInventario":
      return product.controlInventario ? "Sí" : "No";
    case "estado":
      return product.estado;
    case "createdAt":
      return product.createdAt;
    case "updatedAt":
      return product.updatedAt;
    case "granel":
      return product.granel ? "Sí" : "No";
    case "perecedero":
      return product.perecedero ? "Sí" : "No";
  }
}

export function ProductsTable({
  products,
  categories,
  subcategories,
  brands,
  units,
  canCreate,
  canEdit,
  canDeactivate,
  initialEditProductId,
}: {
  products: Product[];
  categories: CategoryOption[];
  subcategories: Subcategory[];
  brands: CatalogOption[];
  units: CatalogOption[];
  canCreate: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
  initialEditProductId?: number;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [secondQuery, setSecondQuery] = useState("");
  const [searchColumn, setSearchColumn] = useState<"all" | ProductColumnKey>("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [subcategoryFilter, setSubcategoryFilter] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [unitFilter, setUnitFilter] = useState("");
  const [granelOnly, setGranelOnly] = useState(false);
  const [perecederoOnly, setPerecederoOnly] = useState(false);
  const [inventoryOnly, setInventoryOnly] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<ProductColumnKey[]>(allColumnKeys);
  const [draftColumns, setDraftColumns] = useState<ProductColumnKey[]>(allColumnKeys);
  const [columnWidths, setColumnWidths] = useState<Partial<Record<ProductColumnKey, number>>>({});
  const [columnWidthsLoaded, setColumnWidthsLoaded] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [detailsProduct, setDetailsProduct] = useState<Product | null>(null);
  const [deactivating, setDeactivating] = useState(false);
  const [confirmStatusChange, setConfirmStatusChange] = useState(false);
  const [actionError, setActionError] = useState("");
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [printCatalog, setPrintCatalog] = useState(false);
  const columnsMenuRef = useRef<HTMLDetailsElement>(null);
  const actionsMenuRef = useRef<HTMLDetailsElement>(null);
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
      onSelect: () => setDetailsProduct(product),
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
      setStorageError("No se pudieron cargar las columnas guardadas en este navegador.");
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
      setStorageError("No se pudieron cargar los anchos de columna guardados en este navegador.");
    } finally {
      setColumnWidthsLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!printCatalog) return;
    const handleAfterPrint = () => setPrintCatalog(false);
    window.addEventListener("afterprint", handleAfterPrint);
    const frame = window.requestAnimationFrame(() => window.print());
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
      setStorageError("No se pudieron guardar los anchos de columna en este navegador.");
    }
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
    const firstQuery = query.trim().toLocaleLowerCase("es");
    const normalizedSecondQuery = secondQuery.trim().toLocaleLowerCase("es");
    const filtered = products.filter((product) => {
      if (
        categoryFilter &&
        product.subcategoria?.categoria.nombre !== categoryFilter
      ) {
        return false;
      }
      if (subcategoryFilter && String(product.idSubcategoria ?? "") !== subcategoryFilter) {
        return false;
      }
      if (brandFilter && String(product.idMarca ?? "") !== brandFilter) {
        return false;
      }
      if (unitFilter && String(product.idUnidadMedida ?? "") !== unitFilter) {
        return false;
      }
      if (granelOnly && !product.granel) return false;
      if (perecederoOnly && !product.perecedero) return false;
      if (inventoryOnly && !product.controlInventario) return false;

      const matchesQuery = (value: string) => {
        if (!value) return true;
        const values =
          searchColumn === "all"
            ? columnOptions.map((column) => getColumnValue(product, column.key))
            : [getColumnValue(product, searchColumn)];
        return values.some((candidate) =>
          String(candidate ?? "").toLocaleLowerCase("es").includes(value),
        );
      };

      return matchesQuery(firstQuery) && matchesQuery(normalizedSecondQuery);
    });

    if (!sort) return filtered;
    return filtered.sort((left, right) => {
      const leftValue = getColumnValue(left, sort.column);
      const rightValue = getColumnValue(right, sort.column);
      const comparison =
        typeof leftValue === "number" && typeof rightValue === "number"
          ? leftValue - rightValue
          : String(leftValue ?? "").localeCompare(String(rightValue ?? ""), "es", {
              numeric: true,
              sensitivity: "base",
            });
      return sort.direction === "asc" ? comparison : -comparison;
    });
  }, [
    products,
    query,
    secondQuery,
    searchColumn,
    categoryFilter,
    subcategoryFilter,
    brandFilter,
    unitFilter,
    granelOnly,
    perecederoOnly,
    inventoryOnly,
    sort,
  ]);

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
      setStorageError("Selecciona al menos una columna para mostrar.");
      return;
    }
    setVisibleColumns(draftColumns);
    if (columnsMenuRef.current) columnsMenuRef.current.open = false;
    setStorageError("");
    try {
      localStorage.setItem(columnStorageKey, JSON.stringify(draftColumns));
    } catch {
      setStorageError("No se pudieron guardar las columnas en este navegador.");
    }
  }

  function toggleSort(column: ProductColumnKey) {
    setSort((current) =>
      current?.column === column
        ? { column, direction: current.direction === "asc" ? "desc" : "asc" }
        : { column, direction: "asc" },
    );
  }

  function exportVisibleProducts() {
    const header = effectiveColumns.map((key) =>
      columnOptions.find((column) => column.key === key)?.label ?? key,
    );
    const rows = filteredProducts.map((product) =>
      effectiveColumns.map((key) => {
        const value = getColumnValue(product, key);
        if (key === "createdAt" || key === "updatedAt") {
          return value ? new Date(String(value)).toLocaleDateString("es-BO") : "";
        }
        return value ?? "";
      }),
    );
    const csv = `\uFEFF${[header, ...rows]
      .map((row) =>
        row
          .map((value) => {
            const text = String(value);
            const safeText = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
            return `"${safeText.replace(/"/g, '""')}"`;
          })
          .join(","),
      )
      .join("\r\n")}`;
    const file = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `orbix-productos-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExportDialogOpen(false);
    if (actionsMenuRef.current) actionsMenuRef.current.open = false;
  }

  async function exportVisibleProductsXlsx() {
    setActionError("");
    try {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "ORBIX";
      const worksheet = workbook.addWorksheet("Productos");
      const header = effectiveColumns.map((key) =>
        columnOptions.find((column) => column.key === key)?.label ?? key,
      );
      const rows = filteredProducts.map((product) =>
        effectiveColumns.map((key) => {
          const value = getColumnValue(product, key);
          if (key === "createdAt" || key === "updatedAt") {
            return value ? new Date(String(value)).toLocaleDateString("es-BO") : "";
          }
          return value ?? "";
        }),
      );
      worksheet.addRows([header, ...rows]);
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
        to: { row: 1, column: Math.max(1, header.length) },
      };
      worksheet.columns = header.map((label) => ({
        width: Math.min(Math.max(label.length + 3, 14), 36),
      }));

      const buffer = await workbook.xlsx.writeBuffer();
      const file = new Blob([new Uint8Array(buffer)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `orbix-productos-${new Date().toISOString().slice(0, 10)}.xlsx`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportDialogOpen(false);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "No se pudo exportar el archivo XLSX.");
    } finally {
      if (actionsMenuRef.current) actionsMenuRef.current.open = false;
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
      if (actionsMenuRef.current) actionsMenuRef.current.open = false;
    }
  }

  function printVisibleProducts() {
    setExportDialogOpen(false);
    setPrintCatalog(true);
    if (actionsMenuRef.current) actionsMenuRef.current.open = false;
  }

  async function toggleSelectedProductStatus() {
    if (!selectedProduct || !canDeactivate) return;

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
      setSelectedProductId(null);
      router.refresh();
    } catch (deactivateError) {
      setActionError(
        deactivateError instanceof Error
          ? deactivateError.message
          : "No se pudo actualizar el estado del producto.",
      );
    } finally {
      setDeactivating(false);
    }
  }

  return (
    <section className="products-workspace flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
      <div className="products-filter-panel shrink-0 space-y-2 border-b border-slate-200 bg-white px-3.5 py-2.5">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <Filter label="Marca">
            <select value={brandFilter} onChange={(event) => setBrandFilter(event.target.value)}>
              <option value="">Todos</option>
              {brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.nombre}</option>)}
            </select>
          </Filter>
          <Filter label="Categoría">
            <select
              value={categoryFilter}
              onChange={(event) => {
                setCategoryFilter(event.target.value);
                setSubcategoryFilter("");
              }}
            >
              <option value="">Todas</option>
              {categories
                .filter((category) => category.estado === "ACTIVO")
                .map((category) => <option key={category.id} value={category.nombre}>{category.nombre}</option>)}
            </select>
          </Filter>
          <Filter label="Sub categoría">
            <select
              value={subcategoryFilter}
              onChange={(event) => setSubcategoryFilter(event.target.value)}
            >
              <option value="">Todas</option>
              {subcategories
                .filter((subcategory) => !categoryFilter || subcategory.categoria.nombre === categoryFilter)
                .map((subcategory) => (
                  <option key={subcategory.id} value={subcategory.id}>{subcategory.nombre}</option>
                ))}
            </select>
          </Filter>
          <div className="flex min-w-0 items-end gap-1">
            <div className="min-w-0 flex-1">
              <Filter label="Unidad de medida">
                <select value={unitFilter} onChange={(event) => setUnitFilter(event.target.value)}>
                  <option value="">Todas</option>
                  {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.nombre}</option>)}
                </select>
              </Filter>
            </div>
            <details ref={actionsMenuRef} className="relative shrink-0">
              <summary
                aria-label="Más opciones del catálogo"
                className="flex h-[31px] cursor-pointer list-none items-center rounded-lg border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-50"
              >
                <Menu size={17} />
              </summary>
              <div className="products-actions-menu absolute right-0 z-30 mt-1 w-64 rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
                <button type="button" onClick={() => { setExportDialogOpen(true); if (actionsMenuRef.current) actionsMenuRef.current.open = false; }}>
                  <Download size={14} /> Exportar resultados
                </button>
                {canCreate && (
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => {
                      if (actionsMenuRef.current) actionsMenuRef.current.open = false;
                      importInputRef.current?.click();
                    }}
                  >
                    <FileUp size={14} /> {importing ? "Importando…" : "Importar CSV / XLSX"}
                  </button>
                )}
                <Link href="/productos/catalogos" onClick={() => { if (actionsMenuRef.current) actionsMenuRef.current.open = false; }}>
                  <Columns3 size={14} /> Administrar catálogos
                </Link>
                <Link href="/siat/homologacion" onClick={() => { if (actionsMenuRef.current) actionsMenuRef.current.open = false; }}>
                  <Search size={14} /> Homologación de productos SIAT
                </Link>
                <button type="button" onClick={() => { router.refresh(); if (actionsMenuRef.current) actionsMenuRef.current.open = false; }}>
                  <RefreshCw size={14} /> Actualizar
                </button>
              </div>
            </details>
            <input
              ref={importInputRef}
              type="file"
              accept=".csv,.xlsx"
              className="hidden"
              aria-label="Importar productos desde CSV o XLSX"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void importProducts(file);
              }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Mostrar productos:
          </span>
          <CheckboxFilter label="A granel" checked={granelOnly} onChange={setGranelOnly} />
          <CheckboxFilter label="Perecederos" checked={perecederoOnly} onChange={setPerecederoOnly} />
          <CheckboxFilter label="Control de inventario" checked={inventoryOnly} onChange={setInventoryOnly} />
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
          <span className="text-[11px] font-semibold text-slate-500">
            Selecciona la columna que deseas buscar
          </span>
          <select
            aria-label="Columna para buscar"
            value={searchColumn}
            onChange={(event) => {
              const value = event.target.value;
              setSearchColumn(value === "all" ? "all" : isProductColumnKey(value) ? value : "all");
            }}
            className="h-8 max-w-[190px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-[var(--orbix-brand)] focus:outline-none"
          >
            <option value="all">— Todas —</option>
            {columnOptions.map((column) => <option key={column.key} value={column.key}>{column.label}</option>)}
          </select>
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
          <details ref={columnsMenuRef} className="relative">
            <summary className="flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <Columns3 size={14} /> Columnas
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
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setSecondQuery("");
              setSearchColumn("all");
              setBrandFilter("");
              setCategoryFilter("");
              setSubcategoryFilter("");
              setUnitFilter("");
              setGranelOnly(false);
              setPerecederoOnly(false);
              setInventoryOnly(false);
            }}
            className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Limpiar
          </button>
          <span className="ml-auto whitespace-nowrap text-[11px] text-slate-500">
            Arrastra el borde del encabezado para ajustar · {filteredProducts.length} de {products.length} productos
          </span>
        </div>
        {storageError && <p role="alert" className="text-xs text-rose-700">{storageError}</p>}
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
            {filteredProducts.map((product) => (
              <ProductRow
                key={product.id}
                product={product}
                subcategories={subcategories}
                brands={brands}
                units={units}
                visibleColumns={effectiveColumns}
                canEdit={canEdit}
                selected={selectedProductId === product.id}
                editing={editingProductId === product.id}
                onSelect={() => setSelectedProductId(product.id)}
                onContextMenu={(event) => {
                  setSelectedProductId(product.id);
                  productContextMenu.openContextMenu(event, product);
                }}
                onCancelEdit={() => setEditingProductId(null)}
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
      </div>

      <div className="z-20 flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-3.5 py-2.5">
        {canCreate && (
          <ProductCreator
            categories={categories}
            subcategories={subcategories.filter(
              (subcategory) =>
                subcategory.estado === "ACTIVO" && subcategory.categoria.estado === "ACTIVO",
            )}
            brands={brands.filter((brand) => brand.estado === "ACTIVO")}
            units={units.filter((unit) => unit.estado === "ACTIVO")}
          />
        )}
        {canEdit && (
          <button
            type="button"
            disabled={!selectedProduct}
            onClick={() => {
              if (selectedProduct) setEditingProductId(selectedProduct.id);
            }}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-[var(--orbix-brand)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--orbix-brand-dark)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Pencil size={14} /> Editar
          </button>
        )}
        {canDeactivate && (
          <button
            type="button"
            disabled={!selectedProduct || deactivating}
            onClick={() => setConfirmStatusChange(true)}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-[var(--orbix-brand)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--orbix-brand-dark)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ToggleLeft size={15} /> {deactivating ? "Guardando…" : "Inactivar / Activar"}
          </button>
        )}
        {selectedProduct && (
          <span className="ml-auto max-w-[35%] truncate text-xs text-slate-500">
            Seleccionado: {selectedProduct.nombre}
          </span>
        )}
        {actionError && <p role="alert" className="basis-full text-xs text-rose-700">{actionError}</p>}
      </div>
      <div className="products-print-document">
        <h1>Catálogo de productos</h1>
        <p>Generado: {new Date().toLocaleString("es-BO")} · {filteredProducts.length} producto(s)</p>
        <table>
          <thead>
            <tr>{effectiveColumns.map((key) => <th key={key}>{columnOptions.find((column) => column.key === key)?.label ?? key}</th>)}</tr>
          </thead>
          <tbody>
            {filteredProducts.map((product) => (
              <tr key={product.id}>
                {effectiveColumns.map((key) => {
                  const value = getColumnValue(product, key);
                  const formatted = (key === "createdAt" || key === "updatedAt") && value
                    ? new Date(String(value)).toLocaleDateString("es-BO")
                    : value ?? "";
                  return <td key={key}>{formatted}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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
      {exportDialogOpen && (
        <div
          className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/50 p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget) setExportDialogOpen(false); }}
        >
          <section role="dialog" aria-modal="true" aria-labelledby="products-export-title" aria-describedby="products-export-description" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h2 id="products-export-title" className="text-lg font-semibold text-slate-950">Exportar catálogo</h2>
            <p id="products-export-description" className="mt-2 text-sm text-slate-600">Elige el formato. CSV y Excel se descargarán directamente; PDF abrirá el diálogo de impresión para guardarlo.</p>
            {actionError && <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{actionError}</p>}
            <div className="mt-5 grid gap-2">
              <button type="button" onClick={exportVisibleProducts} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Download size={15} /> Descargar CSV</button>
              <button type="button" onClick={() => void exportVisibleProductsXlsx()} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><FileSpreadsheet size={15} /> Descargar Excel (.xlsx)</button>
              <button type="button" onClick={printVisibleProducts} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--orbix-brand)] px-3 text-sm font-semibold text-white hover:bg-[var(--orbix-brand-dark)]"><Printer size={15} /> Guardar como PDF</button>
            </div>
            <div className="mt-5 flex justify-end">
              <button type="button" onClick={() => setExportDialogOpen(false)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cerrar</button>
            </div>
          </section>
        </div>
      )}
      {confirmStatusChange && selectedProduct && (
        <ModalDialog
          title={selectedProduct.estado === "ACTIVO" ? "Inactivar producto" : "Activar producto"}
          description={selectedProduct.estado === "ACTIVO"
            ? `¿Inactivar ${selectedProduct.nombre}? No aparecerá en nuevas ventas.`
            : `¿Activar ${selectedProduct.nombre}? Volverá a aparecer en el catálogo.`}
          confirmLabel={selectedProduct.estado === "ACTIVO" ? "Inactivar" : "Activar"}
          destructive={selectedProduct.estado === "ACTIVO"}
          onClose={() => setConfirmStatusChange(false)}
          onConfirm={() => {
            setConfirmStatusChange(false);
            void toggleSelectedProductStatus();
          }}
        />
      )}
      {productContextMenu.contextMenu}
      {detailsProduct && (
        <ProductDetailsDialog
          name={detailsProduct.nombre}
          description="Datos del producto del catálogo."
          onClose={() => setDetailsProduct(null)}
          fields={[
            { label: "Código", value: detailsProduct.codigo ?? "—" },
            { label: "Código de barras", value: detailsProduct.codigoBarras ?? "—" },
            { label: "Nombre genérico", value: detailsProduct.nombreGenerico ?? "—" },
            { label: "Presentación", value: detailsProduct.presentacion ?? "—" },
            { label: "Categoría", value: detailsProduct.subcategoria?.categoria.nombre ?? "—" },
            { label: "Subcategoría", value: detailsProduct.subcategoria?.nombre ?? "—" },
            { label: "Marca", value: detailsProduct.marca?.nombre ?? "—" },
            { label: "Unidad", value: detailsProduct.unidadMedida?.abreviatura ?? detailsProduct.unidadMedida?.nombre ?? "—" },
            { label: "Precio de venta", value: productMoney.format(detailsProduct.precioVenta) },
            { label: "Disponible", value: detailsProduct.controlInventario ? String(detailsProduct.disponible) : "Sin control de inventario" },
            { label: "Ubicación", value: detailsProduct.ubicacion ?? "—" },
            { label: "Estado", value: detailsProduct.estado },
          ]}
        />
      )}
    </section>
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

function CheckboxFilter({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-3.5 accent-[var(--orbix-brand)]"
      />
      {label}
    </label>
  );
}
