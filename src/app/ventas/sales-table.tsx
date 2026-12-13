"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { Columns3 } from "lucide-react";
import { loadColumnWidths, saveColumnWidths } from "@/lib/column-resize";

export type SalesTableColumn<Row> = {
  id: string;
  title: string;
  width: number;
  render: (row: Row) => ReactNode;
  className?: string;
};

type TableSettings = {
  order: string[];
  widths: Record<string, number>;
  hidden: string[];
};

function mergeColumnOrder(defaultOrder: string[], savedOrder: string[]): string[] {
  const order = [...savedOrder];
  defaultOrder.forEach((id, index) => {
    if (order.includes(id)) return;
    const nextDefaultId = defaultOrder.slice(index + 1).find((nextId) => order.includes(nextId));
    const insertAt = nextDefaultId ? order.indexOf(nextDefaultId) : order.length;
    order.splice(insertAt, 0, id);
  });
  return order;
}

function readSettings(storageKey: string, columns: { id: string; width: number }[]): TableSettings {
  const defaults: TableSettings = {
    order: columns.map((column) => column.id),
    widths: {},
    hidden: [],
  };
  try {
    const stored = localStorage.getItem(storageKey);
    if (!stored) return defaults;
    const parsed = JSON.parse(stored) as Partial<TableSettings>;
    const ids = new Set(defaults.order);
    const savedOrder = Array.isArray(parsed.order)
      ? parsed.order.filter((id): id is string => typeof id === "string" && ids.has(id))
      : [];
    return {
      order: mergeColumnOrder(defaults.order, savedOrder),
      widths:
        parsed.widths && typeof parsed.widths === "object"
          ? Object.fromEntries(
              Object.entries(parsed.widths).filter(
                ([id, width]) => ids.has(id) && typeof width === "number" && Number.isFinite(width),
              ),
            )
          : {},
      hidden: Array.isArray(parsed.hidden)
        ? parsed.hidden.filter((id): id is string => typeof id === "string" && ids.has(id))
        : [],
    };
  } catch {
    return defaults;
  }
}

