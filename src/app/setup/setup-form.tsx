"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";

export function SetupForm() {
  const router = useRouter();
  const [available, setAvailable] = useState<boolean | null>(null);
  const [requiresEnable, setRequiresEnable] = useState(false);
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/auth/setup", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as { available?: boolean; requiresEnable?: boolean; error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo verificar la configuración.");
        if (active) {
          setAvailable(result.available === true);
          setRequiresEnable(result.requiresEnable === true);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setAvailable(false);
          setError(requestError instanceof Error ? requestError.message : "No se pudo verificar la configuración.");
        }
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    const form = event.currentTarget;
    const formData = new FormData(form);
    const credentials = {
      nombre: formData.get("nombre"),
      username: formData.get("username"),
      email: formData.get("email"),
      password: formData.get("password"),
      branchName: formData.get("branchName"),
    };
    try {
      const response = await fetch("/api/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(credentials),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo crear el administrador.");

      const login = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: credentials.username,
          password: credentials.password,
        }),
      });
      const loginResult = (await login.json()) as { error?: string };
      if (!login.ok) {
        setAvailable(false);
        setError(loginResult.error || "La cuenta se creó; ingresa con tus credenciales desde el acceso.");
        form.reset();
        return;
      }
      router.replace("/");
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "No se pudo crear el administrador.");
    } finally {
      setSubmitting(false);
    }
  }

  if (checking) {
    return <p className="mt-7 text-sm text-slate-500">Verificando si la configuración inicial está disponible…</p>;
  }

  if (!available) {
    return (
      <div className="mt-7 space-y-4">
        {error ? (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">{error}</p>
        ) : requiresEnable ? (
          <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
            En producción, habilita temporalmente ORBIX_ALLOW_INITIAL_SETUP en `.env` o completa la configuración desde un entorno local controlado.
          </p>
        ) : (
          <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900">
            La configuración inicial ya fue completada. Los nuevos usuarios y roles se administran dentro de ORBIX.
          </p>
        )}
        <Link href="/login" className="inline-flex h-10 items-center rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800">Ir al inicio de sesión</Link>
      </div>
    );
  }

  return (
    <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-slate-700">Nombre completo</span>
        <input required minLength={2} maxLength={150} name="nombre" autoComplete="name" className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-emerald-600" />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-slate-700">Usuario</span>
        <input required minLength={3} maxLength={50} pattern="[a-zA-Z0-9._\-]{3,50}" name="username" autoComplete="username" className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-emerald-600" />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-slate-700">Correo electrónico</span>
        <input required type="email" maxLength={254} name="email" autoComplete="email" className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-emerald-600" />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-slate-700">Contraseña (mínimo 12 caracteres)</span>
        <input required type="password" minLength={12} maxLength={72} name="password" autoComplete="new-password" className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-emerald-600" />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-slate-700">Sucursal principal</span>
        <input required minLength={2} maxLength={120} name="branchName" autoComplete="organization" className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-emerald-600" />
      </label>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">{error}</p>}
      <button type="submit" disabled={submitting} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-70">
        {submitting && <LoaderCircle size={16} className="animate-spin" />}
        {submitting ? "Creando cuenta…" : "Crear cuenta administradora"}
      </button>
      <p className="text-xs leading-5 text-slate-500">La cuenta y el rol se guardan en la base de datos. No hay credenciales predeterminadas.</p>
    </form>
  );
}
