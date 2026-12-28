"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, Clock, Inbox, Layers, RefreshCw, Send, Terminal, X } from "lucide-react";
import { toast } from "@/lib/notify";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { BotonesExportar } from "@/components/exportar";

type PendingInvoice = {
  id: number;
  number: string | null;
  date: string;
  state: string;
  siatState: string | null;
  amount: number;
  customer: string | null;
  nitCi: string | null;
  branch: string;
  sector: number;
};
type SiatPackage = {
  id: number;
  codigoEmision: number;
  cantidadFacturas: number;
  cantidadProcesadas: number;
  cantidadExitosas: number;
  cantidadRechazadas: number;
  codigoRecepcion: string | null;
  estadoPaquete: string;
  estadoEnvio: string;
  intentosEnvio: number;
  proximoReintento: string | null;
  sector: number | null;
  createdAt: string;
  updatedAt: string;
};
type LoteDetail = { id: number; estado: string; cantidad: number; codigoRecepcion: string | null; params: Record<string, unknown> | null; soapRequest: string | null; soapResponse: string | null; respuesta: unknown };
type MassData = {
  cufdActivo: string | null;
  puntoVenta: string;
  summary: { pending: number; sent: number; packages: number; failedPackages: number };
  pendingInvoices: PendingInvoice[];
  packages: SiatPackage[];
};

const dateTime = new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/La_Paz" });

const paramLabels: Record<string, string> = {
  codigoAmbiente: "Ambiente", codigoEmision: "Tipo Emisión", codigoModalidad: "Modalidad", codigoSistema: "Sistema",
  codigoSucursal: "Sucursal", codigoPuntoVenta: "Punto Venta", codigoDocumentoSector: "Sector", tipoFacturaDocumento: "Tipo Factura",
  nit: "NIT", cuis: "CUIS", cufd: "CUFD", cantidadFacturas: "Cantidad", hashArchivo: "Hash Archivo", fechaEnvio: "Fecha Envío",
};
function badgeClass(state: string | null) {
  const value = (state ?? "").toLowerCase();
  if (value === "completado" || value === "emitida") return "bg-emerald-100 text-emerald-800";
  if (value === "validado") return "bg-blue-100 text-blue-800";
  if (value === "rechazado") return "bg-red-100 text-red-800";
  return "bg-amber-100 text-amber-800";
}
const detailTabs = [["params", "Parámetros"], ["request", "XML Request"], ["response", "XML Response"], ["parsed", "Respuesta"]] as const;

function BodyPortal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body);
}

