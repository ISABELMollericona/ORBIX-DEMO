"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { confirmDialog, toast } from "@/lib/notify";
import { BotonesExportar } from "@/components/exportar";

// Panel SIAT = «Contingencias SIAT — Envío por Paquete» de CHAVIX (/modulo/impuestos).
type Pending = { id: number; cuf: string | null; numero: string | null; fecha: string | null; total: number; estado: string; estado_siat: string | null; listo: boolean };
type Pack = { id: number; cantidad_facturas: number; fecha_generacion: string | null; fecha_envio: string | null; estado_paquete: string; codigo_recepcion: string | null; mensaje_error: string | null; esReintentable: boolean };
type Ev = { id: number; nombre: string; estado_evento: string; codigo_recepcion: string | null; cufd_evento: string | null; fecha_inicio: string | null };
type Panel = {
  resumen: { pendientes: number; en_paquete: number; enviadas: number; cufd_activo: string | null; evento_activo: { id: number; nombre: string; estado: string | null; codigo_recepcion: string | null } | null };
  pendientes: Pending[]; paquetes: Pack[]; eventos: Ev[];
  estado: { catalogos_parametricos: { catalogo: string; total: number; ultima_sync: string | null }[]; productos_homologados: number; productos_total: number; productos_servicios: number; ultima_sync: string | null };
  config: { nit: string; ambiente: number; modalidad: number; sucursal: string; pv: string; codigo_sistema: string; cuis: string | null; cufd: string | null } | null;
};
type Tab = "pend" | "packs" | "events" | "estado";

const CATS = [
  { num: 1, key: "actividad", name: "Actividades Económicas", soap: "sincronizarActividades", tabla: "sin_catalogos", tipo: "extra" },
  { num: 2, key: "actividad_doc_sector", name: "Actividades Documento Sector", soap: "sincronizarListaActividadesDocumentoSector", tabla: "sin_catalogos", tipo: "extra" },
  { num: 3, key: "leyendas", name: "Leyendas de Facturas", soap: "sincronizarListaLeyendasFactura", tabla: "sin_catalogos", tipo: "extra" },
  { num: 4, key: "mensajes_servicios", name: "Mensajes de Servicios", soap: "sincronizarListaMensajesServicios", tabla: "sin_catalogos", tipo: "extra" },
  { num: 5, key: "productos_servicios", name: "Productos y Servicios", soap: "sincronizarListaProductosServicios", tabla: "siat_productos_servicios", tipo: "spec" },
  { num: 6, key: "evento", name: "Eventos Significativos", soap: "sincronizarParametricaEventosSignificativos", tabla: "sin_catalogos", tipo: "crit" },
  { num: 7, key: "motivo_anulacion", name: "Motivos de Anulación", soap: "sincronizarParametricaMotivoAnulacion", tabla: "sin_catalogos", tipo: "crit" },
  { num: 8, key: "pais", name: "Países / Origen", soap: "sincronizarParametricaPaisOrigen", tabla: "sin_catalogos", tipo: "crit" },
  { num: 9, key: "tipo_documento", name: "Tipos Doc. Identidad", soap: "sincronizarParametricaTipoDocumentoIdentidad", tabla: "sin_catalogos", tipo: "crit" },
  { num: 10, key: "sector_documento", name: "Tipos Doc. Sector", soap: "sincronizarParametricaTipoDocumentoSector", tabla: "sin_catalogos", tipo: "crit" },
  { num: 11, key: "tipo_emision", name: "Tipos de Emisión", soap: "sincronizarParametricaTipoEmision", tabla: "sin_catalogos", tipo: "crit" },
  { num: 12, key: "tipo_habitacion", name: "Tipos de Habitación", soap: "sincronizarParametricaTipoHabitacion", tabla: "sin_catalogos", tipo: "extra" },
  { num: 13, key: "metodo_pago", name: "Métodos de Pago", soap: "sincronizarParametricaTipoMetodoPago", tabla: "sin_catalogos", tipo: "crit" },
  { num: 14, key: "moneda", name: "Tipos de Moneda", soap: "sincronizarParametricaTipoMoneda", tabla: "sin_catalogos", tipo: "crit" },
  { num: 15, key: "tipo_punto_venta", name: "Tipos Punto de Venta", soap: "sincronizarParametricaTipoPuntoVenta", tabla: "sin_catalogos", tipo: "extra" },
  { num: 16, key: "tipo_factura", name: "Tipos de Factura", soap: "sincronizarParametricaTiposFactura", tabla: "sin_catalogos", tipo: "crit" },
  { num: 17, key: "unidad_medida", name: "Unidades de Medida", soap: "sincronizarParametricaUnidadMedida", tabla: "sin_catalogos", tipo: "crit" },
] as const;