export function SalesTable<Row>({
  title,
  columns,
  rows,
  rowKey,
  storageKey,
  headerClassName,
  rowClassName,
  emptyMessage,
  selectable = false,
  onRowClick,
  onRowDoubleClick,
  onRowContextMenu,
}: {
  title: string;
  columns: SalesTableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string | number;
  storageKey: string;
  headerClassName: string;
  rowClassName?: (row: Row, index: number) => string;
  emptyMessage: string;
  selectable?: boolean;
  onRowClick?: (row: Row) => void;
  onRowDoubleClick?: (row: Row) => void;
  onRowContextMenu?: (event: MouseEvent<HTMLTableRowElement>, row: Row) => void;
}) {
  const [settings, setSettings] = useState<TableSettings>({
    order: columns.map((column) => column.id),
    widths: {},
    hidden: [],
  });
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [columnMenuOpen, setColumnMenuOpen] = useState(false);
  const [selectedRowKey, setSelectedRowKey] = useState<string | number | null>(null);
  const resizeRef = useRef<{ id: string; startX: number; startWidth: number } | null>(null);
  const widthsChanged = useRef(false);
  const columnsKey = JSON.stringify(columns.map(({ id, width }) => ({ id, width })));
  const settingsColumns = useMemo(
    () => JSON.parse(columnsKey) as { id: string; width: number }[],
    [columnsKey],
  );
  const columnMap = useMemo(() => new Map(columns.map((column) => [column.id, column])), [columns]);
  const orderedColumns = settings.order
    .map((id) => columnMap.get(id))
    .filter((column): column is SalesTableColumn<Row> => Boolean(column));
  const visibleColumns = orderedColumns.filter((column) => !settings.hidden.includes(column.id));

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setSettings(readSettings(storageKey, settingsColumns));
      setSettingsLoaded(true);
      // Los anchos del servidor mandan, como en CHAVIX (solo el catálogo se guarda allí).
      void loadColumnWidths(storageKey).then((widths) => {
        if (widths) setSettings((current) => ({ ...current, widths: { ...current.widths, ...widths } }));
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [storageKey, settingsColumns]);

  useEffect(() => {
    if (!settingsLoaded) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(settings));
    } catch {
      // Preferences remain active for this view even if browser storage is unavailable.
    }
  }, [settings, settingsLoaded, storageKey]);

  useEffect(() => {
    // Solo se envía cuando el usuario cambió un ancho (no al cargar la pantalla).
    if (!widthsChanged.current) return;
    const timer = window.setTimeout(() => void saveColumnWidths(storageKey, settings.widths), 600);
    return () => window.clearTimeout(timer);
  }, [settings.widths, storageKey]);

  function resizeColumn(event: PointerEvent<HTMLSpanElement>, id: string) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeRef.current = {
      id,
      startX: event.clientX,
      startWidth: settings.widths[id] ?? columnMap.get(id)?.width ?? 120,
    };
  }

  function moveResize(event: PointerEvent<HTMLSpanElement>) {
    const active = resizeRef.current;
    if (!active) return;
    const width = Math.max(48, Math.min(800, active.startWidth + event.clientX - active.startX));
    widthsChanged.current = true;
    setSettings((current) => ({ ...current, widths: { ...current.widths, [active.id]: width } }));
  }

  function finishResize() {
    resizeRef.current = null;
  }

  function reorderColumns(sourceId: string, targetId: string) {
    if (sourceId === targetId) return;
    setSettings((current) => {
      const order = [...current.order];
      const sourceIndex = order.indexOf(sourceId);
      const targetIndex = order.indexOf(targetId);
      if (sourceIndex < 0 || targetIndex < 0) return current;
      order.splice(sourceIndex, 1);
      order.splice(targetIndex, 0, sourceId);
      return { ...current, order };
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-slate-200 px-3 text-xs font-bold text-slate-700">
        <span className="flex-1">{title}</span>
        <div className="relative">
          <button
            type="button"
            aria-expanded={columnMenuOpen}
            onClick={() => setColumnMenuOpen((open) => !open)}
            className="flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
          >
            <Columns3 size={13} /> Columnas
          </button>
          {columnMenuOpen && (
            <div className="absolute right-0 top-full z-30 mt-1 max-h-72 w-56 overflow-auto rounded-lg border border-slate-200 bg-white p-2 shadow-xl">
              <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Mostrar columnas
              </p>
              {orderedColumns.map((column) => {
                const visible = !settings.hidden.includes(column.id);
                return (
                  <label key={column.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={visible}
                      disabled={visible && visibleColumns.length === 1}
                      onChange={() =>
                        setSettings((current) => ({
                          ...current,
                          hidden: visible
                            ? [...current.hidden, column.id]
                            : current.hidden.filter((id) => id !== column.id),
                        }))
                      }
                    />
                    {column.title}
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <table
          className="spreadsheet-grid sales-spreadsheet-grid border-collapse text-xs"
          style={{
            tableLayout: "fixed",
            width: Math.max(
              100,
              visibleColumns.reduce(
                (width, column) => width + (settings.widths[column.id] ?? column.width),
                0,
              ),
            ),
            minWidth: "100%",
          }}
        >
          <colgroup>
            {visibleColumns.map((column) => (
              <col
                key={column.id}
                style={{ width: settings.widths[column.id] ?? column.width }}
              />
            ))}
          </colgroup>
          <thead className={`sticky top-0 z-10 ${headerClassName}`}>
            <tr>
              {visibleColumns.map((column) => (
                <th
                  key={column.id}
                  draggable
                  onDragStart={(event) => {
                    if (resizeRef.current) {
                      event.preventDefault();
                      return;
                    }
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", column.id);
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    reorderColumns(event.dataTransfer.getData("text/plain"), column.id);
                  }}
                  className={`relative select-none border-r border-white/20 px-2 py-2 text-left last:border-r-0 ${column.className ?? ""}`}
                >
                  <span className="truncate">{column.title}</span>
                  <span
                    role="separator"
                    aria-label={`Cambiar ancho de ${column.title}`}
                    aria-orientation="vertical"
                    tabIndex={0}
                    onPointerDown={(event) => resizeColumn(event, column.id)}
                    onPointerMove={moveResize}
                    onPointerUp={finishResize}
                    onPointerCancel={finishResize}
                    onKeyDown={(event) => {
                      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                      event.preventDefault();
                      const change = event.key === "ArrowRight" ? 16 : -16;
                      widthsChanged.current = true;
                      setSettings((current) => ({
                        ...current,
                        widths: {
                          ...current.widths,
                          [column.id]: Math.max(
                            48,
                            Math.min(
                              800,
                              (current.widths[column.id] ?? column.width) + change,
                            ),
                          ),
                        },
                      }));
                    }}
                    onDragStart={(event) => event.preventDefault()}
                    className="absolute -right-0.5 top-0 z-20 h-full w-1 cursor-col-resize touch-none bg-transparent hover:bg-white/50 focus:bg-white/50 focus:outline-none"
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const key = rowKey(row);
              const selected = key === selectedRowKey;
              return (
              <tr
                key={key}
                tabIndex={selectable ? 0 : undefined}
                aria-selected={selectable ? selected : undefined}
                onClick={() => {
                  if (!selectable) return;
                  setSelectedRowKey(key);
                  onRowClick?.(row);
                }}
                onFocus={() => selectable && setSelectedRowKey(key)}
                onDoubleClick={() => onRowDoubleClick?.(row)}
                onContextMenu={(event) => onRowContextMenu?.(event, row)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    if (!onRowDoubleClick) return;
                    event.preventDefault();
                    onRowDoubleClick(row);
                    return;
                  }
                  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                  const rows = Array.from(
                    event.currentTarget.parentElement?.querySelectorAll<HTMLTableRowElement>("tr[tabindex='0']") ?? [],
                  );
                  const nextIndex = index + (event.key === "ArrowDown" ? 1 : -1);
                  rows[nextIndex]?.focus();
                }}
                className={`select-none border-b border-slate-200 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--orbix-brand)] ${rowClassName?.(row, index) ?? ""}`}
              >
                {visibleColumns.map((column, columnIndex) => (
                  <td
                    key={column.id}
                    className={`overflow-hidden text-ellipsis whitespace-nowrap px-2 py-2 ${column.className ?? ""}`}
                    style={selected ? {
                      backgroundColor: "var(--orbix-brand-soft)",
                      borderLeft: columnIndex === 0 ? "3px solid var(--orbix-brand)" : undefined,
                    } : undefined}
                  >
                    {column.render(row)}
                  </td>
                ))}
              </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <div className="py-10 text-center text-xs text-slate-500">{emptyMessage}</div>}
      </div>
    </div>
  );
}
