"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";

const fields = [
  ["razon_social", "Razón social"],
  ["nombre_comercial", "Nombre comercial"],
  ["nit", "NIT"],
  ["direccion", "Dirección"],
  ["telefono", "Teléfono"],
  ["municipio", "Municipio"],
  ["codigo_sucursal", "Código de sucursal SIN"],
  ["codigo_punto_venta", "Código de punto de venta SIN"],
  ["correo_facturacion", "Correo de facturación"],
] as const;

export default function ConfigurationsPage() {
  const [values, setValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    void fetch("/api/configuraciones", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { values?: Record<string, string>; error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar las configuraciones.");
        setValues(result.values ?? {});
      })
      .catch((requestError: unknown) => {
        setError(requestError instanceof Error ? requestError.message : "No se pudieron cargar las configuraciones.");
      })
      .finally(() => setLoading(false));
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/configuraciones", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudieron guardar las configuraciones.");
      setSuccess("Configuraciones guardadas.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudieron guardar las configuraciones.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Administración</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Configuraciones</h1>
        <p className="mt-2 text-sm text-slate-500">Datos generales de la empresa y parámetros operativos.</p>
      </header>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Cargando configuraciones…</div>
      ) : (
        <form onSubmit={save} className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-2">
          {fields.map(([key, label]) => (
            <label key={key} className="block text-xs font-medium text-slate-600">
              {label}
              <input
                value={values[key] ?? ""}
                onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))}
                maxLength={500}
                className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-800"
              />
            </label>
          ))}
          <div className="md:col-span-2">
            <button type="submit" disabled={saving} className="h-10 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-60">
              {saving ? "Guardando…" : "Guardar configuraciones"}
            </button>
          </div>
        </form>
      )}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
        <div>
          <h2 className="font-semibold text-slate-900">Credenciales e integración SIAT</h2>
          <p className="mt-1 text-sm text-slate-500">
            Configura CUIS, CUFD y códigos oficiales. Las credenciales se cifran y se muestran enmascaradas.
          </p>
        </div>
        <Link href="/siat" className="inline-flex h-10 w-fit items-center rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">
          Abrir configuración SIAT
        </Link>
      </section>
    </div>
  );
}
