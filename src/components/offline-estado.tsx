"use client";

// Indicador de conexión de la cabecera y lista de registros pendientes de enviar.
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { CloudOff, CloudUpload, Download, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { cambioEvento, descartarEnvio, guardarEnvio, listarEnvios, usuarioActual } from "@/lib/offline/cola";
import { conexionEvento, estadoConexion, sincronizar, type EstadoConexion } from "@/lib/offline/sincronizar";
import type { Envio } from "@/lib/offline/tipos";

const inicial: EstadoConexion = { conectado: true, necesitaSesion: false, enviando: false };

function suscribir(avisar: () => void) {
  window.addEventListener(conexionEvento, avisar);
  return () => window.removeEventListener(conexionEvento, avisar);
}

export const useConexion = () => useSyncExternalStore(suscribir, estadoConexion, () => inicial);

/** Registros que todavía no llegaron al servidor (pendientes o rechazados). */
export function useSinEnviar() {
  const [envios, setEnvios] = useState<Envio[]>([]);
  useEffect(() => {
    let active = true;
    const cargar = () => {
      void listarEnvios()
        .then((all) => { if (active) setEnvios(all.filter(({ estado }) => estado === "pendiente" || estado === "error")); })
        .catch((error) => console.error("No se pudo leer la lista de pendientes.", error));
    };
    cargar();
    window.addEventListener(cambioEvento, cargar);
    // Otra pestaña puede haber enviado o guardado algo.
    const timer = window.setInterval(cargar, 10_000);
    return () => {
      active = false;
      window.removeEventListener(cambioEvento, cargar);
      window.clearInterval(timer);
    };
  }, []);
  return envios;
}

const hora = new Intl.DateTimeFormat("es-BO", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/La_Paz" });

function descargar(envios: Envio[]) {
  const copia = envios.map(({ id, usuarioId, creado, titulo, estado, error, metodo, url, body }) => ({ id, usuarioId, creado, titulo, estado, error, metodo, url, body }));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(copia, null, 2)], { type: "application/json" }));
  link.download = `orbix-pendientes-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

function Panel({ envios, conexion, onClose }: { envios: Envio[]; conexion: EstadoConexion; onClose: () => void }) {
  const [porDescartar, setPorDescartar] = useState("");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function reintentar(envio: Envio) {
    if (envio.estado === "error") await guardarEnvio({ ...envio, estado: "pendiente", error: undefined });
    await sincronizar();
  }

  const aviso = !conexion.conectado
    ? "Sin internet. Puedes seguir trabajando: esto se enviará solo cuando vuelva la conexión."
    : conexion.necesitaSesion
      ? "Inicia sesión para que se envíe lo pendiente."
      : conexion.enviando
        ? "Enviando…"
        : envios.length
          ? "Con conexión. Los pendientes se envían solos."
          : "Todo está enviado.";

  return (
    <div className="orbix-conexion-overlay orbix-modal-overlay fixed inset-0 z-[80] grid place-items-center bg-slate-950/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="orbix-pendientes-titulo" className="orbix-modal orbix-modal-scroll flex max-h-[90vh] w-full max-w-lg flex-col gap-3 rounded-2xl bg-white p-5 text-slate-800 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id="orbix-pendientes-titulo" className="text-lg font-semibold text-slate-950">Pendientes de enviar</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="grid size-9 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <p role="status" className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">{aviso}</p>
        {conexion.necesitaSesion && window.location.pathname !== "/login" && (
          <Link href="/login" onClick={onClose} className="inline-flex h-10 items-center justify-center rounded-lg bg-[var(--orbix-brand)] text-sm font-semibold text-white">Iniciar sesión</Link>
        )}
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto">
          {envios.map((envio) => {
            const ajeno = envio.usuarioId !== usuarioActual();
            return (
              <li key={envio.id} className={`rounded-lg border p-3 ${envio.estado === "error" ? "border-rose-300 bg-rose-50" : "border-slate-200"}`}>
                <div className="flex items-start justify-between gap-3">
                  <strong className="min-w-0 break-words text-sm">{envio.titulo}</strong>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${envio.estado === "error" ? "bg-rose-600 text-white" : "bg-amber-200 text-amber-950"}`}>
                    {envio.estado === "error" ? "Con problema" : "Pendiente"}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">{hora.format(new Date(envio.creado))}</p>
                {envio.error && <p className="mt-1 text-xs text-rose-800">{envio.error}</p>}
                {ajeno && <p className="mt-1 text-xs text-slate-600">Lo registró otro usuario: se enviará cuando esa persona inicie sesión.</p>}
                <div className="mt-2 flex flex-wrap justify-end gap-2">
                  {porDescartar === envio.id ? (
                    <>
                      <span className="mr-auto self-center text-xs text-slate-700">¿Descartar? No se enviará.</span>
                      <button type="button" onClick={() => setPorDescartar("")} className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold">No</button>
                      <button type="button" onClick={() => void descartarEnvio(envio)} className="h-9 rounded-md bg-rose-600 px-3 text-xs font-semibold text-white">Sí, descartar</button>
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => setPorDescartar(envio.id)} className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-rose-700">Descartar</button>
                      {!ajeno && (
                        <button type="button" disabled={!conexion.conectado || conexion.enviando} onClick={() => void reintentar(envio)} className="h-9 rounded-md bg-[var(--orbix-brand)] px-3 text-xs font-semibold text-white disabled:opacity-50">Reintentar</button>
                      )}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {envios.length > 0 && (
          <button type="button" onClick={() => descargar(envios)} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <Download size={15} /> Descargar copia
          </button>
        )}
      </section>
    </div>
  );
}

