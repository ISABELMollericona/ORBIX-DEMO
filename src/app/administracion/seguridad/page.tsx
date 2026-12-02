"use client";

import { useEffect, useState } from "react";
import { KeyRound, RefreshCw, UserCheck, UserMinus } from "lucide-react";

type SecurityUser = {
  id: number;
  nombre: string;
  username: string;
  email: string;
  estado: string;
  role: { esAdmin: boolean; nombre: string };
  branchesCount: number;
};
type AuditRecord = { id: number; tabla: string; accion: string; registroId: number | null; idUsuario: number | null; createdAt: string };
type SessionRecord = { id: string; usuarioId: number; ip: string | null; agente: string | null; activa: boolean; expiresAt: string; usuario: { nombre: string; username: string } };
type LoginAttempt = { id: number; identifier: string; ip: string | null; exitoso: boolean; motivo: string | null; createdAt: string };
type SecurityData = {
  serverTime: string;
  level: "ALTO" | "MEDIO" | "BAJO";
  issueCount: number;
  summary: { activeUsers: number; inactiveUsers: number; adminUsers: number; roles: number; permissions: number; modules: number };
  checks: Record<string, { status: "OK" | "RIESGO"; items: unknown[] }>;
  users: SecurityUser[];
  auditRecords: AuditRecord[];
  sessions: SessionRecord[];
  loginAttempts: LoginAttempt[];
};

const dateTime = new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/La_Paz" });