export default function SiatMassEmissionPage() {
  const touchLayout = useTouchLayout();
  const [data, setData] = useState<MassData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"pend" | "lotes">("pend");
  const [sendOpen, setSendOpen] = useState(false);
  const [sector, setSector] = useState("1");
  const [pv, setPv] = useState("0");
  const [quantity, setQuantity] = useState("1000");
  const [sendMsg, setSendMsg] = useState<{ text: string; type: "error" | "info" } | null>(null);
  const [detail, setDetail] = useState<LoteDetail | "loading" | "error" | null>(null);
  const [detailTab, setDetailTab] = useState<(typeof detailTabs)[number][0]>("params");

  async function loadData() {
    const response = await fetch("/api/siat/masiva", { cache: "no-store" });
    const result = await response.json() as MassData & { error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudo consultar la emisión masiva.");
    setData(result);
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/siat/masiva", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as MassData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo consultar la emisión masiva.");
        if (active) setData(result);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo consultar la emisión masiva.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function refresh() {
    setLoading(true); setError("");
    void loadData().catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : "No se pudo actualizar.")).finally(() => setLoading(false));
  }

  function openSend() { setSendMsg(null); setSendOpen(true); }

  function confirmSend() {
    const amount = parseInt(quantity, 10);
    if (!amount || amount < 1 || amount > 1000) { setSendMsg({ text: "Cantidad debe ser entre 1 y 1000", type: "error" }); return; }
    // El envío SOAP al SIN no está integrado en ORBIX: no se simula ningún envío fiscal.
    const text = "El envío masivo al SIAT no está disponible: falta la integración SOAP con el SIN.";
    setSendMsg({ text: `Error: ${text}`, type: "error" });
    toast(`Error: ${text}`, "error");
  }

  async function openDetail(id: number) {
    setDetail("loading"); setDetailTab("params");
    try {
      const response = await fetch(`/api/siat/masiva/${id}`, { cache: "no-store" });
      const result = await response.json() as LoteDetail & { error?: string };
      if (!response.ok) throw new Error(result.error);
      setDetail(result);
    } catch { setDetail("error"); }
  }

  const dash = (value: number | null) => (value === null ? "—" : value.toLocaleString("es-BO"));
  const fieldClass = "w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none";

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900 px-5 py-3.5 text-white">
        <div>
          <h1 className="flex items-center gap-2 text-[15px] font-bold"><Layers size={16} /> Emisión Masiva SIAT — Computarizada en Línea</h1>
          <small className="text-[11px] opacity-80">{loading && !data ? "Cargando CUFD activo..." : data?.cufdActivo ? `CUFD activo: ${data.cufdActivo}` : "CUFD no disponible"}</small>
        </div>
        <button type="button" onClick={openSend} title="Enviar lote de facturas PENDIENTE_SIAT al SIAT por emisión masiva" className="inline-flex items-center gap-2 rounded-lg bg-white/15 px-4 py-2 text-[13px] font-bold text-white hover:bg-white/25"><Send size={14} /> Enviar Lote Masivo</button>
      </header>

      <p className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><AlertTriangle size={17} className="shrink-0" /> ORBIX no genera ni envía paquetes fiscales ficticios. Esta pantalla muestra únicamente facturas pendientes y paquetes ya registrados.</p>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

      <section className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        {[
          ["Facturas pendientes", data ? data.summary.pending : null, "#b45309"],
          ["Lotes masivos", data ? data.summary.packages : null, "#1a5fa8"],
          ["Facturas enviadas", data ? data.summary.sent : null, "#1a7a3f"],
          ["Lotes con problema", data ? data.summary.failedPackages : null, "#b91c1c"],
        ].map(([label, count, color]) => <article key={String(label)} className="rounded-xl border-[1.5px] border-slate-200 bg-white px-3.5 py-2.5 text-center shadow-sm"><p className="text-[26px] font-extrabold leading-tight" style={{ color: String(color) }}>{dash(count as number | null)}</p><p className="text-[10px] uppercase tracking-wide text-slate-500">{label}</p></article>)}
      </section>

      <div className="gg-siat-tabs flex gap-2">
        <button type="button" onClick={() => setTab("pend")} className={`inline-flex items-center gap-1.5 rounded-md border-[1.5px] px-3 py-1.5 text-xs font-bold ${tab === "pend" ? "border-blue-200 bg-blue-100 text-blue-800" : "border-slate-200 bg-white font-semibold text-slate-600"}`}><Clock size={13} /> Facturas Pendientes</button>
        <button type="button" onClick={() => setTab("lotes")} className={`inline-flex items-center gap-1.5 rounded-md border-[1.5px] px-3 py-1.5 text-xs font-bold ${tab === "lotes" ? "border-blue-200 bg-blue-100 text-blue-800" : "border-slate-200 bg-white font-semibold text-slate-600"}`}><Inbox size={13} /> Historial Lotes</button>
        <button type="button" disabled={loading} onClick={refresh} className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-100 px-3 py-1.5 text-[11px] font-semibold text-slate-600 disabled:opacity-50"><RefreshCw size={12} /> Refrescar</button>
      </div>

      {loading && !data ? <p className="rounded-xl border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500">Cargando...</p> : data && tab === "pend" && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-1.5 text-[13px] font-bold text-slate-800"><Clock size={14} className="text-amber-700" /> Facturas pendientes de envío masivo</h2><span className="ml-auto mr-2 text-[11px] text-slate-500">{data.summary.pending} factura(s)</span>
          <BotonesExportar informe={() => ({
            title: "Facturas pendientes de envío masivo",
            tables: [{ headers: ["#", "N° Factura", "Cliente", "Fecha", "Sector", "PV", "Total", "Estado"], rows: data.pendingInvoices.map((invoice) => [invoice.id, invoice.number ?? "", invoice.customer ?? "", invoice.date.substring(0, 10), `S${invoice.sector}`, `PV${data.puntoVenta}`, invoice.amount.toFixed(2), invoice.state]) }],
          })} /></div>
          {data.pendingInvoices.length === 0 ? <p className="flex flex-col items-center gap-1.5 px-5 py-8 text-center text-[13px] text-slate-400"><CheckCircle2 size={26} className="text-emerald-700" /> Sin facturas pendientes</p> : (
            <>
              <div className={`gg-table-wrap overflow-x-auto ${touchLayout === "mobile" ? "hidden" : ""}`}><table className="w-full min-w-[850px] text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500"><tr>{["#", "N° Factura", "Cliente", "Fecha", "Sector", "PV", "Total", "Estado"].map((h) => <th key={h} className="px-2.5 py-2 font-semibold">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-100">{data.pendingInvoices.map((invoice) => <tr key={invoice.id} className="hover:bg-slate-50"><td className="px-2.5 py-2 text-slate-400">{invoice.id}</td><td className="px-2.5 py-2 font-semibold">{invoice.number ?? "—"}</td><td className="max-w-[150px] truncate px-2.5 py-2">{invoice.customer ?? "—"}</td><td className="px-2.5 py-2">{invoice.date.substring(0, 10)}</td><td className="px-2.5 py-2">S{invoice.sector}</td><td className="px-2.5 py-2">PV{data.puntoVenta}</td><td className="px-2.5 py-2">Bs {invoice.amount.toFixed(2)}</td><td className="px-2.5 py-2"><span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badgeClass(invoice.state)}`}>{invoice.state}</span></td></tr>)}</tbody>
              </table></div>
              {touchLayout === "mobile" && (
                <div className="gg-card-list">
                  {data.pendingInvoices.map((invoice) => (
                    <article key={invoice.id} className="gg-card">
                      <div className="gg-card-head"><h2>{invoice.number ?? "—"}</h2><span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badgeClass(invoice.state)}`}>{invoice.state}</span></div>
                      <dl className="gg-card-details">
                        <div><dt>#</dt><dd>{invoice.id}</dd></div>
                        <div><dt>Cliente</dt><dd>{invoice.customer ?? "—"}</dd></div>
                        <div><dt>Fecha</dt><dd>{invoice.date.substring(0, 10)}</dd></div>
                        <div><dt>Sector / PV</dt><dd>S{invoice.sector} / PV{data.puntoVenta}</dd></div>
                        <div><dt>Total</dt><dd>Bs {invoice.amount.toFixed(2)}</dd></div>
                      </dl>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {data && tab === "lotes" && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-2 flex items-center gap-1.5 text-[13px] font-bold text-slate-800"><Inbox size={14} className="text-blue-700" /> Historial de lotes masivos</h2>
          <BotonesExportar className="mb-2 justify-end" informe={() => ({
            title: "Historial de lotes masivos",
            tables: [{ headers: ["ID", "Fecha", "Sector", "PV", "Facturas", "Estado", "Cód. Recepción"], rows: data.packages.map((item) => [`#${item.id}`, dateTime.format(new Date(item.createdAt)), `S${item.sector ?? 1}`, `PV${data.puntoVenta}`, item.cantidadFacturas, item.estadoPaquete, item.codigoRecepcion ?? ""]) }],
          })} />
          {data.packages.length === 0 ? <p className="flex flex-col items-center gap-1.5 px-5 py-8 text-center text-[13px] text-slate-400"><Inbox size={26} /> Sin lotes masivos</p> : (
            <>
              <div className={`gg-table-wrap overflow-x-auto ${touchLayout === "mobile" ? "hidden" : ""}`}><table className="w-full min-w-[850px] text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500"><tr>{["ID", "Fecha", "Sector", "PV", "Facturas", "Estado", "Cód. Recepción", "Acciones"].map((h) => <th key={h} className="px-2.5 py-2 font-semibold">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-100">{data.packages.map((item) => <tr key={item.id} className="hover:bg-slate-50"><td className="px-2.5 py-2 font-bold text-slate-400">#{item.id}</td><td className="px-2.5 py-2 text-[11px]">{dateTime.format(new Date(item.createdAt))}</td><td className="px-2.5 py-2">S{item.sector ?? 1}</td><td className="px-2.5 py-2">PV{data.puntoVenta}</td><td className="px-2.5 py-2 font-bold">{item.cantidadFacturas}</td><td className="px-2.5 py-2"><span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badgeClass(item.estadoPaquete)}`}>{item.estadoPaquete}</span></td><td className="max-w-[120px] truncate px-2.5 py-2 font-mono text-[10px]">{item.codigoRecepcion ?? "—"}</td><td className="whitespace-nowrap px-2.5 py-2"><button type="button" onClick={() => void openDetail(item.id)} className="inline-flex items-center gap-1 rounded-md bg-indigo-500 px-3 py-1 text-[11px] font-bold text-white hover:bg-indigo-600"><Terminal size={11} /> Ver</button></td></tr>)}</tbody>
              </table></div>
              {touchLayout === "mobile" && (
                <div className="gg-card-list">
                  {data.packages.map((item) => (
                    <article key={item.id} className="gg-card">
                      <div className="gg-card-head"><h2>#{item.id}</h2><span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badgeClass(item.estadoPaquete)}`}>{item.estadoPaquete}</span></div>
                      <dl className="gg-card-details">
                        <div><dt>Fecha</dt><dd>{dateTime.format(new Date(item.createdAt))}</dd></div>
                        <div><dt>Sector / PV</dt><dd>S{item.sector ?? 1} / PV{data.puntoVenta}</dd></div>
                        <div><dt>Facturas</dt><dd>{item.cantidadFacturas}</dd></div>
                        <div><dt>Cód. Recepción</dt><dd>{item.codigoRecepcion ?? "—"}</dd></div>
                      </dl>
                      <button type="button" onClick={() => void openDetail(item.id)} className="mt-2 inline-flex items-center gap-1 rounded-md bg-indigo-500 px-3 py-1 text-[11px] font-bold text-white"><Terminal size={11} /> Ver</button>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {sendOpen && (
        <BodyPortal><div className="fixed inset-0 z-[99999] flex items-center justify-center" style={{ background: "rgba(0,0,0,.6)" }} onClick={(event) => { if (event.target === event.currentTarget) setSendOpen(false); }}>
          <div className="gg-mass-modal relative max-h-[92vh] w-[94%] min-w-[min(380px,94%)] max-w-[520px] overflow-y-auto rounded-xl border border-slate-700 bg-slate-800 px-7 py-6 shadow-2xl">
            <button type="button" aria-label="Cerrar" onClick={() => setSendOpen(false)} className="absolute right-3.5 top-2.5 text-slate-400 hover:text-white"><X size={18} /></button>
            <p className="mb-[18px] flex items-center gap-1.5 text-sm font-bold" style={{ color: "#c8d8e8" }}><Send size={14} className="text-sky-400" /> Enviar Lote Masivo al SIAT</p>
            <div className="mb-3 grid grid-cols-2 gap-2">
              <label className="block text-[11px] font-semibold text-slate-400">SECTOR DOCUMENTO <span className="text-rose-600">*</span>
                <select value={sector} onChange={(event) => setSector(event.target.value)} className={`${fieldClass} mt-1 !bg-slate-900 !border-slate-600 !text-slate-200`}><option value="1">Sector 1 — Compra Venta</option><option value="35">Sector 35 — Compra Venta General</option></select>
              </label>
              <label className="block text-[11px] font-semibold text-slate-400">PUNTO DE VENTA <span className="text-rose-600">*</span>
                <select value={pv} onChange={(event) => setPv(event.target.value)} className={`${fieldClass} mt-1 !bg-slate-900 !border-slate-600 !text-slate-200`}><option value="0">PV 0 — Sucursal principal</option><option value="1">PV 1</option></select>
              </label>
            </div>
            <label className="mb-3 block text-[11px] font-semibold text-slate-400">CANTIDAD DE FACTURAS (máx. 1000) <span className="text-rose-600">*</span>
              <input type="number" min={1} max={1000} value={quantity} onChange={(event) => setQuantity(event.target.value)} className={`${fieldClass} mt-1 !bg-slate-900 !border-slate-600 !text-slate-200`} />
              <span className="mt-1 block text-[10px] font-normal text-slate-500">Exactamente 1000 → caso &quot;igual a 1000&quot;. Menos → caso &quot;menor a 1000&quot;.</span>
            </label>
            {sendMsg && <div className={`mb-3 rounded-md border px-3 py-2 text-xs ${sendMsg.type === "error" ? "border-red-200 bg-red-100 text-red-800" : "border-blue-200 bg-blue-100 text-blue-800"}`}>{sendMsg.text}</div>}
            <button type="button" onClick={confirmSend} className="mb-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-700 py-2.5 text-[13px] font-bold text-white hover:bg-blue-800"><Send size={13} /> Enviar a SIAT</button>
          </div>
        </div></BodyPortal>
      )}

      {detail && (
        <BodyPortal><div className="fixed inset-0 z-[99999] flex items-center justify-center" style={{ background: "rgba(0,0,0,.65)" }} onClick={(event) => { if (event.target === event.currentTarget) setDetail(null); }}>
          <div className="gg-mass-modal relative max-h-[92vh] w-[96%] min-w-[min(420px,96%)] max-w-[680px] overflow-y-auto rounded-xl border border-slate-700 bg-slate-800 px-6 py-5 shadow-2xl">
            <button type="button" aria-label="Cerrar" onClick={() => setDetail(null)} className="absolute right-3.5 top-2.5 text-slate-400 hover:text-white"><X size={18} /></button>
            <p className="mb-3.5 flex items-center gap-2 text-sm font-bold" style={{ color: "#c8d8e8" }}><Terminal size={14} className="text-indigo-400" /> Detalle de Envío SIAT</p>
            {detail === "loading" ? <p className="py-6 text-center text-xs text-slate-400">Cargando...</p> : detail === "error" ? <p className="text-xs text-red-500">Error: Lote no encontrado</p> : (
              <>
                <div className="mb-3 grid grid-cols-3 gap-2">
                  {[["Lote", `#${detail.id}`, "#60a5fa"], ["Estado", detail.estado.toUpperCase(), detail.estado === "completado" ? "#4ade80" : detail.estado === "rechazado" ? "#f87171" : "#fbbf24"], ["Facturas", String(detail.cantidad), "#34d399"]].map(([label, value, color]) => <div key={label} className="rounded-lg border border-slate-600 bg-slate-900 p-2.5 text-center"><div className="text-[9px] uppercase tracking-wide text-slate-500">{label}</div><div className="text-xl font-extrabold" style={{ color }}>{value}</div></div>)}
                </div>
                <div className="mb-2 flex gap-1">{detailTabs.map(([key, label]) => <button key={key} type="button" onClick={() => setDetailTab(key)} className={`rounded-[5px] border px-3 py-1 text-[11px] font-semibold ${detailTab === key ? "border-blue-700 bg-blue-700 text-white" : "border-slate-600 text-slate-400"}`}>{label}</button>)}</div>
                {detailTab === "params" && (detail.params ? <div className="grid grid-cols-2 gap-x-3.5 gap-y-1.5">{Object.entries(paramLabels).filter(([key]) => detail.params?.[key] !== undefined).map(([key, label]) => { const value = String(detail.params?.[key]); return <div key={key} className="flex flex-col gap-0.5"><span className="text-[9.5px] font-bold uppercase tracking-wide text-slate-500">{label}</span><span className="break-all font-mono text-[11.5px] text-slate-300" title={value}>{value.length > 40 ? `${value.substring(0, 38)}…` : value}</span></div>; })}</div> : <p className="p-5 text-center text-xs text-slate-500">Sin datos de parámetros (lote enviado antes de esta versión)</p>)}
                {detailTab === "request" && (detail.soapRequest ? <pre className="max-h-[220px] overflow-auto whitespace-pre-wrap break-all rounded-md border border-blue-950 bg-slate-950 p-2.5 font-mono text-[10px] text-sky-300">{detail.soapRequest}</pre> : <p className="p-5 text-center text-xs text-slate-500">XML de request no disponible</p>)}
                {detailTab === "response" && (detail.soapResponse ? <pre className="max-h-[220px] overflow-auto whitespace-pre-wrap break-all rounded-md border border-blue-950 bg-slate-950 p-2.5 font-mono text-[10px] text-sky-300">{detail.soapResponse}</pre> : <p className="p-5 text-center text-xs text-slate-500">XML de respuesta no disponible</p>)}
                {detailTab === "parsed" && (detail.respuesta ? <><pre className="max-h-[180px] overflow-auto whitespace-pre-wrap break-all rounded-md border border-blue-950 bg-slate-950 p-2.5 font-mono text-[11px] text-cyan-200">{JSON.stringify(detail.respuesta, null, 2)}</pre>{detail.codigoRecepcion && <div className="mt-2.5 rounded-md border border-green-800 bg-green-950 p-2.5 text-xs text-green-400"><strong>Código de Recepción SIAT:</strong><br /><span className="font-mono text-[13px]">{detail.codigoRecepcion}</span></div>}</> : <p className="p-5 text-center text-xs text-slate-500">Respuesta parseada no disponible</p>)}
              </>
            )}
          </div>
        </div></BodyPortal>
      )}
    </div>
  );
}
