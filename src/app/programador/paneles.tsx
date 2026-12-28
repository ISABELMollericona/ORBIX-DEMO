"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { ModalDialog } from "@/components/modal-dialog";
import type { Estado, Resultado } from "@/lib/migraciones";

const botonClaro = "inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const botonFuerte = "inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white disabled:opacity-50";

export function AccesoProgramador() {
  const [clave, setClave] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function entrar(event: FormEvent) {
    event.preventDefault();
    setOcupado(true);
    setError("");
    try {
      const response = await fetch("/api/programador/acceso", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clave }),
      });
      if (response.ok) return window.location.reload();
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      setError(result.error ?? "No se pudo entrar.");
    } catch {
      setError("No hay conexión.");
    }
    setOcupado(false);
  }

  return (
    <form onSubmit={entrar} className="mx-auto max-w-sm space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
      <h1 className="text-lg font-bold text-slate-900">Guía del programador</h1>
      <label className="block text-sm font-semibold text-slate-700">
        Clave de programador
        <input
          type="password"
          autoComplete="off"
          required
          value={clave}
          onChange={(event) => setClave(event.target.value)}
          className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-normal"
        />
      </label>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <button type="submit" disabled={ocupado} className={`${botonFuerte} w-full`}>{ocupado ? "Comprobando…" : "Entrar"}</button>
    </form>
  );
}

export function CerrarProgramador() {
  return (
    <button
      type="button"
      className={botonClaro}
      onClick={async () => {
        await fetch("/api/programador/acceso", { method: "DELETE" }).catch(() => null);
        window.location.reload();
      }}
    >
      Cerrar
    </button>
  );
}

export function PanelMigraciones() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [resultados, setResultados] = useState<Resultado[]>([]);
  const [error, setError] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const pedir = useCallback(async (init?: RequestInit) => {
    const response = await fetch("/api/programador/migraciones", { cache: "no-store", ...init });
    // El pase dura 30 minutos: al vencer se vuelve a pedir la clave.
    if (response.status === 401) window.location.reload();
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error((result as { error?: string }).error ?? "No se pudo completar.");
    return result;
  }, []);

  const cargar = useCallback(async () => {
    try {
      setEstado((await pedir()) as Estado);
      setError("");
    } catch (problema) {
      setError(problema instanceof Error ? problema.message : "No se pudo completar.");
    }
  }, [pedir]);

  useEffect(() => {
    const timer = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(timer);
  }, [cargar]);

  async function aplicar() {
    if (!estado) return;
    setOcupado(true);
    setResultados([]);
    let fallo = "";
    try {
      const respuesta = (await pedir({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombres: estado.pendientes.map((item) => item.nombre), confirmado: true }),
      })) as { resultados: Resultado[] };
      setResultados(respuesta.resultados);
    } catch (problema) {
      fallo = problema instanceof Error ? problema.message : "No se pudo completar.";
    }
    setConfirmando(false);
    await cargar();
    if (fallo) setError(fallo);
    setOcupado(false);
  }

  const pendientes = estado?.pendientes ?? [];
  const impedido = Boolean(estado?.bloqueo) || pendientes[0]?.problema != null;

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">Migraciones de la base de datos</h2>
        <button type="button" className={botonClaro} disabled={ocupado} onClick={() => void cargar()}>
          <RefreshCw size={15} aria-hidden="true" /> Revisar
        </button>
      </div>

      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
      {!estado && !error && <p className="text-sm text-slate-500">Revisando…</p>}

      {estado && (
        <>
          <p className="break-words text-sm text-slate-600 [&>b]:normal-case">
            Base de datos: <b>{estado.base}</b> · Aplicadas: <b>{estado.aplicadas}</b> · Pendientes: <b>{pendientes.length}</b>
          </p>
          {estado.bloqueo && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{estado.bloqueo}</p>}
          {!estado.bloqueo && pendientes.length === 0 && (
            <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">La base está al día.</p>
          )}
          {pendientes.map((item) => (
            <div key={item.nombre} className="rounded-xl border border-slate-200 p-3">
              <p className="break-all text-sm font-semibold normal-case text-slate-900">{item.nombre}</p>
              {item.problema && <p className="mt-1 text-sm normal-case text-rose-700">No se puede aplicar: {item.problema}</p>}
              <details className="mt-1">
                <summary className="cursor-pointer text-xs text-slate-500">Ver lo que hace</summary>
                <pre className="mt-2 max-h-60 overflow-auto normal-case rounded-lg bg-slate-900 p-3 text-xs leading-5 text-slate-100">{item.sql}</pre>
              </details>
            </div>
          ))}
          {pendientes.length > 0 && (
            <button type="button" className={`${botonFuerte} w-full sm:w-auto`} disabled={ocupado || impedido} onClick={() => setConfirmando(true)}>
              {ocupado ? "Aplicando…" : "Aplicar migraciones"}
            </button>
          )}
          {estado.sinArchivo.length > 0 && (
            <p className="break-all text-xs normal-case text-slate-500">Anotadas en la base sin archivo en el proyecto (no se tocan): {estado.sinArchivo.join(", ")}</p>
          )}
        </>
      )}

      {resultados.length > 0 && (
        <ul role="status" className="space-y-2">
          {resultados.map((item) => (
            <li key={item.nombre} className={`flex gap-2 rounded-lg px-3 py-2 text-sm normal-case ${item.ok ? "bg-green-50 text-green-800" : "bg-rose-50 text-rose-800"}`}>
              {item.ok ? <CheckCircle2 size={18} className="shrink-0" aria-hidden="true" /> : <XCircle size={18} className="shrink-0" aria-hidden="true" />}
              <span className="min-w-0 break-words"><b className="break-all">{item.nombre}</b>: {item.mensaje}</span>
            </li>
          ))}
        </ul>
      )}

      {confirmando && estado && (
        <ModalDialog
          title="¿Aplicar las migraciones?"
          description={`Se van a aplicar ${pendientes.length} en la base «${estado.base}».`}
          confirmLabel="Sí, aplicar"
          busy={ocupado}
          onConfirm={() => void aplicar()}
          onClose={() => setConfirmando(false)}
        >
          <ul className="list-disc space-y-1 pl-5 text-sm normal-case text-slate-700">
            {pendientes.map((item) => <li key={item.nombre} className="break-all">{item.nombre}</li>)}
          </ul>
        </ModalDialog>
      )}
    </section>
  );
}
