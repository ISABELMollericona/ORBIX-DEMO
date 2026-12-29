"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { confirmDialog, toast } from "@/lib/notify";
import { stackLabels } from "@/app/reportes/stack-labels";

// Panel SIAT: facturar ventas, reenviar, cortes, paquetes, notas y catálogos.
type Comprador = { id: number; numero: string; fecha: string | null; total: number; nombre: string; documento: string; tipo: string };
type Factura = Comprador & { estado: string; anulada: boolean; mensaje: string | null; impresion: boolean };
type Panel = {
  ambiente: number; faltan: string[];
  conexion: { cuis: boolean; cuis_hasta: string | null; cufd: boolean; cufd_hasta: string | null; fuera_de_linea: boolean; simulando: boolean };
  resumen: { sin_factura: number; pendientes: number; rechazadas: number };
  ventas: Comprador[]; facturas: Factura[];
  paquetes: { id: number; cantidad: number; fecha: string | null; estado: string; codigo: string | null; mensaje: string | null }[];
  eventos: { id: number; nombre: string; desde: string | null; hasta: string | null; estado: string; codigo: string | null; mensaje: string | null }[];
  notas: { id: number; numero: string | null; factura: string | null; nombre: string | null; total: number; fecha: string | null; estado: string | null }[];
  catalogos: { total: number; productos: number; sincronizado: string | null };
  ajustes: { cafc1: string; cafc35: string; productoDefecto: string };
};
type Vista = "ventas" | "facturas" | "cortes" | "notas" | "ajustes";

const bs = (n: number) => `Bs ${n.toFixed(2)}`;
const ESTADOS: Record<string, [string, string]> = {
  VALIDADA: ["Aceptada", "bg-emerald-100 text-emerald-800"],
  ENVIADA: ["Enviada", "bg-blue-100 text-blue-800"],
  PENDIENTE: ["Sin conexión", "bg-amber-100 text-amber-800"],
  RECHAZADA: ["Rechazada", "bg-red-100 text-red-800"],
  OBSERVADA: ["Observada", "bg-red-100 text-red-800"],
  ERROR: ["No se envió", "bg-red-100 text-red-800"],
  ENVIANDO: ["Enviando", "bg-slate-100 text-slate-700"],
  ANULADA: ["Anulada", "bg-slate-200 text-slate-700"],
  REVERTIDA: ["Revertida (vigente)", "bg-emerald-100 text-emerald-800"],
};
const caja = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm";
const boton = "min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const principal = "min-h-10 rounded-lg bg-[var(--orbix-brand)] px-3 py-2 text-xs font-bold text-white disabled:opacity-50";
const campo = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const rotulo = "mb-1 block text-xs font-semibold text-slate-600";
const th = "px-3 py-2 font-medium";
const td = "px-3 py-2 align-top";