/** Solo aparece cuando hay algo que contar: sin internet, enviando, pendientes o problemas. */
export function OfflineEstado({ flotante = false }: { flotante?: boolean }) {
  const conexion = useConexion();
  const envios = useSinEnviar();
  const [abierto, setAbierto] = useState(false);
  const pendientes = envios.filter(({ estado }) => estado === "pendiente").length;
  const problemas = envios.length - pendientes;
  const visible = !conexion.conectado || envios.length > 0;

  if (!visible && !abierto) return null;

  const cuantos = `${pendientes} pendiente${pendientes === 1 ? "" : "s"}`;
  const texto = !conexion.conectado
    ? `Sin internet${pendientes ? ` · ${cuantos}` : ""}`
    : conexion.enviando
      ? "Enviando…"
      : conexion.necesitaSesion && pendientes
        ? "Inicia sesión para enviar"
        : problemas
          ? `${problemas} con problema${pendientes ? ` · ${cuantos}` : ""}`
          : cuantos;
  const Icon = !conexion.conectado ? CloudOff : conexion.enviando ? LoaderCircle : problemas ? TriangleAlert : CloudUpload;
  const tono = problemas && conexion.conectado && !conexion.enviando ? "orbix-conexion-problema" : "";

  return (
    <>
      {visible && (
        <button type="button" className={`orbix-conexion-chip ${tono} ${flotante ? "orbix-conexion-flotante" : ""}`} onClick={() => setAbierto(true)} aria-label={`${texto}. Ver pendientes`} title={texto}>
          <Icon size={15} aria-hidden="true" className={conexion.enviando ? "animate-spin" : ""} />
          <span className="hidden sm:inline" role="status">{texto}</span>
          {envios.length > 0 && <span className="sm:hidden">{envios.length}</span>}
        </button>
      )}
      {abierto && createPortal(<Panel envios={envios} conexion={conexion} onClose={() => setAbierto(false)} />, document.body)}
    </>
  );
}

/** Aviso antes de cerrar la caja: lo que se envíe después sería rechazado. */
export function AvisoVentasPendientes() {
  const ventas = useSinEnviar().filter(({ url, usuarioId }) => usuarioId === usuarioActual() && /^\/api\/(ventas|caja\/movimientos)(\/|\?|$)/.test(url));
  if (ventas.length === 0) return null;
  return (
    <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
      <strong>Hay {ventas.length === 1 ? "1 venta o movimiento" : `${ventas.length} ventas o movimientos`} sin enviar.</strong>{" "}
      Si cierras la caja ahora, al enviarse serían rechazados. Espera a tener conexión y revisa los pendientes (arriba, en la cabecera) antes de cerrar.
    </p>
  );
}
