"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, LoaderCircle, LockKeyhole, UserRound } from "lucide-react";

export function LoginForm({ redirectTo }: { redirectTo: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState("");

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
          mfaCode: mfaCode || undefined,
        }),
      });
      const result = (await response.json()) as { error?: string; mfaRequired?: boolean };
      if (!response.ok) {
        if (result.mfaRequired) setMfaRequired(true);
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
          Usuario o correo electrónico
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
            type="password"
            maxLength={1024}
            className="login-input"
            placeholder="Ingresa tu contraseña"
          />
        </div>
      </div>
      {mfaRequired && (
        <div className="login-field">
          <label className="login-label" htmlFor="mfaCode">Código MFA de 6 dígitos</label>
          <div className="login-input-wrap">
            <LockKeyhole size={17} aria-hidden="true" />
            <input
              required
              id="mfaCode"
              inputMode="numeric"
              autoComplete="one-time-code"
              name="mfaCode"
              value={mfaCode}
              onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              maxLength={6}
              pattern="\d{6}"
              className="login-input"
              placeholder="000000"
            />
          </div>
        </div>
      )}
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
        {submitting ? "Ingresando…" : "Iniciar sesión"}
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