export default function SecurityPage() {
  const [data, setData] = useState<SecurityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [resetUser, setResetUser] = useState<SecurityUser | null>(null);
  const [password, setPassword] = useState("");
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaSecret, setMfaSecret] = useState("");
  const [mfaCode, setMfaCode] = useState("");

  async function loadSecurity() {
    const response = await fetch("/api/administracion/seguridad", { cache: "no-store" });
    const result = await response.json() as SecurityData & { error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudo ejecutar la auditoría.");
    setData(result);
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/administracion/seguridad", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as SecurityData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo ejecutar la auditoría.");
        if (active) setData(result);
      })
      .catch((loadError: unknown) => { if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo ejecutar la auditoría."); })
      .finally(() => { if (active) setLoading(false); });
    void fetch("/api/auth/mfa", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { enabled?: boolean; secret?: string | null };
        if (active) {
          setMfaEnabled(result.enabled === true);
          setMfaSecret(result.secret ?? "");
        }
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  async function runUserAction(user: SecurityUser, action: "ACTIVAR" | "INACTIVAR") {
    if (user.role.esAdmin) return;
    if (!window.confirm(`${action === "INACTIVAR" ? "Inactivar" : "Activar"} la cuenta de ${user.nombre}?`)) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/administracion/seguridad", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, userId: user.id }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo cambiar el estado.");
      await loadSecurity();
      setSuccess(`Cuenta ${action === "INACTIVAR" ? "inactivada" : "activada"}.`);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "No se pudo cambiar el estado.");
    } finally { setSaving(false); }
  }

  async function resetPassword() {
    if (!resetUser) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/administracion/seguridad", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RESTABLECER_PASSWORD", userId: resetUser.id, password }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo restablecer la contraseña.");
      await loadSecurity();
      setResetUser(null);
      setPassword("");
      setSuccess("Contraseña restablecida y evento registrado.");
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "No se pudo restablecer la contraseña.");
    } finally { setSaving(false); }
  }

  async function enableMfa() {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/auth/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ENABLE", code: mfaCode }),
      });
      const result = await response.json() as { enabled?: boolean; error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo activar MFA.");
      setMfaEnabled(true);
      setMfaSecret("");
      setMfaCode("");
      setSuccess("MFA activado.");
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "No se pudo activar MFA.");
    } finally { setSaving(false); }
  }

  async function disableMfa() {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/auth/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DISABLE" }),
      });
      const result = await response.json() as { enabled?: boolean; error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo desactivar MFA.");
      setMfaEnabled(false);
      setSuccess("MFA desactivado.");
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "No se pudo desactivar MFA.");
    } finally { setSaving(false); }
  }

  async function revokeSession(sessionId: string, userId: number) {
    if (!window.confirm("¿Revocar esta sesión?")) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/administracion/seguridad", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "REVOCAR_SESION", sessionId, userId }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo revocar la sesión.");
      await loadSecurity();
      setSuccess("Sesión revocada.");
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "No se pudo revocar la sesión.");
    } finally { setSaving(false); }
  }

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Administración</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Seguridad</h1><p className="mt-2 max-w-3xl text-sm text-slate-500">Audita roles, cuentas, sesiones e intentos de inicio de sesión.</p></div>
        <button type="button" disabled={loading} onClick={() => void loadSecurity()} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-50"><RefreshCw size={15} /> Ejecutar auditoría</button>
      </header>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-slate-900">Autenticación multifactor</h2>
        {mfaEnabled ? (
          <button type="button" disabled={saving} onClick={() => void disableMfa()} className="mt-3 h-9 rounded-lg border border-rose-200 px-3 text-sm font-semibold text-rose-700 disabled:opacity-50">Desactivar MFA</button>
        ) : (
          <div className="mt-3 grid gap-3 md:grid-cols-[1fr_220px] md:items-end">
            <p className="text-sm text-slate-600">{mfaSecret ? `Clave TOTP: ${mfaSecret}` : "No hay una clave TOTP generada."}</p>
            <div><label className="block text-xs font-medium text-slate-600">Código MFA<input value={mfaCode} inputMode="numeric" maxLength={6} onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, "").slice(0, 6))} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label><button type="button" disabled={saving || mfaCode.length !== 6} onClick={() => void enableMfa()} className="mt-2 h-9 w-full rounded-lg bg-emerald-700 text-sm font-semibold text-white disabled:opacity-50">Activar MFA</button></div>
          </div>
        )}
      </section>

      {loading ? <p className="rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500">Ejecutando auditoría…</p> : data && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:col-span-2"><p className="text-xs font-medium text-slate-500">Nivel de seguridad</p><p className="mt-2 text-sm font-bold">{data.level} · {data.issueCount} hallazgos</p></article>
            {[["Activos", data.summary.activeUsers], ["Inactivos", data.summary.inactiveUsers], ["Administradores", data.summary.adminUsers], ["Roles", data.summary.roles], ["Permisos", data.summary.permissions]].map(([label, count]) => <article key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-2 text-lg font-bold">{Number(count)}</p></article>)}
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-slate-800">Cuentas</h2></div>
            <div className="divide-y divide-slate-100">{data.users.map((user) => (
              <div key={user.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <div className="min-w-48 flex-1"><p className="font-medium text-slate-800">{user.nombre}</p><p className="text-xs text-slate-500">{user.username} · {user.role.nombre}</p></div>
                <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold">{user.estado}</span>
                <button type="button" disabled={saving} onClick={() => setResetUser(user)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-semibold"><KeyRound size={13} /> Contraseña</button>
                <button type="button" disabled={saving || user.role.esAdmin} onClick={() => void runUserAction(user, user.estado === "ACTIVO" ? "INACTIVAR" : "ACTIVAR")} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-semibold">{user.estado === "ACTIVO" ? <UserMinus size={13} /> : <UserCheck size={13} />}{user.estado === "ACTIVO" ? "Inactivar" : "Activar"}</button>
              </div>
            ))}</div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-slate-800">Sesiones activas</h2></div>
            {data.sessions.length === 0 ? <p className="px-5 py-8 text-center text-sm text-slate-500">No hay sesiones registradas.</p> : <div className="divide-y divide-slate-100">{data.sessions.map((session) => (
              <div key={session.id} className="flex flex-wrap items-center gap-3 px-5 py-4"><div className="min-w-0 flex-1"><p className="font-medium text-slate-800">{session.usuario.nombre}</p><p className="text-xs text-slate-500">{session.ip ?? "IP no registrada"} · {session.agente ?? "Agente no registrado"}</p></div><span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700">{session.activa ? "Activa" : "Revocada"}</span>{session.activa && <button type="button" disabled={saving} onClick={() => void revokeSession(session.id, session.usuarioId)} className="h-8 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-700">Revocar</button>}</div>
            ))}</div>}
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-slate-800">Últimos intentos de inicio</h2></div>
            {data.loginAttempts.length === 0 ? <p className="px-5 py-8 text-center text-sm text-slate-500">No hay intentos registrados.</p> : <div className="divide-y divide-slate-100">{data.loginAttempts.map((attempt) => (
              <div key={attempt.id} className="flex flex-wrap items-center gap-3 px-5 py-3"><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${attempt.exitoso ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{attempt.exitoso ? "Exitoso" : "Fallido"}</span><span className="text-sm">{attempt.identifier}</span><span className="text-xs text-slate-500">{attempt.ip ?? "IP no registrada"} · {attempt.motivo ?? "Sin motivo"}</span><span className="ml-auto text-xs text-slate-400">{dateTime.format(new Date(attempt.createdAt))}</span></div>
            ))}</div>}
          </section>

          {data.auditRecords.length > 0 && <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-slate-800">Actividad auditada</h2></div>{data.auditRecords.slice(0, 30).map((record) => <div key={record.id} className="border-b border-slate-100 px-5 py-3 text-sm"><span className="font-medium">{record.accion}</span><span className="ml-2 text-xs text-slate-500">{record.tabla} · {dateTime.format(new Date(record.createdAt))}</span></div>)}</section>}
        </>
      )}

      {resetUser && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4"><div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"><h2 className="font-semibold">Restablecer contraseña</h2><p className="mt-2 text-sm text-slate-500">Usuario: {resetUser.nombre}</p><label className="mt-4 block text-xs font-medium">Nueva contraseña<input type="password" minLength={12} maxLength={72} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => { setResetUser(null); setPassword(""); }} className="h-9 rounded-lg border px-3 text-sm">Cancelar</button><button type="button" disabled={saving || password.length < 12} onClick={() => void resetPassword()} className="h-9 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white disabled:opacity-50">Restablecer</button></div></div></div>
      )}
    </div>
  );
}
