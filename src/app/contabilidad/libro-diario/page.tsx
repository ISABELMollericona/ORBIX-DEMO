"use client";

// Disposición de CHAVIX (contabilidad_librodiario.blade.php): lista a la izquierda y formulario a la derecha.
import { useCallback, useEffect, useRef, useState } from "react";
import { Ban, BookOpen, Check, Filter, Plus, Save, X } from "lucide-react";
import {
  api, errorText, fieldClass, labelClass, primaryButton, secondaryButton, todayInBolivia,
} from "@/app/finanzas/finance-ui";
import { confirmDialog, toast } from "@/lib/notify";
import { BotonesExportar, type Informe } from "@/components/exportar";

type Line = { key: number; idCuenta: string; cuenta: string; glosa: string; debe: string; haber: string };
type Entry = {
  id: number; numero: number; fecha: string; glosa: string; tipoAsiento: string; referencia: string; estado: string;
  totalDebe: number; totalHaber: number;
  detalles: { idCuenta: number; cuenta: string; glosa: string; debe: number; haber: number }[];
};
type Draft = {
  id: number | null; numero: number | null; estado: string;
  fecha: string; tipoAsiento: string; referencia: string; glosa: string; lines: Line[];
};
type Account = { id: number; codigo: string; nombre: string; esDetalle: boolean; estado: string };

const types = [["DIARIO", "Diario"], ["APERTURA", "Apertura"], ["AJUSTE", "Ajuste"], ["CIERRE", "Cierre"]];
const badges: Record<string, string> = {
  BORRADOR: "bg-amber-100 text-amber-800",
  APROBADO: "bg-green-100 text-green-800",
  ANULADO: "bg-rose-100 text-rose-800",
};
const emptyFilters = { desde: "", hasta: "", tipo: "", estado: "" };

