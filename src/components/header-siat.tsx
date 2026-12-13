"use client";

import { Bell, CircleCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

// Indicador «Impuestos» y campanita «Notificaciones SIAT» de la cabecera, como en CHAVIX.
// Solo lectura: enviar o registrar eventos se hace desde el Panel SIAT.
type Counts = {
  facturas_pendientes: number;
  facturas_rechazadas: number;
  en_siat_pendiente: number;
  paquetes_pendientes: number;
  paquetes_error: number;
};
type Data = {
  success: boolean;
  connected: boolean;
  counts: Counts;
  evento: { nombre: string; estado: string | null } | null;
  requiereEvento: boolean;
};
type Dismissed = Record<string, number>;

const dismissedKey = "orbix-notif-descartadas";

const messages: Record<keyof Counts, [string, string]> = {
  facturas_pendientes: ["factura(s) offline pendiente(s)", "Sin agrupar en paquete"],
  facturas_rechazadas: ["factura(s) rechazada(s) por SIAT", "Revisar en el Panel SIAT"],
  en_siat_pendiente: ["factura(s) listas para empaquetar", "Disponibles en siat_facturas"],
  paquetes_pendientes: ["paquete(s) listo(s) para enviar", "Pendientes de envío"],
  paquetes_error: ["paquete(s) con error", "Reintentables"],
};

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

function readDismissed(): Dismissed {
  try {
    return JSON.parse(localStorage.getItem(dismissedKey) ?? "{}") as Dismissed;
  } catch {
    return {};
  }
}

export function HeaderSiat() {
  const [data, setData] = useState<Data | null | "error">(null);
  const [dismissed, setDismissed] = useState<Dismissed>({});
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

  useEffect(() => {
    let active = true;
    async function load() {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/siat/cabecera", { cache: "no-store" });
        const result = (await response.json()) as Data;
        if (!active) return;
        setData(result.success ? result : "error");
        setDismissed(readDismissed());
      } catch {
        if (active) setData("error");
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function close(event: MouseEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const status = !online
    ? { text: "Sin Internet", dot: "bg-red-500", color: "text-red-500", title: "No hay conexión a Internet" }
    : data === null
      ? { text: "Verificando...", dot: "bg-amber-500", color: "text-amber-500", title: "Verificando conexión..." }
      : data !== "error" && data.connected
        ? { text: "CUIS/CUFD vigentes", dot: "bg-green-500", color: "text-green-500", title: "CUIS y CUFD vigentes. La conexión con el SIN no se comprueba aquí." }
        : { text: "Desconectado", dot: "bg-red-500", color: "text-red-500", title: "Desconectado de Impuestos (SIAT)" };

  // Una notificación descartada vuelve a aparecer si su contador sube, como en CHAVIX.
  const items: { type: string; text: string; detail: string; count: number }[] = [];
  if (data && data !== "error") {
    if (data.evento) items.push({ type: "evento_activo", count: 1, text: `Evento activo: ${data.evento.nombre}`, detail: `Estado: ${data.evento.estado ?? ""}` });
    for (const [type, [label, detail]] of Object.entries(messages) as [keyof Counts, [string, string]][]) {
      const count = data.counts[type];
      if (count > 0) items.push({ type, count, text: `${count} ${label}`, detail });
    }
    if (data.requiereEvento) items.push({ type: "sin_evento", count: 1, text: "Se requiere registrar Evento Significativo", detail: "Regístralo desde el Panel SIAT" });
  }
  const visible = items.filter((item) => item.count > (dismissed[item.type] ?? 0));

  function dismiss(list: typeof items) {
    const next = { ...readDismissed(), ...Object.fromEntries(list.map((item) => [item.type, item.count])) };
    localStorage.setItem(dismissedKey, JSON.stringify(next));
    setDismissed(next);
  }

  return (
    <div className="orbix-header-siat hidden items-center gap-3 lg:flex">
      <div className="flex items-center gap-2" title={status.title}>
        <span className="text-[11px] text-slate-400">Impuestos:</span>
        <span className="flex items-center gap-1.5 rounded bg-slate-500/10 px-2 py-1">
          <span className={`size-2.5 rounded-full ${status.dot}`} />
          <span className={`whitespace-nowrap text-[11px] font-medium ${status.color}`}>{status.text}</span>
        </span>
      </div>
      <div className="relative flex" ref={container}>
        <button
          type="button"
          aria-label="Notificaciones SIAT"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="relative rounded p-1.5 text-slate-400 hover:bg-slate-500/20"
        >
          <Bell size={17} />
          {visible.length > 0 && (
            <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-[var(--orbix-brand)] px-1 text-center text-[9px] font-bold leading-4 text-white">
              {visible.length}
            </span>
          )}
        </button>
        {open && (
          <div className="absolute right-0 top-[calc(100%+6px)] z-50 w-80 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 py-2 text-left shadow-2xl">
            <div className="border-b border-slate-700 px-3.5 pb-1.5 text-xs font-semibold text-slate-100">Notificaciones SIAT</div>
            <div className="max-h-80 overflow-y-auto py-1">
              {visible.length === 0 ? (
                <div className="px-3.5 py-5 text-center">
                  {data === "error" ? (
                    <p className="text-xs text-slate-400">No se pudieron cargar las notificaciones.</p>
                  ) : (
                    <>
                      <CircleCheck size={24} className="mx-auto mb-2 text-green-500" />
                      <p className="text-[13px] font-semibold text-green-500">Todo al día</p>
                      <p className="text-[11px] text-slate-400">No hay facturas pendientes de envío</p>
                    </>
                  )}
                </div>
              ) : visible.map((item) => (
                <div key={item.type} className="flex items-start gap-2 border-b border-white/5 px-3.5 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-100">{item.text}</p>
                    <p className="text-[10px] text-slate-400">{item.detail}</p>
                  </div>
                  <button type="button" title="Descartar" aria-label={`Descartar: ${item.text}`} onClick={() => dismiss([item])} className="text-slate-500 hover:text-green-500">
                    <CircleCheck size={14} />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-slate-700 px-3.5 pt-1.5 text-[11px]">
              <button type="button" onClick={() => { dismiss(visible); setOpen(false); }} className="flex items-center gap-1 text-slate-400 hover:text-slate-200">
                <CircleCheck size={11} /> Descartar
              </button>
              <Link href="/siat" onClick={() => setOpen(false)} className="text-sky-400">Ir a Impuestos →</Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
