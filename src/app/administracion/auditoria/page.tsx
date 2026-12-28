"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { BotonesExportar } from "@/components/exportar";

type Fila = { id: number; fecha_accion: string; usuario: { name: string | null } | null; modulo: string | null; tabla: string; accion: string; ip_address: string | null };
type Stats = { total_registros: number; registros_hoy: number; registros_mes: number; usuarios_activos: number };

const fechaHora = new Intl.DateTimeFormat("es-BO", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "America/La_Paz", hour12: false });
const badge: Record<string, string> = {
  CREATE: "border-emerald-200 text-emerald-900",
  UPDATE: "border-blue-200 text-blue-950",
  DELETE: "border-rose-200 text-rose-950",
};
const input = "h-9 rounded-md border border-slate-300 bg-white px-2 text-sm";
const btn = "rounded-md border px-3 py-2 text-sm font-semibold";

export default function AuditPage() {
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [stats, setStats] = useState<Stats>({ total_registros: 0, registros_hoy: 0, registros_mes: 0, usuarios_activos: 0 });
  const [pagina, setPagina] = useState(1);
  const [total, setTotal] = useState(0);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [accion, setAccion] = useState("");
  const [modulo, setModulo] = useState("");

  const ultima = useRef(0);
  const cargar = useCallback(async (page: number, f = { desde, hasta, accion, modulo }) => {
    const mia = ++ultima.current;
    try {
      const params = new URLSearchParams({ page: String(page), fecha_desde: f.desde, fecha_hasta: f.hasta, accion: f.accion, modulo: f.modulo });
      const res = await fetch(`/api/auditoria?${params}`, { cache: "no-store" });
      const data = await res.json() as { data?: Fila[]; current_page?: number; total?: number };
      if (mia !== ultima.current) return;
      setFilas(data.data ?? []);
      setPagina(data.current_page || 1);
      setTotal(data.total || 0);
      const s = await fetch("/api/auditoria/estadisticas", { cache: "no-store" });
      if (s.ok) setStats(await s.json() as Stats);
    } catch (error) {
      console.error("Error:", error);
    }
  }, [desde, hasta, accion, modulo]);

  useEffect(() => { const t = setTimeout(() => void cargar(1), 0); return () => clearTimeout(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const cambiar = (patch: Partial<{ desde: string; hasta: string; accion: string; modulo: string }>) => {
    const f = { desde, hasta, accion, modulo, ...patch };
    setDesde(f.desde); setHasta(f.hasta); setAccion(f.accion); setModulo(f.modulo);
    void cargar(1, f);
  };
  const limpiar = () => { setDesde(""); setHasta(""); setAccion(""); setModulo(""); void cargar(1, { desde: "", hasta: "", accion: "", modulo: "" }); };
  // Todas las páginas con los cuatro filtros de la pantalla.
  async function informe() {
    const registros: Fila[] = [];
    for (let page = 1, pages = 1; page <= pages && page <= 100; page += 1) {
      const params = new URLSearchParams({ page: String(page), fecha_desde: desde, fecha_hasta: hasta, accion, modulo, exportar: "1" });
      const res = await fetch(`/api/auditoria?${params}`, { cache: "no-store" });
      const data = await res.json() as { data?: Fila[]; last_page?: number; error?: string };
      if (!res.ok) throw new Error(data.error || "No se pudo preparar el informe.");
      registros.push(...(data.data ?? []));
      pages = data.last_page ?? 1;
    }
    return {
      title: "Auditoría del Sistema",
      tables: [{ headers: ["Fecha", "Usuario", "Módulo", "Tabla", "Acción", "IP"], rows: registros.map((a) => [fechaHora.format(new Date(a.fecha_accion)), a.usuario?.name || "N/A", a.modulo || "-", a.tabla, a.accion, a.ip_address ?? ""]) }],
      summary: [["Desde", desde || "-"], ["Hasta", hasta || "-"], ["Acción", accion || "Todas"], ["Módulo", modulo || "Todos"], ["Registros", String(registros.length)]] as [string, string][],
    };
  }

  const kpis: [string, number, string][] = [
    ["Total Registros", stats.total_registros, "bg-slate-50 border-slate-200"],
    ["Cambios Hoy", stats.registros_hoy, "bg-rose-50 border-rose-100"],
    ["Este Mes", stats.registros_mes, "bg-sky-50 border-sky-100"],
    ["Usuarios Activos", stats.usuarios_activos, "bg-emerald-50 border-emerald-100"],
  ];

  return (
    <div className="flex flex-col gap-3 bg-white p-3">
      <div className="gg-audit-head flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-slate-800">Auditoría del Sistema</h1>
        <div className="flex gap-2">
          <button type="button" onClick={() => void cargar(pagina)} className={`${btn} border-emerald-800 bg-emerald-700 text-white`}>Actualizar</button>
          <BotonesExportar informe={informe} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {kpis.map(([label, value, cls]) => (
          <div key={label} className={`rounded-md border p-3 text-center text-slate-800 ${cls}`}>
            <div className="text-2xl font-bold">{value}</div>
            <div className="mt-1 text-[11px] uppercase">{label}</div>
          </div>
        ))}
      </div>

      <div className="gg-filters-grid flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-white p-2.5">
        <input type="date" aria-label="Fecha desde" value={desde} onChange={(e) => cambiar({ desde: e.target.value })} className={input} />
        <input type="date" aria-label="Fecha hasta" value={hasta} onChange={(e) => cambiar({ hasta: e.target.value })} className={input} />
        <select aria-label="Acción" value={accion} onChange={(e) => cambiar({ accion: e.target.value })} className={input}>
          <option value="">Todas las acciones</option>
          <option value="INSERT">Insertar</option>
          <option value="UPDATE">Actualizar</option>
          <option value="DELETE">Eliminar</option>
        </select>
        <select aria-label="Módulo" value={modulo} onChange={(e) => cambiar({ modulo: e.target.value })} className={input}>
          <option value="">Todos los módulos</option>
          <option value="usuariosyroles">Usuarios y roles</option>
          <option value="configuraciones">Configuraciones</option>
          <option value="inventario">Inventario</option>
          <option value="ventas_facturacion">Facturación</option>
          <option value="ventas_devoluciones">Devoluciones</option>
          <option value="finanzas">Finanzas</option>
          <option value="impuestos">Impuestos</option>
        </select>
        <button type="button" onClick={limpiar} className={`${btn} border-slate-200 bg-slate-100 text-slate-700`}>Limpiar</button>
      </div>

      <div className="gg-audit-section overflow-auto border border-slate-200">
        <table className="gg-stack w-full border-collapse bg-white text-left">
          <thead>
            <tr>{["Fecha", "Usuario", "Módulo", "Tabla", "Acción", "IP Address"].map((h) => <th key={h} style={{ color: "#0f172a" }} className="border border-slate-100 bg-slate-100 p-2.5 text-[0.86rem] font-semibold text-slate-900">{h}</th>)}</tr>
          </thead>
          <tbody>
            {filas === null ? (
              <tr><td colSpan={6} className="p-5 text-center text-slate-400">Cargando...</td></tr>
            ) : filas.length === 0 ? (
              <tr><td colSpan={6} className="p-5 text-center">No hay registros</td></tr>
            ) : filas.map((a) => (
              <tr key={a.id} className="hover:bg-slate-100">
                <td data-label="Fecha" className="border border-slate-200 px-2.5 py-2 text-[0.85rem]">{fechaHora.format(new Date(a.fecha_accion))}</td>
                <td data-label="Usuario" className="border border-slate-200 px-2.5 py-2 text-[0.85rem]">{a.usuario?.name || "N/A"}</td>
                <td data-label="Módulo" className="border border-slate-200 px-2.5 py-2 text-[0.85rem]">{a.modulo || "-"}</td>
                <td data-label="Tabla" className="border border-slate-200 px-2.5 py-2 text-[0.85rem]">{a.tabla}</td>
                <td data-label="Acción" className="border border-slate-200 px-2.5 py-2 text-[0.85rem]"><span className={`inline-block rounded border px-2 py-1 text-xs font-bold uppercase ${badge[a.accion] ?? ""}`}>{a.accion}</span></td>
                <td data-label="IP" className="border border-slate-200 px-2.5 py-2 text-[0.85rem]"><code className="text-[0.8rem]">{a.ip_address}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="gg-audit-pager flex items-center justify-between border-t border-slate-200 bg-slate-50 p-3">
        <span className="text-sm text-slate-600">Total: {total} registros</span>
        <div className="flex gap-2">
          <button type="button" onClick={() => void cargar(Math.max(1, pagina - 1))} className={`${btn} flex items-center gap-1 border-slate-200 bg-slate-100 py-1.5 text-slate-700`}><ArrowLeft size={14} aria-hidden="true" /> Anterior</button>
          <span className="min-w-[50px] rounded bg-slate-200 px-3 py-1.5 text-center text-sm">{pagina}</span>
          <button type="button" onClick={() => void cargar(pagina + 1)} className={`${btn} flex items-center gap-1 border-slate-200 bg-slate-100 py-1.5 text-slate-700`}>Siguiente <ArrowRight size={14} aria-hidden="true" /></button>
        </div>
      </div>
    </div>
  );
}