export default function JournalPage() {
  const [filters, setFilters] = useState(emptyFilters);
  const [term, setTerm] = useState("");
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [total, setTotal] = useState(0);
  const pageRef = useRef(1);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const nextKey = useRef(1);
  const savedRef = useRef<Draft | null>(null);
  const filtersRef = useRef(filters);
  const termRef = useRef(term);
  const editorRef = useRef<HTMLElement>(null);

  const newLine = (): Line => ({ key: nextKey.current++, idCuenta: "", cuenta: "", glosa: "", debe: "", haber: "" });

  // «more» agrega la siguiente tanda; sin él se vuelve a la primera.
  const load = useCallback((more = false) => {
    pageRef.current = more ? pageRef.current + 1 : 1;
    const params = new URLSearchParams(
      Object.entries({ ...filtersRef.current, buscar: termRef.current.trim(), pagina: String(pageRef.current) }).filter(([, value]) => value),
    );
    return api<{ entries: Entry[]; total: number }>(`/api/contabilidad/asientos?${params}`)
      .then((result) => {
        setTotal(result.total);
        setEntries((current) => more && current
          ? [...current, ...result.entries.filter((entry) => !current.some((shown) => shown.id === entry.id))]
          : result.entries);
      })
      .catch((error: unknown) => { setEntries([]); toast(errorText(error), "error"); });
  }, []);

  useEffect(() => {
    api<{ accounts: Account[] }>("/api/contabilidad/cuentas")
      .then((result) => setAccounts(result.accounts.filter((account) => account.esDetalle && account.estado === "ACTIVO")))
      .catch((error: unknown) => toast(errorText(error), "error"));
  }, []);

  // La lista se recarga al entrar y al escribir en el buscador; los filtros se aplican con «Filtrar».
  useEffect(() => {
    termRef.current = term;
    const timer = window.setTimeout(() => void load(), term ? 400 : 0);
    return () => window.clearTimeout(timer);
  }, [term, load]);

  function setFilter(name: keyof typeof emptyFilters, value: string) {
    const next = { ...filters, [name]: value };
    filtersRef.current = next;
    setFilters(next);
  }

  // En teléfono y tablet el asiento queda debajo de la lista: se lleva a la vista.
  function revealEditor() {
    if (!window.matchMedia("(max-width: 1023.98px) and (pointer: coarse)").matches) return;
    // Solo se mueve <main>: scrollIntoView arrastraría también las barras fijas.
    requestAnimationFrame(() => {
      const editor = editorRef.current;
      const main = editor?.closest("main");
      if (editor && main) main.scrollTop += editor.getBoundingClientRect().top - main.getBoundingClientRect().top;
    });
  }

  function open(entry: Entry) {
    const saved: Draft = {
      id: entry.id, numero: entry.numero, estado: entry.estado, fecha: entry.fecha,
      tipoAsiento: entry.tipoAsiento, referencia: entry.referencia, glosa: entry.glosa,
      lines: entry.detalles.map((line) => ({
        key: nextKey.current++,
        idCuenta: String(line.idCuenta),
        cuenta: line.cuenta,
        glosa: line.glosa,
        debe: line.debe ? line.debe.toFixed(2) : "",
        haber: line.haber ? line.haber.toFixed(2) : "",
      })),
    };
    savedRef.current = saved;
    setDraft(saved);
  }

  function create() {
    setDraft({
      id: null, numero: null, estado: "BORRADOR", fecha: todayInBolivia(),
      tipoAsiento: "DIARIO", referencia: "", glosa: "", lines: [newLine(), newLine()],
    });
  }

  const change = (patch: Partial<Draft>) => setDraft((current) => (current ? { ...current, ...patch } : current));
  const changeLine = (key: number, patch: Partial<Line>) => setDraft((current) => current
    ? { ...current, lines: current.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)) }
    : current);

  const readOnly = draft !== null && draft.estado !== "BORRADOR";
  const totalDebe = draft?.lines.reduce((total, line) => total + (Number(line.debe) || 0), 0) ?? 0;
  const totalHaber = draft?.lines.reduce((total, line) => total + (Number(line.haber) || 0), 0) ?? 0;
  const difference = Math.abs(totalDebe - totalHaber);

  async function save() {
    if (!draft) return;
    if (!draft.fecha || !draft.glosa.trim()) { toast("Fecha y Glosa son obligatorios", "warning"); return; }
    // Las líneas en blanco se ignoran; una a medias se avisa para no perder lo escrito.
    const written = draft.lines.filter((line) => line.idCuenta || line.glosa.trim() || line.debe || line.haber);
    const incomplete = written.find((line) => !line.idCuenta || !(Number(line.debe) > 0 || Number(line.haber) > 0));
    if (incomplete) { toast(`Línea ${draft.lines.indexOf(incomplete) + 1}: elija la cuenta y escriba un monto en Debe o Haber`, "warning"); return; }
    const detalles = written
      .map((line) => ({ idCuenta: Number(line.idCuenta), glosa: line.glosa, debe: Number(line.debe) || 0, haber: Number(line.haber) || 0 }));
    if (detalles.length < 2) { toast("El asiento debe tener al menos 2 líneas con montos", "warning"); return; }
    setSaving(true);
    try {
      const result = await api<{ entry: Entry; message: string; offline?: boolean }>("/api/contabilidad/asientos", {
        id: draft.id, fecha: draft.fecha, glosa: draft.glosa, tipoAsiento: draft.tipoAsiento,
        referencia: draft.referencia, detalles,
      });
      toast(result.message, "success");
      if (result.offline) {
        // Todavía no tiene número: se cierra para no registrarlo dos veces.
        setDraft(null);
        return;
      }
      open(result.entry);
      await load();
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setSaving(false);
    }
  }

  async function changeState(accion: "aprobar" | "anular") {
    if (!draft?.id) return;
    // Aprobar y anular no guardan lo escrito: se avisa para no perderlo.
    const saved = savedRef.current;
    if (accion === "aprobar" && JSON.stringify(draft) !== JSON.stringify(saved)) { toast("Guarde los cambios antes de aprobar", "warning"); return; }
    const question = accion === "aprobar" ? "¿Aprobar este asiento? No podrá modificarse después." : "¿Anular este asiento?";
    if (!await confirmDialog(question)) return;
    setSaving(true);
    try {
      const response = await fetch("/api/contabilidad/asientos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: draft.id, accion }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo completar la operación.");
      toast(result.message ?? "", "success");
      // Se muestra lo que quedó guardado, no lo escrito sin guardar.
      if (saved) setDraft({ ...saved, estado: accion === "aprobar" ? "APROBADO" : "ANULADO" });
      await load();
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setSaving(false);
    }
  }

  async function informe(): Promise<Informe> {
    const all: Entry[] = [];
    for (let page = 1; ; page += 1) {
      const params = new URLSearchParams(Object.entries({ ...filtersRef.current, buscar: termRef.current.trim(), pagina: String(page) }).filter(([, value]) => value));
      const result = await api<{ entries: Entry[]; total: number }>(`/api/contabilidad/asientos?${params}`);
      all.push(...result.entries);
      if (!result.entries.length || all.length >= result.total) break;
    }
    const applied = filtersRef.current;
    const dia = (value: string) => value.split("-").reverse().join("/");
    return {
      title: "Libro Diario",
      tables: [{
        headers: ["Asiento", "Fecha", "Tipo", "Estado", "Referencia", "Glosa", "Cuenta", "Detalle", "Debe", "Haber"],
        rows: all.flatMap((entry) => entry.detalles.map((line) => [entry.numero, dia(entry.fecha), entry.tipoAsiento, entry.estado, entry.referencia ?? "", entry.glosa, line.cuenta, line.glosa ?? "", line.debe.toFixed(2), line.haber.toFixed(2)])),
      }],
      summary: [
        ["Período", applied.desde || applied.hasta ? `${applied.desde ? dia(applied.desde) : "inicio"} al ${applied.hasta ? dia(applied.hasta) : "hoy"}` : "Todo"],
        ...(applied.tipo ? [["Tipo", applied.tipo] as [string, string]] : []),
        ...(applied.estado ? [["Estado", applied.estado] as [string, string]] : []),
        ...(termRef.current.trim() ? [["Búsqueda", termRef.current.trim()] as [string, string]] : []),
        ["Asientos", String(all.length)],
      ],
    };
  }
  return (
    <div className="space-y-3">
      <div className="gf-fill flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-white p-3">
        <label className={labelClass}>Desde<input type="date" value={filters.desde} onChange={(event) => setFilter("desde", event.target.value)} className={fieldClass} /></label>
        <label className={labelClass}>Hasta<input type="date" value={filters.hasta} onChange={(event) => setFilter("hasta", event.target.value)} className={fieldClass} /></label>
        <label className={labelClass}>Tipo
          <select value={filters.tipo} onChange={(event) => setFilter("tipo", event.target.value)} className={fieldClass}>
            <option value="">Todos</option>
            {types.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className={labelClass}>Estado
          <select value={filters.estado} onChange={(event) => setFilter("estado", event.target.value)} className={fieldClass}>
            <option value="">Todos</option>
            <option value="BORRADOR">Borrador</option>
            <option value="APROBADO">Aprobado</option>
            <option value="ANULADO">Anulado</option>
          </select>
        </label>
        <button type="button" onClick={() => void load()} className={secondaryButton}><Filter size={14} /> Filtrar</button>
        <BotonesExportar informe={informe} />
      </div>

      <div className="grid items-start gap-3 lg:grid-cols-[320px_minmax(0,1fr)]">
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between bg-emerald-700 px-3 py-2 text-sm font-semibold text-white">
            <span className="flex items-center gap-2"><BookOpen size={15} /> Asientos</span>
            <button type="button" onClick={() => { create(); revealEditor(); }} className="inline-flex items-center gap-1 rounded border border-white/60 px-2 py-1 text-xs"><Plus size={13} /> Nuevo</button>
          </div>
          <div className="border-b border-slate-100 p-2">
            <input aria-label="Buscar asiento" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Buscar por glosa, nro, referencia..." className={`${fieldClass} mt-0 h-8 text-xs`} />
          </div>
          <div className="gf-entries max-h-[calc(100vh-330px)] overflow-y-auto">
            {!entries?.length ? (
              <p className="px-3 py-8 text-center text-sm text-slate-400">{entries ? "No hay asientos" : "Cargando..."}</p>
            ) : entries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => { open(entry); revealEditor(); }}
                className={`block w-full border-b border-slate-100 px-3 py-2.5 text-left ${draft?.id === entry.id ? "bg-emerald-100" : "hover:bg-slate-50"}`}
              >
                <span className="flex items-center justify-between gap-2">
                  <strong className="text-sm">Asiento #{entry.numero}</strong>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badges[entry.estado] ?? ""}`}>{entry.estado}</span>
                </span>
                <span className="mt-0.5 block truncate text-xs text-slate-600">{entry.glosa}</span>
                <span className="mt-1 flex justify-between text-[11px] text-slate-500">
                  <span>{entry.fecha}</span>
                  <span>D: {entry.totalDebe.toFixed(2)} | H: {entry.totalHaber.toFixed(2)}</span>
                </span>
              </button>
            ))}
            {entries && entries.length > 0 && entries.length < total && (
              <button type="button" onClick={() => void load(true)} className="block w-full px-3 py-3 text-center text-sm font-semibold text-emerald-700">
                Ver más ({entries.length} de {total})
              </button>
            )}
          </div>
        </section>

        <section ref={editorRef} className="min-w-0 rounded-lg border border-slate-200 bg-white">
          {!draft ? (
            <p className="px-4 py-24 text-center text-sm text-slate-400">Seleccione un asiento o cree uno nuevo</p>
          ) : (
            <>
              <div className="gf-fill flex flex-wrap items-end gap-3 border-b border-slate-200 bg-slate-50 p-3">
                <label className={`${labelClass} w-24`}>Nro. Asiento<input readOnly value={draft.numero ?? "Nuevo"} className={`${fieldClass} bg-slate-100`} /></label>
                <label className={labelClass}>Fecha *<input type="date" disabled={readOnly} value={draft.fecha} onChange={(event) => change({ fecha: event.target.value })} className={fieldClass} /></label>
                <label className={labelClass}>Tipo
                  <select disabled={readOnly} value={draft.tipoAsiento} onChange={(event) => change({ tipoAsiento: event.target.value })} className={fieldClass}>
                    {types.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label className={`${labelClass} w-44`}>Doc. Referencia<input disabled={readOnly} maxLength={120} value={draft.referencia} onChange={(event) => change({ referencia: event.target.value })} placeholder="Nro. factura, recibo..." className={fieldClass} /></label>
                <label className={`${labelClass} min-w-[220px] flex-1`}>Glosa / Descripción *<input disabled={readOnly} maxLength={500} value={draft.glosa} onChange={(event) => change({ glosa: event.target.value })} placeholder="Descripción del asiento contable" className={fieldClass} /></label>
              </div>

              <div className="overflow-x-auto">
                <table className="gf-asiento w-full table-fixed text-left">
                  <thead>
                    <tr>
                      <th className="w-[38%]">Cuenta *</th><th>Detalle</th>
                      <th className="w-[110px] text-right">Debe</th><th className="w-[110px] text-right">Haber</th>
                      {!readOnly && <th className="w-[44px]"><span className="sr-only">Quitar</span></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {draft.lines.map((line) => (
                      <tr key={line.key}>
                        <td>
                          <select aria-label="Cuenta" disabled={readOnly} value={line.idCuenta} onChange={(event) => changeLine(line.key, { idCuenta: event.target.value })} className={`${fieldClass} mt-0 h-8 text-xs`}>
                            <option value="" />
                            {line.idCuenta && !accounts.some((account) => String(account.id) === line.idCuenta) && <option value={line.idCuenta}>{line.cuenta}</option>}
                            {accounts.map((account) => <option key={account.id} value={account.id}>{account.codigo} - {account.nombre}</option>)}
                          </select>
                        </td>
                        <td><input aria-label="Detalle" disabled={readOnly} value={line.glosa} onChange={(event) => changeLine(line.key, { glosa: event.target.value })} className={`${fieldClass} mt-0 h-8 text-xs`} /></td>
                        <td><input aria-label="Debe" type="number" min="0" step="0.01" disabled={readOnly} value={line.debe} onChange={(event) => changeLine(line.key, Number(event.target.value) > 0 ? { debe: event.target.value, haber: "" } : { debe: event.target.value })} className={`${fieldClass} mt-0 h-8 text-right text-xs`} /></td>
                        <td><input aria-label="Haber" type="number" min="0" step="0.01" disabled={readOnly} value={line.haber} onChange={(event) => changeLine(line.key, Number(event.target.value) > 0 ? { haber: event.target.value, debe: "" } : { haber: event.target.value })} className={`${fieldClass} mt-0 h-8 text-right text-xs`} /></td>
                        {!readOnly && (
                          <td className="text-center">
                            <button type="button" aria-label="Quitar línea" disabled={draft.lines.length <= 2} onClick={() => change({ lines: draft.lines.filter((other) => other.key !== line.key) })} className="text-rose-600 disabled:opacity-30"><X size={15} /></button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 p-3">
                <div>{!readOnly && <button type="button" onClick={() => change({ lines: [...draft.lines, newLine()] })} className={secondaryButton}><Plus size={14} /> Agregar línea</button>}</div>
                <div className="flex flex-wrap gap-4 text-sm font-semibold">
                  <span><span className="text-xs font-normal text-slate-500">Total Debe:</span> {totalDebe.toFixed(2)}</span>
                  <span><span className="text-xs font-normal text-slate-500">Total Haber:</span> {totalHaber.toFixed(2)}</span>
                  <span><span className="text-xs font-normal text-slate-500">Diferencia:</span> <span className={difference < 0.01 ? "text-green-700" : "text-rose-700"}>{difference.toFixed(2)}</span></span>
                </div>
                <div className="gf-fill flex gap-2">
                  {!readOnly && <button type="button" disabled={saving} onClick={() => void save()} className={primaryButton}><Save size={14} /> Guardar</button>}
                  {draft.id !== null && draft.estado === "BORRADOR" && (
                    <button type="button" disabled={saving} onClick={() => void changeState("aprobar")} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-green-600 px-4 text-sm font-semibold text-white disabled:opacity-50"><Check size={14} /> Aprobar</button>
                  )}
                  {draft.id !== null && draft.estado !== "ANULADO" && (
                    <button type="button" disabled={saving} onClick={() => void changeState("anular")} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white disabled:opacity-50"><Ban size={14} /> Anular</button>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
