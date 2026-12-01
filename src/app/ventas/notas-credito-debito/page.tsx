"use client";

import { useEffect, useState, type FormEvent } from "react";

type RecordRow = { id: number; tipo: string; nroNota: string | null; nombreRazonSocial: string | null; glosaObservacion: string | null; estado: string; createdAt: string };

export default function NotesPage() {
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [tipo, setTipo] = useState("CREDITO");
  const [nroNota, setNroNota] = useState("");
  const [razonSocial, setRazonSocial] = useState("");
  const [glosa, setGlosa] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    const response = await fetch("/api/notas-credito-debito", { cache: "no-store" });
    const result = await response.json() as { records?: RecordRow[]; error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudieron cargar las notas.");
    setRecords(result.records ?? []);
  }
  useEffect(() => { void load().catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : "Error al cargar notas.")); }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setSuccess("");
    const response = await fetch("/api/notas-credito-debito", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo, nroNota, nombreRazonSocial: razonSocial, glosaObservacion: glosa }) });
    const result = await response.json() as { error?: string };
    if (!response.ok) { setError(result.error || "No se pudo registrar la nota."); return; }
    setNroNota(""); setRazonSocial(""); setGlosa(""); setSuccess("Nota registrada.");
    await load();
  }
  return <div className="space-y-7"><header><p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Ventas</p><h1 className="mt-2 text-3xl font-semibold">Notas Crédito/Débito</h1></header>{error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}{success && <p role="status" className="rounded-xl border border-emerald-50 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}<form onSubmit={save} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 md:grid-cols-2"><label className="text-xs font-medium text-slate-600">Tipo<select value={tipo} onChange={(event) => setTipo(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"><option value="CREDITO">Crédito</option><option value="DEBITO">Débito</option></select></label><label className="text-xs font-medium text-slate-600">Número de nota<input value={nroNota} onChange={(event) => setNroNota(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label><label className="text-xs font-medium text-slate-600 md:col-span-2">Razón social<input value={razonSocial} onChange={(event) => setRazonSocial(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label><label className="text-xs font-medium text-slate-600 md:col-span-2">Glosa<textarea required value={glosa} onChange={(event) => setGlosa(event.target.value)} className="mt-1.5 min-h-24 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" /></label><div><button className="h-10 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white">Registrar nota</button></div></form><section className="overflow-hidden rounded-2xl border border-slate-200 bg-white"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-5 py-3">Tipo</th><th className="px-5 py-3">Número</th><th className="px-5 py-3">Razón social</th><th className="px-5 py-3">Estado</th><th className="px-5 py-3">Fecha</th></tr></thead><tbody className="divide-y divide-slate-100">{records.map((record) => <tr key={record.id}><td className="px-5 py-3">{record.tipo}</td><td className="px-5 py-3">{record.nroNota ?? `Nota #${record.id}`}</td><td className="px-5 py-3">{record.nombreRazonSocial ?? "—"}</td><td className="px-5 py-3">{record.estado}</td><td className="px-5 py-3">{new Date(record.createdAt).toLocaleString("es-BO")}</td></tr>)}</tbody></table>{records.length === 0 && <p className="px-5 py-10 text-center text-sm text-slate-500">No hay notas registradas.</p>}</section></div>;
}
