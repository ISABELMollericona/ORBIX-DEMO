"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole, UserRound } from "lucide-react";

export function LoginForm({ redirectTo }: { redirectTo: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    const formData = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: formData.get("identifier"),
          password: formData.get("password"),
          remember: formData.get("remember") === "on",
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(result.error || "No fue posible iniciar sesión.");
        return;
      }

      router.replace(
        redirectTo.startsWith("/") && !redirectTo.startsWith("//") ? redirectTo : "/",
      );
      router.refresh();
    } catch {
      setError("No se pudo conectar con el servidor. Inténtalo nuevamente.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="login-form" onSubmit={handleSubmit}>
      <div className="login-field">
        <label className="login-label" htmlFor="identifier">
          Usuario
        </label>
        <div className="login-input-wrap">
          <UserRound size={17} aria-hidden="true" />
          <input
            required
            id="identifier"
            autoComplete="username"
            name="identifier"
            maxLength={255}
            className="login-input"
            placeholder="Ingresa tu usuario"
          />
        </div>
      </div>
      <div className="login-field">
        <label className="login-label" htmlFor="password">Contraseña</label>
        <div className="login-input-wrap">
          <LockKeyhole size={17} aria-hidden="true" />
          <input
            required
            id="password"
            autoComplete="current-password"
            name="password"
            type={showPassword ? "text" : "password"}
            maxLength={1024}
            className="login-input"
            placeholder="Ingresa tu contraseña"
          />
          <button
            type="button"
            onClick={() => setShowPassword((current) => !current)}
            aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
            style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", display: "grid", cursor: "pointer" }}
          >
            {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-[13px] text-slate-600">
        <input type="checkbox" name="remember" className="size-4 accent-[var(--orbix-brand)]" />
        Recordar sesión
      </label>
      {error && (
        <p
          role="alert"
          className="login-error"
        >
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={submitting}
        className="login-submit"
      >
        {submitting ? <LoaderCircle size={17} className="animate-spin" /> : null}
        {submitting ? "Ingresando…" : "Iniciar Sesión"}
        {!submitting && <ArrowRight size={17} />}
      </button>
      <p className="login-protected">
        <LockKeyhole size={13} aria-hidden="true" />
        Acceso protegido para personal autorizado
      </p>
      <p className="login-setup">
        <Link href="/setup">
          Configuración inicial (solo una vez)
        </Link>
      </p>
    </form>
  );
}
