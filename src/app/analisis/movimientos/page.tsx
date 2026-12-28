"use client";

import { useEffect, useState } from "react";
import { RotateCw } from "lucide-react";
import { BranchViewSelect } from "@/components/branch-view-select";
import { useShowMore } from "@/components/show-more";
import { toast } from "@/lib/notify";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { BotonesExportar, type Informe } from "@/components/exportar";

type Movement = {
  id: number;
  tipo: string;
  producto: string;
  cantidad: number;
  stockAnterior: number;
  stockNuevo: number;
  usuario: string;
  createdAt: string;
};
type Response_ = {
  error?: string;
  branches: Array<{ id: number; nombre: string }>;
  view: string;
  total: number;
  pages: number;
  movements: Movement[];
};

const typeOptions = [
  ["COMPRA", "Compra (Ingreso)"],
  ["INGRESO", "Ingreso"],
  ["VENTA", "Venta (Salida)"],
  ["SALIDA", "Salida"],
  ["AJUSTE", "Ajuste"],
  ["TRANSFERENCIA", "Transferencia"],
  ["DESCARTE", "Descarte"],
  ["DEVOLUCION", "Devolución"],
] as const;

const green = "bg-[rgba(39,174,96,0.25)]";
const red = "bg-[rgba(231,76,60,0.25)]";
const badgeColors: Record<string, string> = {
  COMPRA: green,
  INGRESO: green,
  ENTRADA: green,
  SALIDA: red,
  AJUSTE: "bg-[rgba(52,152,219,0.25)]",
  TRANSFERENCIA: "bg-[rgba(243,156,18,0.25)]",
  DESCARTE: "bg-[rgba(108,117,125,0.25)]",
  DEVOLUCION: "bg-[rgba(6,182,212,0.25)]",
};

// Las ventas se muestran como «FACTURA» (sin color), igual que CHAVIX.
const typeName = (type: string) => (type === "VENTA" ? "FACTURA" : type === "DEVOLUCION" ? "DEVOLUCIÓN" : type.replace(/CION(?=_|$)/, "CIÓN").replace("FISICO", "FÍSICO").replaceAll("_", " "));
const formatDate = (value: string) => new Date(value).toLocaleDateString("es-BO", { timeZone: "America/La_Paz", day: "2-digit", month: "2-digit", year: "numeric" });
const emptyFilters = { desde: "", hasta: "", tipo: "", buscar: "" };

async function load(query: Record<string, string>) {
  const response = await fetch(`/api/analisis/movimientos?${new URLSearchParams(query)}`, { cache: "no-store" });
  const result = (await response.json()) as Response_;
  if (!response.ok) throw new Error(result.error || "Error al cargar movimientos");
  return result;
}

