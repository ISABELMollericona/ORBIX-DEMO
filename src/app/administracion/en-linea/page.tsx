"use client";

import { useEffect, useState } from "react";
import { History, Monitor, Signal, Smartphone } from "lucide-react";
import { BotonesExportar } from "@/components/exportar";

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

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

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
  const active = data?.connections.filter((c) => minutesBetween(c.ultimaInteraccion, data.serverTime) < 5).length ?? 0;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-[var(--orbix-brand-dark)] to-[var(--orbix-brand)] px-6 py-5 text-white shadow-lg">
        <div className="flex items-center gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/20"><Signal size={22} aria-hidden="true" /></span>
          <div>
            <h1 className="text-xl font-semibold" style={{ color: "#fff" }}>Usuarios en línea</h1>
            <p className="text-sm" style={{ color: "rgb(255 255 255 / 85%)" }}>Quién está conectado y qué está haciendo. Se actualiza solo.</p>
          </div>
        </div>
        <div className="flex gap-3 text-center text-xs">
          {([["Conectados", users], ["Equipos activos", active]] as const).map(([label, total]) => (
            <div key={label} className="min-w-24 rounded-xl bg-white/15 px-4 py-2"><strong className="block text-2xl">{data ? total : "…"}</strong>{label}</div>
          ))}
        </div>
      </header>
      <BotonesExportar className="justify-end" informe={() => ({
        title: "Usuarios en línea",
        tables: [{ headers: ["Nombre", "Usuario", "Rol", "Sucursal", "Pantalla", "Equipo", "Ingresó", "Estado", "Última operación"], rows: (data?.connections ?? []).map((c) => { const idle = minutesBetween(c.ultimaInteraccion, data!.serverTime); return [c.nombre, c.username, c.rol, c.sucursal ?? "", c.detalle ? `${c.pantalla} — ${c.detalle}` : c.pantalla, device(c.agente), time.format(new Date(c.ingreso)), idle >= 5 ? `Ausente ${idle} min` : "Activo", c.ultimaAccion ?? ""]; }) }],
      })} />
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {data?.connections.length === 0 && <p className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center text-sm text-slate-500">No hay usuarios conectados.</p>}
      {!data && !error && <p className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center text-sm text-slate-500">Cargando…</p>}

      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {data?.connections.map((c) => {
          const idle = minutesBetween(c.ultimaInteraccion, data.serverTime);
          const away = idle >= 5;
          const Device = /iPhone|iPad|Android/.test(c.agente ?? "") ? Smartphone : Monitor;
          return (
            <article key={c.key} className={`rounded-2xl border border-t-4 border-slate-200 bg-white p-4 shadow-sm ${away ? "border-t-[#f59e0b]" : "border-t-[#16a34a]"}`}>
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="relative grid size-12 shrink-0 place-items-center rounded-full bg-slate-100 font-bold text-[var(--orbix-brand)]">
                  {initials(c.nombre)}
                  <span className={`absolute bottom-0 right-0 size-3.5 rounded-full border-2 border-white ${away ? "bg-[#f59e0b]" : "bg-[#16a34a]"}`} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold text-slate-800">{c.nombre}</p>
                  <p className="text-xs text-slate-500">{c.username} · {c.rol}{c.sucursal ? ` · ${c.sucursal}` : ""}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${away ? "bg-[#fef3c7] text-[#92400e]" : "bg-[#dcfce7] text-[#166534]"}`}>{away ? `Ausente ${idle} min` : "Activo"}</span>
              </div>
              <p className="my-3 rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-800">En <strong>{c.pantalla}</strong>{c.detalle ? ` — ${c.detalle}` : ""}</p>
              <p className="flex items-start gap-3 text-sm text-slate-700"><Device size={16} className="mt-0.5 shrink-0 text-[var(--orbix-brand)]" aria-hidden="true" /><span>{device(c.agente)}<span className="block text-xs text-slate-500">Ingresó a las {time.format(new Date(c.ingreso))}</span></span></p>
              {c.ultimaAccion && c.ultimaAccionEn && (
                <p className="mt-2.5 flex items-start gap-3 text-sm text-slate-700"><History size={16} className="mt-0.5 shrink-0 text-[var(--orbix-brand)]" aria-hidden="true" /><span>{c.ultimaAccion}<span className="block text-xs text-slate-500">Última operación · {ago(c.ultimaAccionEn, data.serverTime)}</span></span></p>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