const badge = (state: string) => {
  const s = state.toUpperCase();
  if (["RECHAZADA", "SOAP_ERROR", "ERROR_CONEXION", "RECHAZADO"].includes(s)) return "bg-red-100 text-red-800";
  if (["ENVIADA", "VALIDADA", "COMPLETADO", "CONFIRMADO"].includes(s)) return "bg-emerald-100 text-emerald-800";
  if (["EN_PAQUETE", "FINALIZADO"].includes(s)) return "bg-blue-100 text-blue-800";
  return "bg-amber-100 text-amber-800";
};
const sectionCls = "rounded-[10px] border border-slate-200 bg-white p-4 shadow-sm";
const thCls = "border border-slate-200 px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide";
const tdCls = "border border-slate-200 px-2.5 py-1.5 align-middle";
const modalSelect = "w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none";
const modalLabel = "mb-1 block text-[11px] font-semibold uppercase text-slate-500";

function Overlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/55" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="gg-siat-modal relative w-[92%] min-w-[340px] max-w-[460px] rounded-xl bg-white p-6 shadow-2xl">
        <button type="button" aria-label="Cerrar" onClick={onClose} className="absolute right-3.5 top-2.5 text-xl leading-none text-slate-400 hover:text-slate-700">×</button>
        {children}
      </div>
    </div>
  );
}