export default function InventoryMovementsPage() {
  const layout = useTouchLayout();
  const touch = layout !== "desktop";
  const mobile = layout === "mobile";
  const [data, setData] = useState<Response_ | null>(null);
  const [view, setView] = useState("");
  const [filters, setFilters] = useState(emptyFilters);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);

  // En el celular las 50 tarjetas de la página se muestran por tandas.
  const movementList = useShowMore(data?.movements ?? [], { resetKey: JSON.stringify([filters, view, page]) });

  // La búsqueda se aplica al dejar de escribir, como en CHAVIX.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((current) => (current.buscar === search ? current : { ...current, buscar: search }));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    load({ ...filters, ver: view, pagina: String(page) })
      .then((result) => { if (active) setData(result); })
      .catch((error: Error) => { if (active) toast(error.message, "error"); });
    return () => { active = false; };
  }, [filters, view, page, version]);

  function change(patch: Partial<typeof emptyFilters>) {
    setPage(1);
    setFilters({ ...filters, ...patch });
  }

  // Todas las filas (no solo la página) con los mismos filtros que la pantalla.
  async function informe(): Promise<Informe> {
    const result = await load({ ...filters, ver: view, exportar: "1" });
    const day = (value: string) => value.split("-").reverse().join("/");
    return {
      title: "Movimientos de inventario",
      tables: [{
        headers: ["Fecha", "Tipo", "Producto", "Cantidad", "Stock Anterior", "Stock Nuevo", "Usuario"],
        rows: result.movements.map((item) => [formatDate(item.createdAt), typeName(item.tipo), item.producto, item.cantidad, item.stockAnterior, item.stockNuevo, item.usuario]),
      }],
      summary: [
        ["Período", filters.desde || filters.hasta ? `${filters.desde ? day(filters.desde) : "inicio"} al ${filters.hasta ? day(filters.hasta) : "hoy"}` : "Todos"],
        ["Tipo", typeOptions.find(([value]) => value === filters.tipo)?.[1] ?? "Todos"],
        ...(filters.buscar ? [["Producto", filters.buscar] as [string, string]] : []),
        ["Registros", String(result.movements.length)],
      ],
    };
  }

  const control = "h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm";
  const pageButton = "h-8 rounded-lg bg-slate-500 px-3 text-sm font-semibold text-white disabled:opacity-50";

  return (
    <div className={`space-y-4 ${touch ? "ge-an" : ""}`}>
      {data && data.branches.length > 0 && (
        <BranchViewSelect branches={data.branches} value={view || data.view} onChange={(value) => { setPage(1); setView(value); }} />
      )}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <h1 className="text-3xl font-semibold">Análisis de Movimientos de Inventario</h1>
        <div className="flex gap-2">
          <button type="button" onClick={() => setVersion((current) => current + 1)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white"><RotateCw size={15} /> Actualizar</button>
          <BotonesExportar informe={informe} />
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <input type="date" value={filters.desde} onChange={(event) => change({ desde: event.target.value })} aria-label="Fecha desde" title="Fecha desde" className={control} />
        <input type="date" value={filters.hasta} onChange={(event) => change({ hasta: event.target.value })} aria-label="Fecha hasta" title="Fecha hasta" className={control} />
        <select value={filters.tipo} onChange={(event) => change({ tipo: event.target.value })} aria-label="Tipo" className={control}>
          <option value="">Todos los tipos</option>
          {typeOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <input value={search} onChange={(event) => { setPage(1); setSearch(event.target.value); }} placeholder="Buscar producto..." aria-label="Buscar producto" className={`${control} min-w-48 flex-1 px-3`} />
        <button type="button" onClick={() => { setPage(1); setSearch(""); setFilters(emptyFilters); }} className="h-9 rounded-lg bg-slate-500 px-4 text-sm font-semibold text-white">Limpiar</button>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {mobile && (
          <div className="ge-cards">
            {movementList.visible.map((item) => (
              <article key={item.id} className="ge-card">
                <header>
                  <strong>{item.producto}<small>{formatDate(item.createdAt)} · {item.usuario}</small></strong>
                  <span className={`inline-block rounded-sm px-2 py-0.5 text-xs font-semibold text-black ${badgeColors[item.tipo] ?? ""}`}>{typeName(item.tipo)}</span>
                </header>
                <div className="ge-card-grid ge-grid-3">
                  <div><span>Cantidad</span><b>{item.cantidad}</b></div>
                  <div><span>Stock ant.</span><b>{item.stockAnterior}</b></div>
                  <div><span>Stock nuevo</span><b>{item.stockNuevo}</b></div>
                </div>
              </article>
            ))}
          </div>
        )}
        <div className={`overflow-x-auto ${touch ? "ge-table-wrap" : ""}`}>
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                {["Fecha", "Tipo", "Producto", "Cantidad", "Stock Anterior", "Stock Nuevo", "Usuario", "Acciones"].map((title, index) => (
                  <th key={title} className={`px-4 py-3 font-medium ${index >= 3 && index <= 5 ? "text-center" : ""}`}>{title}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {movementList.visible.map((item) => (
                <tr key={item.id}>
                  <td className="whitespace-nowrap px-4 py-2.5">{formatDate(item.createdAt)}</td>
                  <td className="px-4 py-2.5"><span className={`inline-block rounded-sm px-2 py-0.5 text-xs font-semibold text-black ${badgeColors[item.tipo] ?? ""}`}>{typeName(item.tipo)}</span></td>
                  <td className="px-4 py-2.5 font-semibold text-slate-800">{item.producto}</td>
                  <td className="px-4 py-2.5 text-center tabular-nums">{item.cantidad}</td>
                  <td className="px-4 py-2.5 text-center tabular-nums">{item.stockAnterior}</td>
                  <td className="px-4 py-2.5 text-center tabular-nums">{item.stockNuevo}</td>
                  <td className="px-4 py-2.5">{item.usuario}</td>
                  <td className="px-4 py-2.5">
                    <button type="button" onClick={() => toast(`Movimiento ID: ${item.id}\nTipo: ${typeName(item.tipo)}\nProducto: ${item.producto}\nCantidad: ${item.cantidad}`, "info")} className="text-sky-700 hover:underline">Ver</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!data ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">Cargando...</p>
        ) : data.movements.length === 0 && (
          <p className="px-5 py-10 text-center text-sm text-slate-500">No hay registros</p>
        )}
        {movementList.moreButton}
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
        <span>Total: <strong>{data?.total ?? 0}</strong> registros</span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className={pageButton}>Anterior</button>
          <span className="font-semibold">{page}</span>
          <button type="button" disabled={page >= (data?.pages ?? 1)} onClick={() => setPage(page + 1)} className={pageButton}>Siguiente</button>
        </div>
      </footer>
    </div>
  );
}