function Estado({ valor }: { valor: string }) {
  const [texto, color] = ESTADOS[valor] ?? [valor || "Pendiente", "bg-slate-100 text-slate-700"];
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${color}`}>{texto}</span>;
}

function Tabla({ titulos, vacio, children, filas }: { titulos: string[]; vacio: string; filas: number; children: React.ReactNode }) {
  if (!filas) return <p className="py-6 text-center text-sm text-slate-400">{vacio}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm ga-stack" style={stackLabels(titulos)}>
        <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{titulos.map((t) => <th key={t} className={th}>{t}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

export default function SiatPanelPage() {
  const [data, setData] = useState<Panel | null>(null);
  const [error, setError] = useState("");
  const [vista, setVista] = useState<Vista>("ventas");
  const [ocupado, setOcupado] = useState("");
  const [comprador, setComprador] = useState<(Comprador & { excepcion: boolean }) | null>(null);
  const [corte, setCorte] = useState({ codigo: "1", inicio: "", fin: "" });
  const [ajustes, setAjustes] = useState<Panel["ajustes"] | null>(null);

  const cargar = useCallback(async () => {
    try {
      const response = await fetch("/api/siat/contingencias", { cache: "no-store" });
      const result = (await response.json()) as Panel & { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo cargar el panel.");
      setData(result);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar el panel.");
    }
  }, []);
  useEffect(() => {
    const primera = setTimeout(() => void cargar(), 0);
    const cada = setInterval(() => void cargar(), 60_000);
    return () => { clearTimeout(primera); clearInterval(cada); };
  }, [cargar]);

  async function hacer(accion: string, cuerpo: Record<string, unknown> = {}, clave = accion) {
    setOcupado(clave);
    try {
      const response = await fetch("/api/siat/contingencias", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion, ...cuerpo }) });
      const result = (await response.json()) as { success: boolean; error?: string; mensaje?: string };
      toast(result.success ? result.mensaje || "Listo." : result.error || "No se pudo completar.", result.success ? "success" : "error");
      return result.success;
    } catch {
      toast("No hay conexión con el sistema.", "error");
      return false;
    } finally {
      setOcupado("");
      void cargar();
      window.dispatchEvent(new Event("orbix:siat-panel-refresh"));
    }
  }
  const trabajando = ocupado !== "";

  async function facturar(event: React.FormEvent) {
    event.preventDefault();
    if (!comprador) return;
    const { id, nombre, documento, tipo, excepcion } = comprador;
    if (await hacer("emitir", { id, nombre, documento, tipo, excepcion }, `emitir-${id}`)) setComprador(null);
  }
  const imprimir = (id: number, formato: "ticket" | "carta") => window.open(`/api/siat/imprimir/${id}?formato=${formato}`, "_blank", "noopener");
  const datos = (v: Comprador) => setComprador({ ...v, tipo: v.tipo || "CI", excepcion: false });
  const tab = (id: Vista, texto: string) => (
    <button type="button" onClick={() => setVista(id)} aria-pressed={vista === id}
      className={`min-h-10 rounded-lg border px-3 py-2 text-xs font-semibold ${vista === id ? "border-[var(--orbix-brand)] bg-[var(--orbix-brand)] text-white" : "border-slate-200 bg-white text-slate-600"}`}>{texto}</button>
  );
  const c = data?.conexion;
  const registrados = data?.eventos.filter((e) => e.codigo) ?? [];

  return (
    <div className="flex flex-col gap-3 ga-root">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Impuestos</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Panel SIAT</h1>
        </div>
        {data && <span className={`rounded-full px-3 py-1 text-xs font-bold ${data.ambiente === 1 ? "bg-red-100 text-red-800" : "bg-sky-100 text-sky-800"}`}>{data.ambiente === 1 ? "PRODUCCIÓN" : "PRUEBAS"}</span>}
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {!data && !error && <p className={`${caja} text-center text-sm text-slate-400`}>Cargando…</p>}

      {data && c && (
        <>
          {data.faltan.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <b>Todavía no se envía nada a Impuestos.</b> Falta escribir: {data.faltan.join(", ")}.{" "}
              <Link href="/configuraciones" className="font-semibold underline">Ir a Configuraciones → SIAT</Link>
            </div>
          )}
          {c.fuera_de_linea && <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">Trabajando sin conexión con Impuestos{c.simulando ? " (corte simulado)" : ""}. Las facturas quedan para enviar después.</p>}

          <section className={`${caja} flex flex-wrap items-center gap-2`}>
            <p className="mr-auto text-sm text-slate-600">
              CUIS: <b>{c.cuis ? (c.cuis_hasta ? `hasta ${c.cuis_hasta.slice(0, 10)}` : "guardado") : "falta"}</b>
              {" · "}CUFD: <b>{c.cufd ? (c.cufd_hasta ? `hasta ${c.cufd_hasta}` : "guardado") : "falta"}</b>
            </p>
            <button type="button" className={boton} disabled={trabajando} onClick={() => void hacer("probar")}>Probar conexión</button>
            <button type="button" className={boton} disabled={trabajando} onClick={() => void hacer("cuis")}>Pedir CUIS</button>
            <button type="button" className={boton} disabled={trabajando} onClick={() => void hacer("cufd")}>Renovar CUFD</button>
          </section>

          <div className="grid grid-cols-3 gap-2">
            {([["Ventas sin factura", data.resumen.sin_factura, "text-slate-800"], ["Por enviar", data.resumen.pendientes, "text-amber-700"], ["Rechazadas", data.resumen.rechazadas, "text-red-700"]] as const).map(([texto, n, color]) => (
              <div key={texto} className={`${caja} p-3 text-center`}><p className={`text-2xl font-extrabold ${color}`}>{n}</p><p className="text-[11px] uppercase text-slate-500">{texto}</p></div>
            ))}
          </div>

          <nav className="flex flex-wrap gap-2">
            {tab("ventas", "Facturar ventas")}{tab("facturas", "Facturas")}{tab("cortes", "Cortes y paquetes")}{tab("notas", "Notas")}{tab("ajustes", "Catálogos y ajustes")}
          </nav>

          {vista === "ventas" && (
            <section className={caja}>
              <Tabla titulos={["Venta", "Cliente", "Total", "Acción"]} filas={data.ventas.length} vacio="No hay ventas sin factura.">
                {data.ventas.map((v) => (
                  <tr key={v.id}>
                    <td className={td}><b>{v.numero}</b><span className="block text-xs text-slate-500">{v.fecha}</span></td>
                    <td className={td}>{v.nombre || "Consumidor final"}<span className="block text-xs text-slate-500">{v.documento}</span></td>
                    <td className={`${td} tabular-nums`}>{bs(v.total)}</td>
                    <td className={td}><button type="button" className={principal} disabled={trabajando} onClick={() => datos(v)}>Facturar</button></td>
                  </tr>
                ))}
              </Tabla>
            </section>
          )}

          {vista === "facturas" && (
            <section className={caja}>
              <div className="mb-3 flex flex-wrap gap-2">
                <button type="button" className={principal} disabled={trabajando || !data.resumen.pendientes} onClick={() => void hacer("pendientes")}>Enviar pendientes</button>
                <button type="button" className={boton} disabled={trabajando || !data.resumen.rechazadas} onClick={() => void hacer("reenviar")}>Reenviar rechazadas</button>
                <Link href="/facturas/historial" className={boton}>Anular (en Historial)</Link>
              </div>
              <Tabla titulos={["Factura", "Cliente", "Total", "Estado", "Acción"]} filas={data.facturas.length} vacio="Todavía no hay facturas.">
                {data.facturas.map((f) => (
                  <tr key={f.id}>
                    <td className={td}><b>{f.numero}</b><span className="block text-xs text-slate-500">{f.fecha}</span></td>
                    <td className={td}>{f.nombre || "Consumidor final"}<span className="block text-xs text-slate-500">{f.documento}</span></td>
                    <td className={`${td} tabular-nums`}>{bs(f.total)}</td>
                    <td className={td}><Estado valor={f.anulada ? "ANULADA" : f.estado} />{f.mensaje && f.estado !== "VALIDADA" && <span className="mt-1 block max-w-xs text-xs text-slate-500">{f.mensaje}</span>}</td>
                    <td className={td}>
                      <div className="flex flex-wrap gap-1.5">
                        {f.impresion && <><button type="button" className={boton} onClick={() => imprimir(f.id, "ticket")}>Ticket</button><button type="button" className={boton} onClick={() => imprimir(f.id, "carta")}>Carta</button></>}
                        {!f.anulada && ["RECHAZADA", "OBSERVADA", "ERROR"].includes(f.estado) && <button type="button" className={principal} disabled={trabajando} onClick={() => datos(f)}>Corregir y enviar</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </Tabla>
            </section>
          )}

          {vista === "cortes" && (
            <>
              <section className={caja}>
                <h2 className="mb-2 text-sm font-bold text-slate-800">Registrar un corte que ya terminó</h2>
                <form className="grid gap-2 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); void hacer("evento", { codigo: Number(corte.codigo), inicio: corte.inicio, fin: corte.fin }); }}>
                  <label><span className={rotulo}>Motivo</span>
                    <select className={campo} value={corte.codigo} onChange={(e) => setCorte({ ...corte, codigo: e.target.value })}>
                      <option value="1">Corte de internet</option><option value="2">Impuestos no responde</option><option value="3">Venta en vehículo sin internet</option>
                      <option value="4">Venta en lugar sin internet</option><option value="5">Virus o falla del programa</option><option value="6">Falla del equipo</option><option value="7">Corte de luz</option>
                    </select></label>
                  <label><span className={rotulo}>Desde</span><input type="datetime-local" required className={campo} value={corte.inicio} onChange={(e) => setCorte({ ...corte, inicio: e.target.value })} /></label>
                  <label><span className={rotulo}>Hasta</span><input type="datetime-local" required className={campo} value={corte.fin} onChange={(e) => setCorte({ ...corte, fin: e.target.value })} /></label>
                  <button type="submit" className={`${principal} self-end`} disabled={trabajando}>Registrar corte</button>
                </form>
                {data.ambiente === 2 && (
                  <button type="button" className={`${boton} mt-3`} disabled={trabajando} onClick={() => void hacer("simular", { activo: !c.simulando })}>
                    {c.simulando ? "Apagar el corte simulado" : "Simular un corte (solo Pruebas)"}
                  </button>
                )}
              </section>
              <section className={caja}>
                <h2 className="mb-2 text-sm font-bold text-slate-800">Cortes</h2>
                <Tabla titulos={["Motivo", "Desde / hasta", "Estado", "Acción"]} filas={data.eventos.length} vacio="No hay cortes.">
                  {data.eventos.map((ev) => (
                    <tr key={ev.id}>
                      <td className={td}>{ev.nombre}</td>
                      <td className={`${td} text-xs`}>{ev.desde}<span className="block">{ev.hasta}</span></td>
                      <td className={td}>{ev.codigo ? <Estado valor="VALIDADA" /> : <Estado valor="ERROR" />}{!ev.codigo && ev.mensaje && <span className="mt-1 block max-w-xs text-xs text-slate-500">{ev.mensaje}</span>}</td>
                      <td className={td}>
                        {!ev.codigo && <button type="button" className={boton} disabled={trabajando} onClick={() => void hacer("registrar", { id: ev.id })}>Registrar</button>}
                        {ev.codigo && data.resumen.pendientes > 0 && <button type="button" className={boton} disabled={trabajando} onClick={() => void hacer("paquete", { idEvento: ev.id, sector: 1 })}>Armar paquete</button>}
                      </td>
                    </tr>
                  ))}
                </Tabla>
                {data.resumen.pendientes > 0 && !registrados.length && <p className="mt-2 text-xs text-slate-500">«Enviar pendientes» registra el corte, arma el paquete y lo envía de una vez.</p>}
              </section>
              <section className={caja}>
                <h2 className="mb-2 text-sm font-bold text-slate-800">Paquetes</h2>
                <Tabla titulos={["Paquete", "Facturas", "Estado", "Acción"]} filas={data.paquetes.length} vacio="No hay paquetes.">
                  {data.paquetes.map((p) => (
                    <tr key={p.id}>
                      <td className={td}><b>#{p.id}</b><span className="block text-xs text-slate-500">{p.fecha}</span></td>
                      <td className={td}>{p.cantidad}</td>
                      <td className={td}>{p.estado}{p.mensaje && <span className="mt-1 block max-w-xs text-xs text-slate-500">{p.mensaje}</span>}</td>
                      <td className={td}>
                        <div className="flex flex-wrap gap-1.5">
                          {p.estado !== "validado" && <button type="button" className={principal} disabled={trabajando} onClick={() => void hacer("enviar", { id: p.id })}>{p.estado === "enviado" ? "Consultar" : "Enviar"}</button>}
                          {!["validado", "enviado"].includes(p.estado) && <button type="button" className={boton} disabled={trabajando} onClick={async () => { if (await confirmDialog(`¿Inactivar el paquete #${p.id}? Sus facturas vuelven a quedar pendientes.`)) void hacer("inactivar", { id: p.id }); }}>Inactivar</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </Tabla>
              </section>
            </>
          )}

          {vista === "notas" && (
            <section className={caja}>
              <Tabla titulos={["Nota", "Cliente", "Devuelto", "Estado", "Acción"]} filas={data.notas.length} vacio="No hay notas de crédito sobre facturas.">
                {data.notas.map((n) => (
                  <tr key={n.id}>
                    <td className={td}><b>#{n.numero}</b><span className="block text-xs text-slate-500">Factura {n.factura}</span></td>
                    <td className={td}>{n.nombre}</td>
                    <td className={`${td} tabular-nums`}>{bs(n.total)}</td>
                    <td className={td}><Estado valor={n.estado === "PENDIENTE_EMISION" ? "" : n.estado ?? ""} /></td>
                    <td className={td}>{n.estado !== "VALIDADA" && <button type="button" className={principal} disabled={trabajando} onClick={() => void hacer("nota", { id: n.id })}>Enviar a Impuestos</button>}</td>
                  </tr>
                ))}
              </Tabla>
            </section>
          )}

          {vista === "ajustes" && (
            <>
              <section className={`${caja} flex flex-wrap items-center gap-2`}>
                <p className="mr-auto text-sm text-slate-600">
                  Catálogos: <b>{data.catalogos.total}</b> · Productos de Impuestos: <b>{data.catalogos.productos}</b>
                  {data.catalogos.sincronizado && ` · Actualizado ${data.catalogos.sincronizado}`}
                </p>
                <button type="button" className={principal} disabled={trabajando} onClick={() => void hacer("catalogos")}>{ocupado === "catalogos" ? "Actualizando…" : "Actualizar catálogos"}</button>
                <Link href="/siat/homologacion" className={boton}>Homologar productos</Link>
              </section>
              <form className={`${caja} grid gap-3 sm:grid-cols-3`} onSubmit={async (e) => { e.preventDefault(); if (await hacer("ajustes", ajustes ?? data.ajustes)) setAjustes(null); }}>
                {([["productoDefecto", "Código de producto para los no homologados"], ["cafc1", "CAFC (facturas)"], ["cafc35", "CAFC (bonificaciones)"]] as const).map(([clave, texto]) => (
                  <label key={clave}><span className={rotulo}>{texto}</span>
                    <input className={campo} value={(ajustes ?? data.ajustes)[clave]} onChange={(e) => setAjustes({ ...(ajustes ?? data.ajustes), [clave]: e.target.value })} /></label>
                ))}
                <button type="submit" className={`${principal} sm:col-span-3 sm:w-fit`} disabled={trabajando}>Guardar ajustes</button>
              </form>
            </>
          )}
        </>
      )}

      {comprador && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/55 p-3" role="dialog" aria-modal="true" aria-label="Datos de la factura">
          <form onSubmit={facturar} className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-2xl">
            <h2 className="text-base font-bold text-slate-900">Facturar {comprador.numero} — {bs(comprador.total)}</h2>
            <label className="mt-3 block"><span className={rotulo}>Nombre o razón social</span><input className={campo} value={comprador.nombre} onChange={(e) => setComprador({ ...comprador, nombre: e.target.value })} placeholder="Consumidor final" /></label>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <label><span className={rotulo}>Documento</span>
                <select className={campo} value={comprador.tipo} onChange={(e) => setComprador({ ...comprador, tipo: e.target.value })}>
                  <option value="CI">CI</option><option value="NIT">NIT</option><option value="CEX">CEX</option><option value="PAS">Pasaporte</option><option value="OD">Otro</option>
                </select></label>
              <label className="col-span-2"><span className={rotulo}>Número (vacío = consumidor final)</span><input className={campo} value={comprador.documento} onChange={(e) => setComprador({ ...comprador, documento: e.target.value })} /></label>
            </div>
            {comprador.tipo === "NIT" && (
              <label className="mt-3 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={comprador.excepcion} onChange={(e) => setComprador({ ...comprador, excepcion: e.target.checked })} /> Enviar aunque Impuestos diga que el NIT no existe</label>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className={boton} onClick={() => setComprador(null)} disabled={trabajando}>Cancelar</button>
              <button type="submit" className={principal} disabled={trabajando}>{trabajando ? "Enviando…" : "Emitir factura"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