export default function SiatPanelPage() {
  const [data, setData] = useState<Panel | null>(null);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState<Tab>("pend");
  const [soapTab, setSoapTab] = useState<"facturas" | "catalogos">("facturas");
  const [cmapTab, setCmapTab] = useState<"all" | "crit" | "extra">("all");
  const [cmapSel, setCmapSel] = useState<number | null>(null);
  const [modal, setModal] = useState<null | "cuis" | "cufd" | "paquete" | "evento">(null);
  const [modalMsg, setModalMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [sector, setSector] = useState("1");
  const [pv, setPv] = useState("0");
  const [cantidad, setCantidad] = useState("500");
  const [motivo, setMotivo] = useState("1");
  const [eventPv, setEventPv] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/siat/contingencias", { cache: "no-store" });
      const result = await response.json() as Panel & { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo cargar el panel SIAT.");
      setData(result);
      setLoadError("");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Error al cargar resumen");
      toast("Error al cargar resumen", "error");
    }
  }, []);
  useEffect(() => {
    const first = setTimeout(() => { void load(); }, 0);
    const timer = setInterval(() => { void load(); }, 60000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [load]);

  function refreshAll() {
    void load();
    window.dispatchEvent(new Event("orbix:siat-panel-refresh"));
  }
  function openModal(kind: "cuis" | "cufd" | "paquete" | "evento") { setModalMsg(""); setBusy(false); setModal(kind); }
  async function runSiatAction(accion: string, body: Record<string, unknown>) {
    setBusy(true); setModalMsg("");
    try {
      const response = await fetch("/api/siat/contingencias", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion, ...body }) });
      const result = await response.json() as { success: boolean; error?: string };
      if (!result.success) { setModalMsg(result.error || "No se pudo completar la acción."); toast(`Error: ${result.error || "No se pudo completar la acción."}`, "error"); }
    } catch (error) {
      const text = error instanceof Error ? error.message : "Error de red";
      setModalMsg(`Error de red: ${text}`); toast(`Error de red: ${text}`, "error");
    } finally { setBusy(false); }
  }
  async function deletePack(id: number) {
    if (!(await confirmDialog(`¿Anular el paquete #${id}?\nSolo se anulan paquetes no recibidos por SIAT.`))) return;
    const response = await fetch(`/api/siat/contingencias?id=${id}`, { method: "DELETE" });
    const result = await response.json() as { success: boolean; error?: string };
    toast(result.success ? `Paquete #${id} anulado correctamente.` : `Error: ${result.error || "No se pudo anular"}`, result.success ? "success" : "error");
    refreshAll();
  }
  async function sendPack(id: number) {
    if (!(await confirmDialog(`¿Enviar el paquete #${id} al SIAT ahora?`))) return;
    toast(`Enviando paquete #${id} al SIAT...`, "info");
    const response = await fetch("/api/siat/contingencias", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: "enviar", id }) });
    const result = await response.json() as { success: boolean; error?: string };
    toast(`Paquete #${id} rechazado: ${result.error || "Error desconocido"}`, "error");
  }

  const r = data?.resumen;
  const tabBtn = (id: Tab, label: string, active: string) => (
    <button type="button" onClick={() => setTab(id)}
      className={`rounded-md border-[1.5px] px-3 py-1.5 text-xs ${tab === id ? `${active} font-bold` : "border-slate-200 bg-white font-semibold text-slate-600"}`}>{label}</button>
  );
  const cats = CATS.filter((c) => cmapTab === "all" || (cmapTab === "crit" ? c.tipo === "crit" : c.tipo !== "crit"));
  const catCount = (key: string) => key === "productos_servicios" ? data?.estado.productos_servicios ?? null : data?.estado.catalogos_parametricos.find((x) => x.catalogo === key)?.total ?? null;
  const catColor = { crit: "border-l-[3px] border-l-emerald-600", extra: "border-l-[3px] border-l-violet-600", spec: "border-l-[3px] border-l-blue-600" } as const;
  const catBadge = { crit: "bg-emerald-100 text-emerald-800", extra: "bg-violet-100 text-violet-800", spec: "bg-blue-100 text-blue-800" } as const;
  const sel = CATS.find((c) => c.num === cmapSel);
  const est = data?.estado;
  const pct = est && est.productos_total > 0 ? Math.round((est.productos_homologados / est.productos_total) * 100) : 0;

  return (
    <div className="flex flex-col gap-3 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] px-5 py-3.5 text-white" style={{ background: "linear-gradient(135deg,#1e293b 0%,var(--orbix-brand) 100%)" }}>
        <div>
          <h5 className="m-0 text-[15px] font-bold">Contingencias SIAT — Envío por Paquete</h5>
          <small className="text-[11px] opacity-80">{!r ? "Cargando CUFD activo..." : r.cufd_activo ? `CUFD activo: ${r.cufd_activo}` : "Sin CUFD activo"}</small>
        </div>
        <div className="gg-actions flex flex-wrap items-center gap-2">
          <button type="button" title="Solicitar un nuevo CUIS a SIAT ahora (también renueva CUFD)" onClick={() => openModal("cuis")} className="rounded-lg border-[1.5px] border-white/45 bg-white/15 px-4 py-2 text-[13px] font-bold">Renovar CUIS</button>
          <button type="button" title="Solicitar un nuevo CUFD a SIAT ahora" onClick={() => { openModal("cufd"); void runSiatAction("renovar-cufd", {}); }} className="rounded-lg border-[1.5px] border-white/45 bg-white/15 px-4 py-2 text-[13px] font-bold">Renovar CUFD</button>
          <button type="button" title="Agrupa facturas PENDIENTE en un paquete según sector y punto de venta" onClick={() => openModal("paquete")} className="rounded-lg bg-[var(--orbix-brand)] px-4 py-2 text-[13px] font-bold text-white">Generar Paquete</button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[["Pendientes de envío", r?.pendientes, "text-amber-700"], ["En paquete", r?.en_paquete, "text-blue-700"], ["Enviadas a SIAT", r?.enviadas, "text-emerald-700"]].map(([label, value, color]) => (
          <div key={String(label)} className="rounded-[10px] border-[1.5px] border-slate-200 bg-white px-3.5 py-2.5 text-center shadow-sm">
            <div className={`text-[26px] font-extrabold leading-tight ${color}`}>{value ?? "—"}</div>
            <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
          </div>
        ))}
      </div>

      {r && (r.evento_activo ? (
        <div className="flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-100 px-3.5 py-2 text-xs font-semibold text-emerald-900">
          <span className="inline-block size-2 shrink-0 animate-pulse rounded-full bg-green-500" />
          <span><b>Evento SIAT activo:</b> #{r.evento_activo.id} — {r.evento_activo.nombre} &nbsp;|&nbsp; Código recepción: <code className="text-[11px]">{r.evento_activo.codigo_recepcion}</code> &nbsp;|&nbsp; Estado: {r.evento_activo.estado}</span>
        </div>
      ) : (
        <div className="flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-100 px-3.5 py-2 text-xs font-semibold text-amber-900">
          <span><b>Sin evento SIAT confirmado para el CUFD activo.</b> Para enviar paquetes primero debes registrar un Evento Significativo (ETAPA V).</span>
        </div>
      ))}

      <div className="gg-siat-tabs flex gap-2">
        {tabBtn("pend", "Facturas Pendientes", "border-amber-200 bg-amber-100 text-amber-800")}
        {tabBtn("packs", "Historial Paquetes", "border-blue-200 bg-blue-100 text-blue-800")}
        {tabBtn("events", "Eventos SIAT", "border-emerald-200 bg-emerald-50 text-emerald-800")}
        {tabBtn("estado", "Estado del Sistema", "border-blue-200 bg-blue-50 text-blue-700")}
        <button type="button" onClick={refreshAll} className="ml-auto rounded-md border border-slate-200 bg-slate-100 px-3 py-1.5 text-[11px] font-semibold text-slate-600">Refrescar</button>
      </div>

      {loadError && !data && <div className={`${sectionCls} text-center text-red-600`}>Error: {loadError}</div>}
      {!data && !loadError && <div className={`${sectionCls} p-7 text-center text-slate-400`}>Cargando...</div>}

      {data && tab === "pend" && (
        <div className={sectionCls}>
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h6 className="m-0 text-[13px] font-bold text-slate-800">Facturas pendientes de envío al SIAT</h6>
            <BotonesExportar informe={() => ({
              title: "Facturas pendientes SIAT",
              tables: [{ headers: ["N° Factura", "Fecha Emisión", "Total", "Estado SIAT", "Origen", "CUF"], rows: data.pendientes.map((f) => [f.numero ?? f.id, f.fecha ?? "", f.total.toFixed(2), f.estado_siat ?? f.estado ?? "", f.listo ? "Listo" : "Offline", f.cuf ?? ""]) }],
            })} />
          </div>
          {!data.pendientes.length ? <div className="p-7 text-center text-slate-400">No hay facturas pendientes de envío</div> : (() => {
            const offline = data.pendientes.filter((f) => !f.listo).length;
            const listos = data.pendientes.length - offline;
            return (
              <>
                <div className="mb-2 text-xs text-slate-500">
                  {data.pendientes.length} factura(s) pendiente(s)
                  {offline > 0 && <span className="font-semibold text-amber-800"> — {offline} offline (emitidas sin conexión): para incluirlas en un paquete, primero deben prepararse sus XML.</span>}
                  {listos > 0 && <span className="font-semibold text-emerald-800"> — {listos} listas para empaquetar directamente.</span>}
                </div>
                <div className="overflow-x-auto"><table className="gg-stack w-full border-collapse text-xs"><thead><tr>
                  <th className={thCls}>CUF</th><th className={thCls}>N° Factura</th><th className={thCls}>Fecha Emisión</th><th className={`${thCls} text-right`}>Total</th><th className={thCls}>Estado SIAT</th><th className={`${thCls} text-center`}>Origen</th>
                </tr></thead><tbody>
                  {data.pendientes.map((f) => (
                    <tr key={f.id} className={f.listo ? "hover:bg-slate-50" : "bg-amber-50"}>
                      <td data-label="CUF" className={tdCls}>{f.cuf ? <code className="text-[10px]">{f.cuf.slice(0, 20)}...</code> : <span className="text-[10px] text-slate-400">Sin CUF</span>}</td>
                      <td data-label="N° Factura" className={tdCls}>{f.numero ?? f.id}</td>
                      <td data-label="Emisión" className={tdCls}>{f.fecha ?? "—"}</td>
                      <td data-label="Total" className={`${tdCls} text-right`}>Bs.&nbsp;{f.total.toFixed(2)}</td>
                      <td data-label="Estado SIAT" className={tdCls}><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${f.estado_siat ? badge(f.estado_siat) : "bg-slate-100 text-slate-500"}`}>{f.estado_siat ?? f.estado ?? "—"}</span></td>
                      <td data-label="Origen" className={`${tdCls} text-center text-[10px] font-semibold ${f.listo ? "text-emerald-800" : "text-amber-800"}`} title={f.listo ? undefined : "Falló la emisión en tiempo real — necesita preparación de XML antes de empaquetar"}>{f.listo ? "Listo" : "Offline"}</td>
                    </tr>
                  ))}
                </tbody></table></div>
              </>
            );
          })()}
        </div>
      )}

      {data && tab === "packs" && (
        <div className={sectionCls}>
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h6 className="m-0 text-[13px] font-bold text-slate-800">Historial de paquetes</h6>
            <BotonesExportar informe={() => ({
              title: "Historial de paquetes SIAT",
              tables: [{ headers: ["Paquete", "Facturas", "Generado", "Enviado", "Estado", "Cód. Recepción", "Error"], rows: data.paquetes.map((p) => [`#${p.id}`, p.cantidad_facturas, p.fecha_generacion ?? "", p.fecha_envio ?? "", p.estado_paquete, p.codigo_recepcion ?? "", p.mensaje_error ?? ""]) }],
            })} />
          </div>
          {!data.paquetes.length ? <div className="p-7 text-center text-slate-400">No hay paquetes registrados aún</div> : (
            <div className="overflow-x-auto"><table className="gg-stack w-full border-collapse text-xs"><thead><tr>
              <th className={thCls}>Paquete</th><th className={thCls}>Facturas</th><th className={thCls}>Generado</th><th className={thCls}>Enviado</th><th className={thCls}>Estado</th><th className={thCls}>Cód. Recepción</th><th className={thCls} />
            </tr></thead><tbody>
              {data.paquetes.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td data-label="Paquete" className={`${tdCls} text-center font-bold`}>#{p.id}</td>
                  <td data-label="Facturas" className={`${tdCls} text-center`}>{p.cantidad_facturas}</td>
                  <td data-label="Generado" className={tdCls}>{p.fecha_generacion ?? "—"}</td>
                  <td data-label="Enviado" className={tdCls}>{p.fecha_envio ?? "—"}</td>
                  <td data-label="Estado" className={tdCls}><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge(p.estado_paquete)}`}>{p.estado_paquete}</span>
                    {p.mensaje_error && <div className="mt-0.5 text-[10px] text-red-800">{p.mensaje_error.slice(0, 60)}{p.mensaje_error.length > 60 ? "..." : ""}</div>}</td>
                  <td data-label="Recepción" className={`${tdCls} break-all text-[10px]`}>{p.codigo_recepcion ?? "—"}</td>
                  <td className={`${tdCls} whitespace-nowrap`}>
                    {(p.estado_paquete === "pendiente" || p.esReintentable) && <button type="button" onClick={() => void sendPack(p.id)} className="rounded-md bg-blue-700 px-3 py-1 text-[11px] font-bold text-white">Enviar</button>}
                    {!p.codigo_recepcion && <button type="button" title="Anular paquete no enviado" onClick={() => void deletePack(p.id)} className="ml-1 rounded-md bg-red-900 px-3 py-1 text-[11px] font-bold text-white">Anular</button>}
                  </td>
                </tr>
              ))}
            </tbody></table></div>
          )}
        </div>
      )}

      {data && tab === "events" && (
        <div className={sectionCls}>
          <div className="mb-2 flex items-center justify-between">
            <h6 className="m-0 text-[13px] font-bold text-slate-800">Eventos significativos SIAT</h6>
            <BotonesExportar className="ml-auto mr-2" informe={() => ({
              title: "Eventos significativos SIAT",
              tables: [{ headers: ["ID", "Tipo Evento", "Estado", "Cód. Recepción SIAT", "CUFD Evento", "Fecha Inicio"], rows: data.eventos.map((e) => [`#${e.id}`, e.nombre, e.estado_evento, e.codigo_recepcion ?? "Sin código", e.cufd_evento ?? "", e.fecha_inicio ?? ""]) }],
            })} />
            <button type="button" onClick={() => openModal("evento")} className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white">Registrar Evento</button>
          </div>
          {!data.eventos.length ? <div className="p-7 text-center text-slate-400">No hay eventos registrados</div> : (
            <div className="overflow-x-auto"><table className="gg-stack w-full border-collapse text-xs"><thead><tr>
              <th className={thCls}>ID</th><th className={thCls}>Tipo Evento</th><th className={thCls}>Estado</th><th className={thCls}>Cód. Recepción SIAT</th><th className={thCls}>CUFD Evento</th><th className={thCls}>Fecha Inicio</th>
            </tr></thead><tbody>
              {data.eventos.map((e) => (
                <tr key={e.id} className="hover:bg-slate-50">
                  <td data-label="ID" className={`${tdCls} text-center font-bold`}>#{e.id}</td>
                  <td data-label="Tipo" className={tdCls}>{e.nombre}</td>
                  <td data-label="Estado" className={tdCls}><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge(e.estado_evento)}`}>{e.estado_evento}</span></td>
                  <td data-label="Recepción" className={`${tdCls} break-all text-[10px]`}>{e.codigo_recepcion ?? <span className="text-slate-400">Sin código</span>}</td>
                  <td data-label="CUFD" className={`${tdCls} text-[10px]`}>{e.cufd_evento ?? "—"}</td>
                  <td data-label="Inicio" className={tdCls}>{e.fecha_inicio ?? "—"}</td>
                </tr>
              ))}
            </tbody></table></div>
          )}
        </div>
      )}

      {data && tab === "estado" && est && (
        <div className={sectionCls}>
          <div className="mb-2 flex items-center justify-between">
            <h6 className="m-0 text-[13px] font-bold text-slate-800">Estado del Sistema SIAT</h6>
            <button type="button" onClick={refreshAll} className="rounded-lg bg-blue-700 px-3 py-1 text-xs font-bold text-white">Actualizar datos</button>
          </div>
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">Sincronización automática — cuándo ocurre</p>
          <div className="mb-3 grid grid-cols-[repeat(auto-fill,minmax(195px,1fr))] gap-2">
            <div className="rounded-lg border-[1.5px] border-green-200 bg-green-50 p-2.5"><div className="text-[11px] font-bold">Cron diario 06:00 AM</div><div className="mt-0.5 text-[10px] text-slate-500">Todos los 17 catálogos + productos/servicios</div><code className="mt-1 inline-block rounded bg-black/5 px-1.5 text-[9px]">siat:sincronizar-catalogos --force</code></div>
            <div className="rounded-lg border-[1.5px] border-blue-200 bg-blue-50 p-2.5"><div className="text-[11px] font-bold">Al crear un producto</div><div className="mt-0.5 text-[10px] text-slate-500">Re-sincroniza <em>Productos y Servicios SIAT</em> para que el nuevo producto pueda homologarse de inmediato</div><code className="mt-1 inline-block rounded bg-black/5 px-1.5 text-[9px]">sincronizarListaProductosServicios()</code></div>
            <div className="rounded-lg border-[1.5px] border-purple-200 bg-purple-50 p-2.5"><div className="text-[11px] font-bold">Manual desde Homologación</div><div className="mt-0.5 text-[10px] text-slate-500">Botón &quot;Sincronizar Catálogo&quot; en /siat/homologacion</div><code className="mt-1 inline-block rounded bg-black/5 px-1.5 text-[9px]">POST /api/siat/sincronizar-catalogos</code></div>
          </div>

          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">Exactamente qué se envía al SIAT</p>
          <div className="flex overflow-hidden rounded-t-lg border border-slate-200">
            <button type="button" onClick={() => setSoapTab("facturas")} className={`flex-1 px-3 py-2 text-xs font-bold ${soapTab === "facturas" ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-500"}`}>Envío de FACTURAS</button>
            <button type="button" onClick={() => setSoapTab("catalogos")} className={`flex-1 border-l border-slate-200 px-3 py-2 text-xs font-bold ${soapTab === "catalogos" ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-500"}`}>Sincronización de CATÁLOGOS</button>
          </div>
          <div className="mb-3 rounded-b-lg border border-t-0 border-slate-200 p-3.5">
            {soapTab === "facturas" ? (
              <>
                {data.config ? (
                  <div className="mb-3 grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2">
                    {[["Método SOAP", "recepcionFactura()"], ["NIT", data.config.nit], ["codigoSistema", data.config.codigo_sistema], ["codigoAmbiente", `${data.config.ambiente} — ${data.config.ambiente === 1 ? "Producción" : "Piloto/Certificación"}`],
                      ["Sucursal / PV", `Sucursal ${data.config.sucursal} · PV ${data.config.pv}`], ["Modalidad / Emisión", `Modalidad ${data.config.modalidad}`], ["CUIS activo", data.config.cuis ?? "—"], ["CUFD activo", data.config.cufd ?? "—"]].map(([k, v]) => (
                      <div key={k} className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5"><div className="mb-0.5 text-[9.5px] uppercase tracking-wide text-slate-400">{k}</div><div className="break-all text-xs">{v}</div></div>
                    ))}
                  </div>
                ) : <div className="mb-3 text-xs text-slate-400">Sin configuración SIAT.</div>}
                <div className="mb-1.5 text-[11px] font-bold text-blue-700">Envelope SOAP — XML exacto que se envía por la red</div>
                <div className="rounded-lg bg-slate-900 p-3.5 font-mono text-[11px] italic text-slate-500">No disponible: ORBIX aún no tiene la integración SOAP con el SIN.</div>
                <div className="mt-2 text-[10px] text-slate-500"><Link href="/siat/inspector" className="gg-link ml-2 text-blue-700">Ver histórico de envíos →</Link></div>
              </>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {[["codigoAmbiente", data.config ? String(data.config.ambiente) : "—"], ["nit", data.config?.nit ?? "—"], ["codigoSistema", data.config?.codigo_sistema ?? "—"], ["codigoSucursal", data.config?.sucursal ?? "0"], ["codigoPuntoVenta", "0 y 1 (2 pruebas × catálogo)"], ["cuis (activo)", data.config?.cuis ?? "—"]].map(([k, v]) => (
                  <div key={k} className="rounded-md border-[1.5px] border-slate-200 bg-slate-50 px-2.5 py-1.5"><div className="font-mono text-[9px] font-bold uppercase text-slate-500">{k}</div><div className="text-[11px]">{v}</div></div>
                ))}
                <div className="basis-full rounded-md bg-slate-50 p-2.5 text-[11px] text-slate-500">Los catálogos usan métodos como <code>sincronizarParametricaTiposFactura()</code>, <code>sincronizarListaProductosServicios()</code>, etc. Cada método recibe los mismos parámetros de autenticación. Ver detalle en el mapa de 17 catálogos más abajo.</div>
              </div>
            )}
          </div>

          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">Estado en tiempo real — registros en BD</p>
          <div className="mb-2.5 flex flex-wrap gap-2">
            <div className="min-w-[110px] rounded-lg border-[1.5px] border-slate-200 bg-white px-3.5 py-2 text-center"><div className="text-[22px] font-extrabold leading-tight text-blue-700">{est.catalogos_parametricos.length}</div><div className="mt-0.5 text-[9px] uppercase tracking-wide text-slate-500">Catálogos en BD</div></div>
            <div className="min-w-[110px] rounded-lg border-[1.5px] border-slate-200 bg-white px-3.5 py-2 text-center"><div className="text-[22px] font-extrabold leading-tight text-violet-600">{est.productos_servicios}</div><div className="mt-0.5 text-[9px] uppercase tracking-wide text-slate-500">Productos SIAT</div></div>
            <div className="min-w-[110px] rounded-lg border-[1.5px] border-slate-200 bg-white px-3.5 py-2 text-center"><div className={`text-[22px] font-extrabold leading-tight ${pct === 100 ? "text-emerald-700" : pct > 50 ? "text-blue-700" : "text-amber-800"}`}>{est.productos_homologados}/{est.productos_total}</div><div className="mt-0.5 text-[9px] uppercase tracking-wide text-slate-500">Homologados</div><div className="my-1 h-[7px] overflow-hidden rounded bg-slate-200"><div className="h-full rounded bg-emerald-600" style={{ width: `${pct}%` }} /></div></div>
            <div className="flex items-center rounded-lg border-[1.5px] border-slate-200 bg-white px-3.5 py-2"><div>
              {pct < 100 ? <Link href="/siat/homologacion" className="gg-link text-[11px] font-semibold text-blue-700">Ir a Homologación</Link> : <span className="text-[11px] font-semibold text-emerald-700">Todos los productos homologados</span>}
              <div className="mt-0.5 text-[10px] text-slate-400">Última sync: {est.ultima_sync ?? "Nunca"}</div></div></div>
          </div>
          {est.catalogos_parametricos.length > 0 && (
            <BotonesExportar className="mb-2 justify-end" informe={() => ({
              title: "Catálogos SIAT",
              tables: [{ headers: ["Catálogo", "Registros", "Última sync"], rows: est.catalogos_parametricos.map((c) => [c.catalogo, c.total, c.ultima_sync ?? ""]) }],
            })} />
          )}
          {est.catalogos_parametricos.length > 0 && (
            <div className="overflow-x-auto"><table className="gg-stack w-full border-collapse text-[11px]"><thead><tr><th className={thCls}>Catálogo (BD)</th><th className={`${thCls} text-center`}>Registros</th><th className={thCls}>Última sync</th></tr></thead><tbody>
              {est.catalogos_parametricos.map((c) => (
                <tr key={c.catalogo}><td data-label="Catálogo" className={`${tdCls} font-mono text-[10px] text-slate-600`}>{c.catalogo}</td><td data-label="Registros" className={`${tdCls} text-center text-[13px] font-extrabold ${c.total > 0 ? "text-emerald-700" : "text-amber-800"}`}>{c.total}</td><td data-label="Última sync" className={`${tdCls} text-[10px] text-slate-400`}>{c.ultima_sync ?? "—"}</td></tr>
              ))}
            </tbody></table></div>
          )}

          <p className="mb-1.5 mt-3.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">17 catálogos — método SOAP y tabla destino <span className="font-normal">(click para detalle)</span></p>
          <div className="mb-2 flex gap-1">
            {([["all", "Todos (17)"], ["crit", "Críticos para facturación (10)"], ["extra", "Adicionales SIAT (7)"]] as const).map(([id, label]) => (
              <button key={id} type="button" onClick={() => { setCmapTab(id); setCmapSel(null); }} className={`rounded-md border-[1.5px] px-2.5 py-1 text-[10px] font-semibold ${cmapTab === id ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 bg-white text-slate-500"}`}>{label}</button>
            ))}
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(185px,1fr))] gap-1.5">
            {cats.map((c) => {
              const count = catCount(c.key);
              return (
                <div key={c.num} onClick={() => setCmapSel(cmapSel === c.num ? null : c.num)} className={`cursor-pointer rounded-[7px] border-[1.5px] bg-white px-2.5 py-2 hover:border-blue-400 hover:bg-blue-50 ${catColor[c.tipo]} ${cmapSel === c.num ? "border-blue-400 bg-blue-50" : "border-slate-200"}`}>
                  {count != null && <span className={`float-right text-[10px] font-extrabold ${count > 0 ? "text-emerald-700" : "text-amber-800"}`}>{count}</span>}
                  <span className={`mr-1 inline-block size-[15px] rounded-full text-center align-middle text-[8px] font-extrabold leading-[15px] ${catBadge[c.tipo]}`}>{c.num}</span>
                  <span className="align-middle text-[10px] font-bold text-slate-800">{c.name}</span>
                  <div className="mt-0.5 font-mono text-[9px] text-slate-400">{c.key}</div>
                  <span className="mt-0.5 block break-all rounded bg-blue-50 px-1 py-0.5 font-mono text-[8px] text-blue-700">{c.soap}()</span>
                  <div className="mt-0.5 text-[9px] text-slate-500">→ <span className="rounded bg-slate-100 px-1 font-mono">{c.tabla}</span></div>
                </div>
              );
            })}
          </div>
          {sel && (
            <div className="mt-2 rounded-lg border-[1.5px] border-blue-200 bg-white p-3">
              <div className="flex items-center justify-between"><strong className="text-xs">#{sel.num} — {sel.name}</strong>{catCount(sel.key) != null && <span className={`font-bold ${(catCount(sel.key) ?? 0) > 0 ? "text-emerald-700" : "text-amber-800"}`}>{catCount(sel.key)} registros en BD</span>}</div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <div className="rounded border border-slate-200 bg-slate-50 px-2 py-1"><div className="text-[8px] font-bold uppercase text-slate-400">Método SOAP</div><div className="font-mono text-[9px]">{sel.soap}()</div></div><span className="text-slate-400">→</span>
                <div className="rounded border border-slate-200 bg-slate-50 px-2 py-1"><div className="text-[8px] font-bold uppercase text-slate-400">Parámetros</div><div className="font-mono text-[9px]">codigoSistema · cuis · codigoSucursal · codigoPuntoVenta</div></div><span className="text-slate-400">→</span>
                <div className="rounded border border-emerald-600 bg-emerald-50 px-2 py-1"><div className="text-[8px] font-bold uppercase text-slate-400">Guardado en</div><div className="font-mono text-[9px] text-emerald-800">{sel.tabla}</div></div>
              </div>
              <div className="mt-2 text-[10px] text-slate-500">Pruebas en portal SIAT: PV 0 + PV 1 = <strong>2 pruebas</strong> por este catálogo</div>
            </div>
          )}
        </div>
      )}

      {modal === "cuis" && (
        <Overlay onClose={() => setModal(null)}>
          {!busy && !modalMsg ? (
            <div className="py-2 text-center">
              <p className="mb-4 text-sm text-slate-700">¿Para qué punto de venta deseas renovar CUIS?</p>
              <div className="flex justify-center gap-3">
                {[0, 1].map((n) => <button key={n} type="button" onClick={() => void runSiatAction("renovar-cuis", { pv: n })} className="min-w-[100px] rounded-lg bg-blue-800 px-6 py-2.5 text-[13px] font-bold text-white">PV {n}</button>)}
              </div>
            </div>
          ) : busy ? <p className="py-4 text-center text-[13px] text-slate-700">Renovando CUIS + CUFD…</p> : (
            <div className="text-center"><p className="mb-2.5 text-sm font-bold text-red-600">Error al renovar CUIS</p><p className="mb-4 text-xs text-slate-500">{modalMsg}</p><button type="button" onClick={() => setModal(null)} className="w-full rounded-[7px] bg-slate-200 py-2 text-[13px] font-bold text-slate-700">Cerrar</button></div>
          )}
        </Overlay>
      )}
      {modal === "cufd" && (
        <Overlay onClose={() => setModal(null)}>
          {busy || !modalMsg ? <p className="py-4 text-center text-[13px] text-slate-700">Conectando con SIAT…</p> : (
            <div className="text-center"><p className="mb-2.5 text-sm font-bold text-red-600">Error al renovar CUFD</p><p className="mb-4 text-xs text-slate-500">{modalMsg}</p><button type="button" onClick={() => setModal(null)} className="w-full rounded-[7px] bg-slate-200 py-2 text-[13px] font-bold text-slate-700">Cerrar</button></div>
          )}
        </Overlay>
      )}
      {modal === "paquete" && (
        <Overlay onClose={() => setModal(null)}>
          <h6 className="mb-4 text-sm font-bold text-slate-800">Generar Paquete de Contingencia</h6>
          <div className="mb-3 grid grid-cols-2 gap-2">
            <div><label className={modalLabel}>Sector documento <span className="text-rose-600">*</span></label><select className={modalSelect} value={sector} onChange={(e) => setSector(e.target.value)}><option value="1">Sector 1 — Compra/Venta</option><option value="35">Sector 35 — Compra Venta General</option></select></div>
            <div><label className={modalLabel}>Punto de venta <span className="text-rose-600">*</span></label><select className={modalSelect} value={pv} onChange={(e) => setPv(e.target.value)}><option value="0">PV 0 — Sucursal principal</option><option value="1">PV 1</option></select></div>
          </div>
          <div className="mb-4"><label className={modalLabel}>Cantidad máxima de facturas <span className="text-rose-600">*</span></label>
            <select className={modalSelect} value={cantidad} onChange={(e) => setCantidad(e.target.value)}><option value="499">Menos de 500 (≤ 499)</option><option value="500">Igual a 500</option><option value="1000">Máximo 1000</option></select>
            <div className="mt-1 text-[10px] text-slate-500">Casos SIAT: &quot;igual a 500&quot; → PV 1 | &quot;menor a 500&quot; → PV 0</div></div>
          {modalMsg && <div className="mb-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800"><b>Error:</b> {modalMsg}</div>}
          <button type="button" disabled={busy} onClick={() => void runSiatAction("generar-paquete", { codigo_documento_sector: Number(sector), codigo_punto_venta: Number(pv), cantidad: Number(cantidad) })} className="w-full rounded-[7px] bg-[var(--orbix-brand)] py-2.5 text-[13px] font-bold text-white disabled:opacity-50">{busy ? "Generando..." : modalMsg ? "Reintentar" : "Generar Paquete"}</button>
        </Overlay>
      )}
      {modal === "evento" && (
        <Overlay onClose={() => setModal(null)}>
          <h6 className="mb-4 text-sm font-bold text-slate-800">Registrar Evento Significativo</h6>
          <div className="mb-3.5"><label className={modalLabel}>Tipo de evento (motivo) <span className="text-rose-600">*</span></label>
            <select className={modalSelect} value={motivo} onChange={(e) => setMotivo(e.target.value)}>
              <option value="1">1 — Corte del Servicio de Internet</option><option value="2">2 — Inaccesibilidad al Servicio Web del SIN</option><option value="3">3 — Ingreso a Zonas sin Internet (despliegue PV)</option>
              <option value="4">4 — Venta en Lugares sin Internet</option><option value="5">5 — Virus Informático o Falla de Software</option><option value="6">6 — Cambio de Infraestructura o Falla de Hardware</option><option value="7">7 — Corte de Suministro de Energía Eléctrica</option>
            </select></div>
          <div className="mb-4"><label className={modalLabel}>Punto de venta</label>
            <select className={modalSelect} value={eventPv} onChange={(e) => setEventPv(e.target.value)}><option value="">El configurado en el sistema</option><option value="0">PV 0 (Sucursal principal)</option><option value="1">PV 1</option></select></div>
          {modalMsg && <div className="mb-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800"><b>Error:</b> {modalMsg}</div>}
          <button type="button" disabled={busy} onClick={() => void runSiatAction("registrar-evento", { codigo_motivo: Number(motivo), ...(eventPv !== "" ? { codigo_punto_venta: Number(eventPv) } : {}) })} className="w-full rounded-[7px] bg-blue-700 py-2.5 text-[13px] font-bold text-white disabled:opacity-50">{busy ? "Registrando en SIAT…" : modalMsg ? "Reintentar" : "Registrar en SIAT"}</button>
        </Overlay>
      )}
    </div>
  );
}
