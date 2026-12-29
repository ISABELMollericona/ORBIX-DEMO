"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Pencil, Plus, Search } from "lucide-react";
import { ProductEditDialogLauncher } from "@/components/product-edit-dialog-launcher";
import { toast } from "@/lib/notify";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { BotonesExportar, type FuenteInforme, type Informe } from "@/components/exportar";

export type ReportOptions = {
  company: string;
  brands: { id: number; nombre: string }[];
  categories: { id: number; nombre: string }[];
  subcategories: { id: number; nombre: string; idCategoria: number }[];
};

type Row = Record<string, string | number> & { id: number };
type Column = { key: string; title: string; money?: boolean };

const field = "h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800";
const label = "flex flex-col gap-1 text-xs font-medium text-slate-600";
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());

function periodStart(period: string) {
  const day = today();
  if (period === "semana") {
    const date = new Date(`${day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    return date.toISOString().slice(0, 10);
  }
  return period === "mes" ? `${day.slice(0, 7)}-01` : day;
}

const text = (row: Row, column: Column) => (column.money ? Number(row[column.key]).toFixed(2) : String(row[column.key] ?? ""));

async function fetchReport(search: string) {
  const response = await fetch(`/api/inventario/reportes?${search}`, { cache: "no-store" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "No se pudo consultar el informe.");
  // CHAVIX muestra el vencimiento como dd/mm/aaaa.
  const rows: Row[] = (result.rows ?? []).map((row: Row) => (typeof row.vencimiento === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.vencimiento) ? { ...row, vencimiento: row.vencimiento.split("-").reverse().join("/") } : row));
  return { rows, expired: (result.expired ?? 0) as number };
}

function useReport(query: URLSearchParams | null, version: number) {
  const [rows, setRows] = useState<Row[]>([]);
  const [expired, setExpired] = useState(0);
  const [loading, setLoading] = useState(false);
  const search = query?.toString() ?? "";

  useEffect(() => {
    if (!search) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      void fetchReport(search)
        .then((result) => {
          if (!active) return;
          setRows(result.rows);
          setExpired(result.expired);
        })
        .catch((error: unknown) => toast(error instanceof Error ? error.message : "No se pudo consultar el informe.", "error"))
        .finally(() => { if (active) setLoading(false); });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search, version]);

  return { rows, expired, loading };
}

function ReportTable({ columns, rows, loading, selected, onSelect }: {
  columns: Column[];
  rows: Row[];
  loading: boolean;
  selected?: number | null;
  onSelect?: (id: number) => void;
}) {
  const layout = useTouchLayout();
  const touch = layout !== "desktop";
  const mobile = layout === "mobile";
  const heading = columns.find((column) => column.key === "nombre") ?? columns[0];
  // Dibujar miles de filas traba la pantalla; los totales y el archivo usan todas.
  const drawn = rows.slice(0, 5_000);
  return (
    <>
    {rows.length > drawn.length && (
      <p role="status" className="px-3 py-1 text-xs text-amber-700">
        Se muestran {drawn.length} de {rows.length} filas. Los totales y el archivo cuentan todas; usa el buscador para ver las demás.
      </p>
    )}
    {mobile && (
      <div className="ge-cards">
        {drawn.map((row) => (
          <article key={row.id} className="ge-card" onClick={() => onSelect?.(row.id)} data-selected={selected === row.id ? "true" : undefined}>
            <header><strong>{text(row, heading)}</strong></header>
            <div className="ge-card-grid">
              {columns.filter((column) => column.key !== heading.key).map((column) => (
                <div key={column.key}><span>{column.title}</span><b>{text(row, column) || "—"}</b></div>
              ))}
            </div>
          </article>
        ))}
        {rows.length === 0 && <p className="ge-empty">{loading ? "Cargando..." : "Sin resultados"}</p>}
      </div>
    )}
    <div className={`max-h-[52vh] overflow-auto ${touch ? "ge-report-table" : ""}`}>
      <table className="w-full text-left text-xs">
        <thead className="sticky top-0 bg-emerald-700 text-white">
          <tr>{columns.map((column) => <th key={column.key} className="whitespace-nowrap px-3 py-2">{column.title}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {drawn.map((row) => (
            <tr key={row.id} onClick={() => onSelect?.(row.id)} aria-selected={selected === row.id} className={selected === row.id ? "bg-emerald-100" : "odd:bg-white even:bg-slate-50 hover:bg-emerald-50"}>
              {columns.map((column) => <td key={column.key} className={`px-3 py-1.5 ${column.money ? "text-right tabular-nums" : ""}`}>{text(row, column)}</td>)}
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={columns.length} className="px-3 py-8 text-center text-slate-400">{loading ? "Cargando..." : "Sin resultados"}</td></tr>}
        </tbody>
      </table>
    </div>
    </>
  );
}

function Actions({ informe, children }: { informe: FuenteInforme; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-2">
      {children}
      <BotonesExportar informe={informe} />
    </div>
  );
}

const report = (title: string, columns: Column[], rows: Row[], summary: [string, string][]): Informe => ({
  title, summary, tables: [{ headers: columns.map((column) => column.title), rows: rows.map((row) => columns.map((column) => text(row, column))) }],
});

const generalColumns: Column[] = [
  { key: "codigo", title: "Código" },
  { key: "nombre", title: "Nombre Comercial" },
  { key: "marca", title: "Marca" },
  { key: "codigoBarras", title: "Código Barras" },
  { key: "precioCompra", title: "Precio Compra", money: true },
  { key: "totalCompra", title: "Total P.Compra", money: true },
  { key: "precioVenta", title: "Precio Venta", money: true },
];

const movementColumns: Column[] = [
  { key: "codigo", title: "Código" },
  { key: "nombre", title: "Nombre Comercial" },
  { key: "anterior", title: "Cant. Anterior" },
  { key: "compras", title: "Compras" },
  { key: "ingresos", title: "Ingresos" },
  { key: "ventas", title: "Ventas" },
  { key: "salidas", title: "Salidas" },
  { key: "actual", title: "Cant. Actual" },
  { key: "costo", title: "Costo", money: true },
  { key: "totalCosto", title: "Total Costo", money: true },
  { key: "vencimiento", title: "Vencimiento" },
];

/** "Inventario General" e "Ingresos y Salidas": mismos filtros, distintas columnas. */
export function StockReport({ kind, branch, options }: { kind: "general" | "es"; branch: string; options: ReportOptions }) {
  const movements = kind === "es";
  const columns = movements ? movementColumns : generalColumns;
  const [filters, setFilters] = useState(() => ({
    marca: "", categoria: "", subcategoria: "", soloStock: false, preciosTabla: true,
    periodo: "", inicio: today(), fin: today(), filtro: "",
  }));
  const [applied, setApplied] = useState(filters);
  const [version, setVersion] = useState(0);
  const [column, setColumn] = useState("codigo");
  const [search, setSearch] = useState("");
  const [other, setOther] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);

  const query = new URLSearchParams({
    reporte: kind, ver: branch, marca: applied.marca, categoria: applied.categoria, subcategoria: applied.subcategoria,
    soloStock: applied.soloStock ? "1" : "", filtro: applied.filtro, inicio: applied.inicio, fin: applied.fin,
  });
  const { rows, loading } = useReport(query, version);

  // En el celular no hay selector de columna: se busca por código, nombre, marca y código de barras.
  const mobile = useTouchLayout() === "mobile";
  const searchColumns = mobile ? ["codigo", "nombre", "marca", "codigoBarras"] : [column];
  const matchesSearch = (row: Row) => [search, other].every((term) => {
    const needle = term.trim().toLowerCase();
    return !needle || searchColumns.some((key) => String(row[key] ?? "").toLowerCase().includes(needle));
  });
  const shown = rows.filter(matchesSearch);
  const summaryOf = (list: Row[]): [string, string][] => {
    const sum = (key: string) => list.reduce((total, row) => total + Number(row[key] ?? 0), 0);
    return movements
      ? [["Productos", String(list.length)], ["Cantidad", sum("actual").toFixed(2)], ["Costo", sum("totalCosto").toFixed(2)]]
      : [["Productos", String(list.length)], ["TOTAL Precio Compra", sum("totalCompra").toFixed(2)]];
  };
  const summary = summaryOf(shown);
  // En el archivo van los filtros con los que se consultó y los textos buscados.
  const filtersText: [string, string][] = [
    ...(applied.marca ? [["Marca", options.brands.find((item) => String(item.id) === applied.marca)?.nombre ?? ""] as [string, string]] : []),
    ...(applied.categoria ? [["Categoría", options.categories.find((item) => String(item.id) === applied.categoria)?.nombre ?? ""] as [string, string]] : []),
    ...(applied.subcategoria ? [["Sub Categoría", options.subcategories.find((item) => String(item.id) === applied.subcategoria)?.nombre ?? ""] as [string, string]] : []),
    ...(movements ? [["Período", `${applied.inicio.split("-").reverse().join("/")} al ${applied.fin.split("-").reverse().join("/")}`] as [string, string]] : [["Fecha", applied.inicio.split("-").reverse().join("/")] as [string, string]]),
    ...([search, other].filter(Boolean).length ? [["Búsqueda", [search, other].filter(Boolean).join(" · ")] as [string, string]] : []),
  ];
  const informe = async () => {
    const all = (await fetchReport(`${query}&exportar=1`)).rows.filter(matchesSearch);
    return report(movements ? "Ingresos y Salidas" : "Inventario General", columns, all, [...filtersText, ...summaryOf(all)]);
  };
  const select = (key: "marca" | "categoria" | "subcategoria", title: string, items: { id: number; nombre: string }[]) => (
    <label className={`${label} min-w-36 flex-1`}>
      {title}:
      <select value={filters[key]} onChange={(event) => setFilters({ ...filters, [key]: event.target.value, ...(key === "categoria" ? { subcategoria: "" } : {}) })} className={field}>
        <option value="">Todos</option>
        {items.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}
      </select>
    </label>
  );

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="space-y-2 border-b border-slate-200 p-3">
        <div className="flex flex-wrap gap-2">
          {select("marca", "Marca", options.brands)}
          {select("categoria", "Categoría", options.categories)}
          {select("subcategoria", "Sub Categoría", options.subcategories.filter((item) => !filters.categoria || String(item.idCategoria) === filters.categoria))}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={filters.soloStock} onChange={(event) => setFilters({ ...filters, soloStock: event.target.checked })} /> Solo con stock</label>
          <label className="ml-auto flex items-center gap-1.5 text-emerald-800"><input type="checkbox" checked={filters.preciosTabla} onChange={(event) => setFilters({ ...filters, preciosTabla: event.target.checked })} /> Precio de compra y venta desde tabla productos</label>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className={label}>
            Período:
            <select value={filters.periodo} onChange={(event) => setFilters({ ...filters, periodo: event.target.value, ...(event.target.value ? { inicio: periodStart(event.target.value), fin: today() } : {}) })} className={field}>
              <option value="">Personalizado</option>
              <option value="hoy">Hoy</option>
              <option value="semana">Esta semana</option>
              <option value="mes">Este mes</option>
            </select>
          </label>
          <label className={label}>
            {movements ? "Fecha inicial:" : "Fecha:"}
            <input type="date" value={filters.inicio} onChange={(event) => setFilters({ ...filters, periodo: "", inicio: event.target.value })} className={field} />
          </label>
          {movements && (
            <label className={label}>
              Fecha Final:
              <input type="date" value={filters.fin} onChange={(event) => setFilters({ ...filters, periodo: "", fin: event.target.value })} className={field} />
            </label>
          )}
          <label className={`${label} min-w-36 flex-1`}>
            Más opciones:
            <select value={filters.filtro} onChange={(event) => setFilters({ ...filters, filtro: event.target.value })} className={field}>
              <option value="">Todos</option>
              <option value="sin_stock">Sin Stock</option>
              <option value="stock_bajo">Stock Bajo</option>
              <option value="stock_alto">Stock Alto</option>
            </select>
          </label>
          <button type="button" onClick={() => { setApplied(filters); setVersion((value) => value + 1); }} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-5 text-sm font-semibold text-white"><Search size={15} /> Buscar</button>
        </div>
        {!mobile && <p className="text-xs text-slate-500">Selecciona la columna que deseas buscar</p>}
        <div className="flex flex-wrap gap-2">
          {!mobile && (
            <select value={column} onChange={(event) => setColumn(event.target.value)} aria-label="Columna de búsqueda" className={field}>
              <option value="codigo">Código</option>
              <option value="nombre">Nombre Comercial</option>
              {!movements && <option value="marca">Marca</option>}
              {!movements && <option value="codigoBarras">Código Barras</option>}
            </select>
          )}
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar..." aria-label="Buscar" className={`${field} min-w-32 flex-1`} />
          <input value={other} onChange={(event) => setOther(event.target.value)} placeholder="Buscar otro..." aria-label="Buscar otro" className={`${field} min-w-32 flex-1`} />
        </div>
      </div>
      <ReportTable columns={columns} rows={shown} loading={loading} selected={selected} onSelect={setSelected} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-slate-700 px-3 py-2 text-sm text-slate-700">
        <div className="flex flex-wrap gap-4">{summary.map(([name, value]) => <span key={name}>{name}: <strong>{value}</strong></span>)}</div>
        <Actions informe={informe}>
          <Link href="/productos" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white"><Plus size={15} /> Agregar nuevo</Link>
          <button type="button" onClick={() => (selected ? setEditing(selected) : toast("Selecciona un producto de la tabla.", "warning"))} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700"><Pencil size={15} /> Editar</button>
        </Actions>
      </div>
      {editing !== null && <ProductEditDialogLauncher productId={editing} onClose={() => { setEditing(null); setVersion((value) => value + 1); }} />}
    </section>
  );
}

const expiryColumns: Column[] = [
  { key: "nombre", title: "Producto" },
  { key: "lote", title: "Lote" },
  { key: "vencimiento", title: "Fecha Vencimiento" },
  { key: "stock", title: "Stock" },
];

export function ExpiryReport({ branch }: { branch: string; options: ReportOptions }) {
  const [range, setRange] = useState("vencido");
  const [search, setSearch] = useState("");
  const { rows, expired, loading } = useReport(new URLSearchParams({ reporte: "caducidades", ver: branch, rango: range }), 0);
  const needle = search.trim().toLowerCase();
  const shown = rows.filter((row) => !needle || `${row.nombre} ${row.lote}`.toLowerCase().includes(needle));
  const summary: [string, string][] = [["Total productos cercanos a vencer", String(shown.length)], ["Vencidos", String(expired)]];
  const informe = () => report("Caducidades", expiryColumns, shown, [["Rango", { vencido: "Vencidos", mes: "Próximo mes", trimestre: "Próximo trimestre", semestre: "Próximo semestre" }[range] ?? range], ...(search ? [["Búsqueda", search] as [string, string]] : []), ...summary]);

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-end gap-2 border-b border-slate-200 p-3">
        <label className={label}>
          Rango:
          <select value={range} onChange={(event) => setRange(event.target.value)} className={field}>
            <option value="vencido">Vencidos</option>
            <option value="mes">Próximo mes</option>
            <option value="trimestre">Próximo trimestre</option>
            <option value="semestre">Próximo semestre</option>
          </select>
        </label>
        <label className={`${label} min-w-40 flex-1`}>
          Búsqueda:
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Producto, lote..." className={field} />
        </label>
      </div>
      <ReportTable columns={expiryColumns} rows={shown} loading={loading} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-slate-700 px-3 py-2 text-sm text-slate-700">
        <div className="flex flex-wrap gap-4">{summary.map(([name, value]) => <span key={name}>{name}: <strong>{value}</strong></span>)}</div>
        <Actions informe={informe} />
      </div>
    </section>
  );
}
