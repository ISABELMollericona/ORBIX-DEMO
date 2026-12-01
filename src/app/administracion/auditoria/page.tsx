"use client";

import { useEffect, useState } from "react";

type RecordRow = { id: number; tabla: string; accion: string; registroId: number | null; idUsuario: number | null; ip: string | null; createdAt: string };

export default function AuditPage() {
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    void fetch(`/api/auditoria${filter ? `?table=${encodeURIComponent(filter)}` : ""}`, { cache: "no-store" })
      .then(async (response) => { const result = await response.json() as { records?: RecordRow[]; error?: string }; if (!response.ok) throw new Error(result.error || "No se pudo cargar auditoría."); setRecords(result.records ?? []); })
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : "Error de auditoría."));
  }, [filter]);
  return <div className="space-y-7"><header><p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Administración</p><h1 className="mt-2 text-3xl font-semibold">Auditoría</h1></header>{error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}<input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filtrar por tabla" className="h-10 w-full max-w-sm rounded-xl border border-slate-200 px-3 text-sm" /><section className="overflow-hidden rounded-2xl border border-slate-200 bg-white"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-5 py-3">Fecha</th><th className="px-5 py-3">Tabla</th><th className="px-5 py-3">Acción</th><th className="px-5 py-3">Registro</th><th className="px-5 py-3">Usuario</th></tr></thead><tbody className="divide-y divide-slate-100">{records.map((row) => <tr key={row.id}><td className="px-5 py-3">{new Date(row.createdAt).toLocaleString("es-BO")}</td><td className="px-5 py-3">{row.tabla}</td><td className="px-5 py-3">{row.accion}</td><td className="px-5 py-3">{row.registroId ?? "—"}</td><td className="px-5 py-3">{row.idUsuario ?? "—"}</td></tr>)}</tbody></table>{records.length === 0 && <p className="px-5 py-10 text-center text-sm text-slate-500">No hay eventos de auditoría registrados.</p>}</section></div>;
}
