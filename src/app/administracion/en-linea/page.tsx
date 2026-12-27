"use client";

import { useEffect, useState } from "react";

type Connection = {
  key: number;
  userId: number;
  nombre: string;
  username: string;
  rol: string;
  sucursal: string | null;
  agente: string | null;
  ingreso: string;
  pantalla: string;
  detalle: string | null;
  ultimaAccion: string | null;
  ultimaAccionEn: string | null;
  ultimaInteraccion: string;
};
type OnlineData = { serverTime: string; connections: Connection[] };

const time = new Intl.DateTimeFormat("es-BO", { hour: "2-digit", minute: "2-digit", timeZone: "America/La_Paz" });

function minutesBetween(from: string, to: string) {
  return Math.max(0, Math.floor((Date.parse(to) - Date.parse(from)) / 60_000));
}

function ago(from: string, now: string) {
  const minutes = minutesBetween(from, now);
  if (minutes < 1) return "hace un momento";
  if (minutes < 60) return `hace ${minutes} min`;
  return `a las ${time.format(new Date(from))}`;
}

function device(agent: string | null) {
  if (!agent) return "Otro dispositivo";
  if (agent.includes("Electron")) return "Aplicación de escritorio";
  if (/iPhone|iPad|Android/.test(agent)) return "Celular o tablet";
  return "Navegador en computadora";
}

export default function OnlineUsersPage() {
  const [data, setData] = useState<OnlineData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch("/api/administracion/en-linea", { cache: "no-store" });
        const result = await response.json() as OnlineData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo cargar la lista.");
        if (active) { setData(result); setError(""); }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo cargar la lista.");
      }
    }
    void load();
    const timer = setInterval(() => void load(), 10_000);
    return () => { active = false; clearInterval(timer); };
  }, []);

  const users = new Set(data?.connections.map((c) => c.userId)).size;

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Administración</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Usuarios en línea</h1>
        <p className="mt-2 text-sm text-slate-500">Quién está conectado y qué está haciendo. Se actualiza solo.</p>
      </header>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-slate-800">{data ? `${users} ${users === 1 ? "usuario conectado" : "usuarios conectados"}` : error ? "Sin datos" : "Cargando…"}</h2></div>
        {data?.connections.length === 0 && <p className="px-5 py-8 text-center text-sm text-slate-500">No hay usuarios conectados.</p>}
        <div className="divide-y divide-slate-100">{data?.connections.map((c) => {
          const idle = minutesBetween(c.ultimaInteraccion, data.serverTime);
          const away = idle >= 5;
          return (
            <div key={c.key} className="flex flex-wrap items-start gap-x-6 gap-y-2 px-5 py-4">
              <div className="min-w-48 flex-1">
                <p className="flex items-center gap-2 font-medium text-slate-800"><span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${away ? "bg-[#f59e0b]" : "bg-[#16a34a]"}`} />{c.nombre}</p>
                <p className="text-xs text-slate-500">{c.username} · {c.rol}{c.sucursal ? ` · ${c.sucursal}` : ""}</p>
                <p className="text-xs text-slate-400">{device(c.agente)} · ingresó a las {time.format(new Date(c.ingreso))}</p>
              </div>
              <div className="min-w-48 flex-[2]">
                <p className="text-sm text-slate-800">En <strong>{c.pantalla}</strong>{c.detalle ? ` — ${c.detalle}` : ""}</p>
                {c.ultimaAccion && c.ultimaAccionEn && <p className="text-xs text-slate-500">{c.ultimaAccion}, {ago(c.ultimaAccionEn, data.serverTime)}</p>}
              </div>
              <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${away ? "bg-[#fef3c7] text-[#92400e]" : "bg-[#dcfce7] text-[#166534]"}`}>{away ? `Ausente ${idle} min` : "Activo"}</span>
            </div>
          );
        })}</div>
      </section>
    </div>
  );
}
