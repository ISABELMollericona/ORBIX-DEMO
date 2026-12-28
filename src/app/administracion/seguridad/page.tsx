"use client";

import { useEffect, useState } from "react";
import { KeyRound, RefreshCw, UserCheck, UserMinus } from "lucide-react";
import { confirmDialog, toast } from "@/lib/notify";
import { BotonesExportar } from "@/components/exportar";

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

const loginReasons: Record<string, string> = {
  LOGIN_EXITOSO: "Ingreso correcto",
  CREDENCIALES_INVALIDAS: "Contraseña incorrecta",
  USUARIO_NO_EXISTENTE: "Usuario no encontrado",
  BLOQUEADO_POR_LIMITE: "Bloqueado por demasiados intentos",
  EN_CURSO: "En curso",
};

function readable(code: string) {
  const text = code.replaceAll("_", " ").toLowerCase().replace("sesion", "sesión");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function deviceName(agent: string | null) {
  if (!agent) return "Dispositivo no registrado";
  if (agent.includes("Electron")) return "Aplicación de escritorio";
  const system = /iPhone|iPad/.test(agent) ? "iPhone o iPad" : agent.includes("Android") ? "Android" : agent.includes("Windows") ? "Windows" : agent.includes("Mac OS") ? "Mac" : agent.includes("Linux") ? "Linux" : null;
  if (!system) return "Otro dispositivo";
  const browser = agent.includes("Edg/") ? "Edge" : agent.includes("Firefox/") ? "Firefox" : agent.includes("Chrome/") ? "Chrome" : "Safari";
  return `${browser} en ${system}`;
}

export default function SecurityPage() {
  const [data, setData] = useState<SecurityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [resetUser, setResetUser] = useState<SecurityUser | null>(null);
  const [password, setPassword] = useState("");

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
    return () => { active = false; };
  }, []);

  async function runUserAction(user: SecurityUser, action: "ACTIVAR" | "INACTIVAR") {
    if (user.role.esAdmin) return;
    if (!(await confirmDialog(`¿${action === "INACTIVAR" ? "Inactivar" : "Activar"} la cuenta de ${user.nombre}?`))) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/administracion/seguridad", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, userId: user.id }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo cambiar el estado.");
      await loadSecurity();
      toast(`Cuenta ${action === "INACTIVAR" ? "inactivada" : "activada"}.`, "success");
    } catch (actionError) {
      toast(actionError instanceof Error ? actionError.message : "No se pudo cambiar el estado.", "error");
    } finally { setSaving(false); }
  }

  async function resetPassword() {
    if (!resetUser) return;
    setSaving(true);
    setError("");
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
      toast("Contraseña restablecida y evento registrado.", "success");
    } catch (actionError) {
      toast(actionError instanceof Error ? actionError.message : "No se pudo restablecer la contraseña.", "error");
    } finally { setSaving(false); }
  }

  async function revokeSession(sessionId: string, userId: number) {
    if (!(await confirmDialog("¿Revocar esta sesión?"))) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/administracion/seguridad", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "REVOCAR_SESION", sessionId, userId }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo revocar la sesión.");
      await loadSecurity();
      toast("Sesión revocada.", "success");
    } catch (actionError) {
      toast(actionError instanceof Error ? actionError.message : "No se pudo revocar la sesión.", "error");
    } finally { setSaving(false); }
  }

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Administración</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Seguridad</h1><p className="mt-2 max-w-3xl text-sm text-slate-500">Audita roles, cuentas, sesiones e intentos de inicio de sesión.</p></div>
        <button type="button" disabled={loading} onClick={() => void loadSecurity().then(() => toast("Auditoría actualizada.", "success")).catch(() => toast("No se pudo ejecutar la auditoría.", "error"))} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-50"><RefreshCw size={15} /> Ejecutar auditoría</button>
        {data && <BotonesExportar informe={() => ({
          title: "Informe de seguridad",
          tables: [
            { titulo: "Cuentas", headers: ["Nombre", "Usuario", "Rol", "Estado"], rows: data.users.map((user) => [user.nombre, user.username, user.role.nombre, user.estado === "ACTIVO" ? "ACTIVO" : "INACTIVO"]) },
            { titulo: "Sesiones activas", headers: ["Usuario", "IP", "Equipo", "Estado"], rows: data.sessions.map((session) => [session.usuario.nombre, session.ip ?? "IP no registrada", deviceName(session.agente), session.activa ? "Activa" : "Revocada"]) },
            { titulo: "Últimos intentos de inicio", headers: ["Resultado", "Usuario", "IP", "Motivo", "Fecha"], rows: data.loginAttempts.map((attempt) => [attempt.exitoso ? "Exitoso" : "Fallido", attempt.identifier, attempt.ip ?? "IP no registrada", attempt.motivo ? loginReasons[attempt.motivo] ?? readable(attempt.motivo) : "Sin motivo", dateTime.format(new Date(attempt.createdAt))]) },
            { titulo: "Actividad auditada", headers: ["Acción", "Dónde", "Fecha"], rows: data.auditRecords.map((record) => [readable(record.accion), record.tabla === "sesiones_usuario" ? "Sesiones" : readable(record.tabla), dateTime.format(new Date(record.createdAt))]) },
          ],
          summary: [["Nivel de seguridad", `${data.level} · ${data.issueCount} hallazgos`]],
        })} />}
      </header>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

      {loading ? <p className="rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500">Ejecutando auditoría…</p> : data && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:col-span-2 xl:col-span-1"><p className="text-xs font-medium text-slate-500">Nivel de seguridad</p><p className="mt-2 text-sm font-bold">{data.level} · {data.issueCount} hallazgos</p></article>
            {[["Activos", data.summary.activeUsers], ["Inactivos", data.summary.inactiveUsers], ["Administradores", data.summary.adminUsers], ["Roles", data.summary.roles], ["Permisos", data.summary.permissions]].map(([label, count]) => <article key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-2 text-lg font-bold">{Number(count)}</p></article>)}
          </section>

          <section className="gg-sec-list overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-slate-800">Cuentas</h2></div>
            <div className="divide-y divide-slate-100">{data.users.map((user) => (
              <div key={user.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <div className="min-w-48 flex-1"><p className="font-medium text-slate-800">{user.nombre}</p><p className="text-xs text-slate-500">{user.username} · {user.role.nombre}</p></div>
                <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold">{user.estado === "ACTIVO" ? "ACTIVO" : "INACTIVO"}</span>
                <button type="button" disabled={saving} onClick={() => setResetUser(user)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-semibold"><KeyRound size={13} /> Contraseña</button>
                <button type="button" disabled={saving || user.role.esAdmin} onClick={() => void runUserAction(user, user.estado === "ACTIVO" ? "INACTIVAR" : "ACTIVAR")} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-semibold">{user.estado === "ACTIVO" ? <UserMinus size={13} /> : <UserCheck size={13} />}{user.estado === "ACTIVO" ? "Inactivar" : "Activar"}</button>
              </div>
            ))}</div>
          </section>

          <section className="gg-sec-list overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-slate-800">Sesiones activas</h2></div>
            {data.sessions.length === 0 ? <p className="px-5 py-8 text-center text-sm text-slate-500">No hay sesiones registradas.</p> : <div className="divide-y divide-slate-100">{data.sessions.map((session) => (
              <div key={session.id} className="flex flex-wrap items-center gap-3 px-5 py-4"><div className="min-w-0 flex-1"><p className="font-medium text-slate-800">{session.usuario.nombre}</p><p className="text-xs text-slate-500">{session.ip ?? "IP no registrada"} · {deviceName(session.agente)}</p></div><span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700">{session.activa ? "Activa" : "Revocada"}</span>{session.activa && <button type="button" disabled={saving} onClick={() => void revokeSession(session.id, session.usuarioId)} className="h-8 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-700">Revocar</button>}</div>
            ))}</div>}
          </section>

          <section className="gg-sec-list overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-slate-800">Últimos intentos de inicio</h2></div>
            {data.loginAttempts.length === 0 ? <p className="px-5 py-8 text-center text-sm text-slate-500">No hay intentos registrados.</p> : <div className="divide-y divide-slate-100">{data.loginAttempts.map((attempt) => (
              <div key={attempt.id} className="flex flex-wrap items-center gap-3 px-5 py-3"><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${attempt.exitoso ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{attempt.exitoso ? "Exitoso" : "Fallido"}</span><span className="text-sm">{attempt.identifier}</span><span className="text-xs text-slate-500">{attempt.ip ?? "IP no registrada"} · {attempt.motivo ? loginReasons[attempt.motivo] ?? readable(attempt.motivo) : "Sin motivo"}</span><span className="ml-auto text-xs text-slate-400">{dateTime.format(new Date(attempt.createdAt))}</span></div>
            ))}</div>}
          </section>

          {data.auditRecords.length > 0 && <section className="gg-sec-audit overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-slate-800">Actividad auditada</h2></div>{data.auditRecords.slice(0, 30).map((record) => <div key={record.id} className="border-b border-slate-100 px-5 py-3 text-sm"><span className="font-medium">{readable(record.accion)}</span><span className="ml-2 text-xs text-slate-500">{record.tabla === "sesiones_usuario" ? "Sesiones" : readable(record.tabla)} · {dateTime.format(new Date(record.createdAt))}</span></div>)}</section>}
        </>
      )}

      {resetUser && (
        <div role="dialog" aria-modal="true" className="orbix-modal-overlay fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4"><div className="orbix-modal orbix-modal-scroll w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"><h2 className="font-semibold">Restablecer contraseña</h2><p className="mt-2 text-sm text-slate-500">Usuario: {resetUser.nombre}</p><label className="mt-4 block text-xs font-medium">Nueva contraseña * <span className="font-normal text-slate-500">(mínimo 12 caracteres)</span><input type="password" minLength={12} maxLength={72} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label><div className="orbix-modal-actions mt-5 flex justify-end gap-2"><button type="button" onClick={() => { setResetUser(null); setPassword(""); }} className="h-9 rounded-lg border px-3 text-sm">Cancelar</button><button type="button" disabled={saving || password.length < 12} onClick={() => void resetPassword()} className="h-9 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white disabled:opacity-50">Restablecer</button></div></div></div>
      )}
    </div>
  );
}
