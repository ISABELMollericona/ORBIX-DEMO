"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { KeyRound, Pencil, Plus, Save, Search, ShieldCheck, ToggleLeft, ToggleRight, Users, X } from "lucide-react";
import { PermissionsMatrix } from "./permissions-matrix";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { BotonesExportar } from "@/components/exportar";

type Role = {
  id: number;
  nombre: string;
  descripcion: string | null;
  esAdmin: boolean;
  estado: number;
  usersCount: number;
  permissionCount: number;
};
type ManagedUser = {
  id: number;
  nombre: string;
  apellidos: string | null;
  ci: string | null;
  username: string;
  email: string;
  telefono: string | null;
  estado: string;
  createdAt: string;
  rol: { id: number; nombre: string };
};
type AdminData = {
  users: ManagedUser[];
  roles: Role[];
};
type UserDraft = {
  nombre: string;
  apellidos: string;
  ci: string;
  username: string;
  email: string;
  telefono: string;
  password: string;
  roleId: string;
  estado: "ACTIVO" | "INACTIVO";
};
type RoleDraft = { id: number | null; nombre: string; descripcion: string; estado: 0 | 1 };
type Tab = "usuarios" | "roles" | "permisos";

const emptyUser: UserDraft = {
  nombre: "",
  apellidos: "",
  ci: "",
  username: "",
  email: "",
  telefono: "",
  password: "",
  roleId: "",
  estado: "ACTIVO",
};
const emptyRole: RoleDraft = { id: null, nombre: "", descripcion: "", estado: 1 };
const fieldClass = "mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm";
const dateTimeFormatter = new Intl.DateTimeFormat("es-BO", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "America/La_Paz",
});
const formatCreated = (value: string) => dateTimeFormatter.format(new Date(value)).replace(",", "");
const fullName = (user: ManagedUser) =>
  `${[user.nombre, user.apellidos].filter(Boolean).join(" ")} (@${user.username})`;

async function readApiResponse<T>(response: Response, fallbackError: string): Promise<T> {
  const text = await response.text();
  let payload: unknown;
  if (text.trim()) {
    try {
      payload = JSON.parse(text);
    } catch {
      if (response.ok) {
        throw new Error(`${fallbackError} El servidor devolvió una respuesta inválida.`);
      }
    }
  }

  if (!response.ok) {
    const apiError =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : `${fallbackError} (HTTP ${response.status}).`;
    throw new Error(apiError);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error(`${fallbackError} El servidor devolvió una respuesta vacía o inválida.`);
  }
  return payload as T;
}

export default function UsersPage() {
  const touchLayout = useTouchLayout();
  const [data, setData] = useState<AdminData>({ users: [], roles: [] });
  const [tab, setTab] = useState<Tab>("usuarios");
  const [userDraft, setUserDraft] = useState<UserDraft>(emptyUser);
  const [roleDraft, setRoleDraft] = useState<RoleDraft>(emptyRole);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [requestedRole, setRequestedRole] = useState<{ id: number; nonce: number } | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [roleSearch, setRoleSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  function showToast(message: string, type: "success" | "error" = "success") {
    setToast({ message, type });
  }

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function loadAdminData() {
    const response = await fetch("/api/usuarios", { cache: "no-store" });
    const result = await readApiResponse<AdminData>(response, "No se pudo cargar la administración.");
    setData({ users: result.users, roles: result.roles });
    setLoadFailed(false);
  }

  async function retryAdminData() {
    setLoading(true);
    setError("");
    try {
      await loadAdminData();
    } catch (loadError) {
      setLoadFailed(true);
      setError(loadError instanceof Error ? loadError.message : "Error al cargar la administración.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/usuarios", { cache: "no-store" })
      .then(async (response) => {
        const result = await readApiResponse<AdminData>(response, "No se pudo cargar la administración.");
        if (active) {
          setData({ users: result.users, roles: result.roles });
          setLoadFailed(false);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setLoadFailed(true);
          setError(loadError instanceof Error ? loadError.message : "Error al cargar la administración.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleUsers = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return data.users.filter((user) => {
      const textMatch = !term || [
        user.nombre,
        user.apellidos ?? "",
        user.ci ?? "",
        user.username,
        user.email,
        user.telefono ?? "",
        user.rol.nombre,
        [user.nombre, user.apellidos].filter(Boolean).join(" "),
      ].some((value) => value.toLocaleLowerCase().includes(term));
      const roleMatch = !roleFilter || String(user.rol.id) === roleFilter;
      const stateMatch = !statusFilter ||
        (statusFilter === "1" ? user.estado === "ACTIVO" : user.estado !== "ACTIVO");
      return textMatch && roleMatch && stateMatch;
    });
  }, [data.users, roleFilter, search, statusFilter]);

  const visibleRoles = useMemo(() => {
    const term = roleSearch.trim().toLocaleLowerCase();
    return data.roles.filter((role) =>
      !term ||
      role.nombre.toLocaleLowerCase().includes(term) ||
      (role.descripcion ?? "").toLocaleLowerCase().includes(term),
    );
  }, [data.roles, roleSearch]);

  const pageCount = Math.max(1, Math.ceil(visibleUsers.length / pageSize));
  const pagedUsers = visibleUsers.slice((page - 1) * pageSize, page * pageSize);
  function openNewUser() {
    setEditingUserId(null);
    setUserDraft(emptyUser);
    setError("");
    setUserModalOpen(true);
  }

  function openEditUser(user: ManagedUser) {
    setEditingUserId(user.id);
    setUserDraft({
      nombre: user.nombre,
      apellidos: user.apellidos ?? "",
      ci: user.ci ?? "",
      username: user.username,
      email: user.email,
      telefono: user.telefono ?? "",
      password: "",
      roleId: String(user.rol.id),
      estado: user.estado === "ACTIVO" ? "ACTIVO" : "INACTIVO",
    });
    setError("");
    setUserModalOpen(true);
  }

  async function saveUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userDraft.nombre.trim() || !userDraft.email.trim() || !userDraft.roleId) {
      showToast("Complete los campos obligatorios (*)", "error");
      return;
    }
    if (!editingUserId && !userDraft.ci.trim()) {
      showToast("El Carnet de Identidad (CI) es obligatorio para nuevos usuarios", "error");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(editingUserId ? `/api/usuarios/${editingUserId}` : "/api/usuarios", {
        method: editingUserId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...userDraft, roleId: Number(userDraft.roleId) }),
      });
      const result = await readApiResponse<{ message: string }>(response, "Error al guardar");
      showToast(result.message);
      setUserModalOpen(false);
      await loadAdminData();
    } catch (saveError) {
      showToast(saveError instanceof Error ? saveError.message : "Error al guardar", "error");
    } finally {
      setSaving(false);
    }
  }

  async function toggleUserState(user: ManagedUser) {
    const estado = user.estado === "ACTIVO" ? "INACTIVO" : "ACTIVO";
    setSaving(true);
    try {
      const response = await fetch(`/api/usuarios/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SET_STATE", estado }),
      });
      const result = await readApiResponse<{ message: string }>(response, "No se pudo cambiar el estado");
      showToast(result.message);
    } catch (stateError) {
      showToast(stateError instanceof Error ? stateError.message : "No se pudo cambiar el estado", "error");
    } finally {
      await loadAdminData().catch(() => setLoadFailed(true));
      setSaving(false);
    }
  }

  function openNewRole() {
    setRoleDraft(emptyRole);
    setRoleModalOpen(true);
  }

  function openEditRole(role: Role) {
    setRoleDraft({
      id: role.id,
      nombre: role.nombre,
      descripcion: role.descripcion ?? "",
      estado: role.estado === 1 ? 1 : 0,
    });
    setRoleModalOpen(true);
  }

  async function saveRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!roleDraft.nombre.trim()) {
      showToast("El nombre del rol es obligatorio", "error");
      return;
    }
    setSaving(true);
    try {
      const fields = { nombre: roleDraft.nombre, descripcion: roleDraft.descripcion, estado: roleDraft.estado };
      const response = await fetch("/api/roles", {
        method: roleDraft.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(roleDraft.id ? { action: "UPDATE", roleId: roleDraft.id, ...fields } : fields),
      });
      const result = await readApiResponse<{ message: string }>(response, "No se pudo guardar el rol");
      showToast(result.message);
      setRoleModalOpen(false);
      await loadAdminData();
    } catch (saveError) {
      showToast(saveError instanceof Error ? saveError.message : "No se pudo guardar el rol", "error");
    } finally {
      setSaving(false);
    }
  }

  async function toggleRoleState(role: Role) {
    if (!window.confirm("¿Cambiar el estado de este rol?")) return;
    setSaving(true);
    try {
      const response = await fetch("/api/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SET_STATE", roleId: role.id }),
      });
      const result = await readApiResponse<{ message: string }>(response, "No se pudo cambiar el estado del rol");
      showToast(result.message);
      await loadAdminData();
    } catch (stateError) {
      showToast(stateError instanceof Error ? stateError.message : "No se pudo cambiar el estado del rol", "error");
    } finally {
      setSaving(false);
    }
  }

  function openRolePermissions(role: Role) {
    setTab("permisos");
    setRequestedRole({ id: role.id, nonce: Date.now() });
  }

  const toggleIcon = (active: boolean) => (active ? <ToggleRight size={16} className="text-emerald-600" /> : <ToggleLeft size={16} />);
  const actionClass = "grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50";

  return (
    <div className="space-y-5">
      {loadFailed && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <span>{error || "No se pudo cargar la administración."}</span>
          <button type="button" onClick={() => void retryAdminData()} disabled={loading} className="h-9 rounded-lg border border-rose-300 px-3 font-semibold disabled:opacity-50">
            {loading ? "Reintentando…" : "Reintentar"}
          </button>
        </div>
      )}
      {toast && (
        <p role="status" className={`fixed right-4 top-4 z-[60] max-w-sm rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-lg ${toast.type === "error" ? "bg-rose-600" : "bg-emerald-600"}`}>
          {toast.message}
        </p>
      )}

      <div className="gg-tabs flex flex-wrap border-b border-slate-200" role="tablist" aria-label="Administración de usuarios">
        {([
          ["usuarios", "Usuarios", Users, data.users.length],
          ["roles", "Roles", ShieldCheck, data.roles.length],
          ["permisos", "Permisos por área", KeyRound, null],
        ] as const).map(([id, label, Icon, total]) => (
          <button
            key={id}
            id={`tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition ${
              tab === id ? "border-[var(--orbix-brand)] text-[var(--orbix-brand)]" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Icon size={16} /> {label}
            {total !== null && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{loading || loadFailed ? "—" : total}</span>}
          </button>
        ))}
      </div>

      {!loading && !loadFailed && (tab === "usuarios" || tab === "roles") && (
        <BotonesExportar className="justify-end" informe={() => tab === "usuarios" ? {
          title: "Usuarios",
          tables: [{ headers: ["Usuario", "Nombre", "Apellidos", "CI", "Email", "Teléfono", "Rol", "Estado", "Creado"], rows: visibleUsers.map((user) => [user.username, user.nombre, user.apellidos ?? "", user.ci ?? "", user.email, user.telefono ?? "", user.rol.nombre, user.estado === "ACTIVO" ? "Activo" : "Inactivo", formatCreated(user.createdAt)]) }],
          summary: [["Usuarios", String(visibleUsers.length)]],
        } : {
          title: "Roles",
          tables: [{ headers: ["Nombre", "Descripción", "Usuarios", "Permisos", "Estado"], rows: visibleRoles.map((role) => [role.nombre, role.descripcion ?? "", role.usersCount, role.permissionCount, role.estado === 1 ? "Activo" : "Inactivo"]) }],
          summary: [["Roles", String(visibleRoles.length)]],
        }} />
      )}
      {tab === "usuarios" && (
        <section id="panel-usuarios" role="tabpanel" aria-labelledby="tab-usuarios" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
            <label className="relative min-w-56 flex-1">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input aria-label="Buscar por nombre, email o usuario" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Buscar por nombre, email, usuario..." className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm" />
            </label>
            <select aria-label="Filtrar por rol" value={roleFilter} onChange={(event) => { setRoleFilter(event.target.value); setPage(1); }} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm">
              <option value="">Todos los roles</option>
              {data.roles.map((role) => <option key={role.id} value={role.id}>{role.nombre}</option>)}
            </select>
            <select aria-label="Filtrar por estado" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm">
              <option value="">Todos</option><option value="1">Activos</option><option value="0">Inactivos</option>
            </select>
            <button type="button" disabled={loading || loadFailed} onClick={openNewUser} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white hover:bg-[var(--orbix-brand-dark)] disabled:opacity-50">
              <Plus size={16} /> Nuevo Usuario
            </button>
          </div>
          {loading ? <p className="px-5 py-10 text-sm text-slate-500">Cargando usuarios…</p> : loadFailed ? (
            <p className="px-5 py-10 text-center text-sm text-rose-700">No se pudieron cargar los usuarios. Revisa el error anterior e inténtalo de nuevo.</p>
          ) : pagedUsers.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">{data.users.length ? "No hay usuarios que coincidan con los filtros." : "No hay usuarios registrados."}</p>
          ) : (
            <div>
              <>
              <div className="users-table-scroll tabla-fija overflow-auto">
                <table className="w-full min-w-[1150px] table-fixed text-left text-sm">
                <colgroup>
                  <col className="w-[10%]" />
                  <col className="w-[11%]" />
                  <col className="w-[11%]" />
                  <col className="w-[8%]" />
                  <col className="w-[14%]" />
                  <col className="w-[8%]" />
                  <col className="w-[11%]" />
                  <col className="w-[7%]" />
                  <col className="w-[11%]" />
                  <col className="w-[9%]" />
                </colgroup>
                <thead className="text-xs uppercase tracking-wide">
                  <tr>
                    <th className="px-4 py-3">USUARIO</th>
                    <th className="px-4 py-3">NOMBRE</th>
                    <th className="px-4 py-3">APELLIDOS</th>
                    <th className="px-4 py-3">CI</th>
                    <th className="px-4 py-3">EMAIL</th>
                    <th className="px-4 py-3">TELÉFONO</th>
                    <th className="px-4 py-3">ROL</th>
                    <th className="px-4 py-3">ESTADO</th>
                    <th className="px-4 py-3">CREADO</th>
                    <th className="px-4 py-3">ACCIONES</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedUsers.map((user) => (
                    <tr key={user.id}>
                      <td className="px-4 py-3">
                        <span className="block break-words font-medium text-slate-800">{user.username}</span>
                      </td>
                      <td className="break-words px-4 py-3 text-slate-600">{user.nombre}</td>
                      <td className="break-words px-4 py-3 text-slate-600">{user.apellidos || "—"}</td>
                      <td className="break-words px-4 py-3 text-slate-600">{user.ci || "—"}</td>
                      <td className="break-all px-4 py-3 text-slate-600">{user.email}</td>
                      <td className="break-words px-4 py-3 text-slate-600">{user.telefono || "—"}</td>
                      <td className="break-words px-4 py-3 text-slate-600">{user.rol.nombre}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${user.estado === "ACTIVO" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                          {user.estado === "ACTIVO" ? "Activo" : "Inactivo"}
                        </span>
                      </td>
                      <td className="break-words px-4 py-3 text-xs text-slate-600">
                        {formatCreated(user.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => openEditUser(user)} aria-label={`Editar ${user.nombre}`} title="Editar" className={actionClass}><Pencil size={14} /></button>
                          <button type="button" disabled={saving} onClick={() => void toggleUserState(user)} aria-label={`${user.estado === "ACTIVO" ? "Desactivar" : "Activar"} ${user.nombre}`} title={user.estado === "ACTIVO" ? "Desactivar" : "Activar"} className={actionClass}>{toggleIcon(user.estado === "ACTIVO")}</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                </table>
              </div>
              <div className="users-mobile-list">
                {pagedUsers.map((user) => (
                <article key={user.id} className="users-mobile-card">
                  <div className="users-mobile-card-header">
                    <div className="min-w-0">
                      <h2>{fullName(user)}</h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditUser(user)}
                      aria-label={`Editar ${user.nombre}`}
                      className="grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                    >
                      <Pencil size={15} />
                    </button>
                    <button type="button" disabled={saving} onClick={() => void toggleUserState(user)} aria-label={`${user.estado === "ACTIVO" ? "Desactivar" : "Activar"} ${user.nombre}`} className="grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50">{toggleIcon(user.estado === "ACTIVO")}</button>
                  </div>
                  <dl className="users-mobile-details">
                    <div>
                      <dt>CI</dt>
                      <dd>{user.ci || "—"}</dd>
                    </div>
                    <div>
                      <dt>Correo</dt>
                      <dd className="break-all">{user.email}</dd>
                    </div>
                    <div>
                      <dt>Teléfono</dt>
                      <dd>{user.telefono || "—"}</dd>
                    </div>
                    <div>
                      <dt>Rol</dt>
                      <dd>{user.rol.nombre}</dd>
                    </div>
                    <div>
                      <dt>Estado</dt>
                      <dd>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${user.estado === "ACTIVO" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                          {user.estado === "ACTIVO" ? "Activo" : "Inactivo"}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt>Creado</dt>
                      <dd>{formatCreated(user.createdAt)}</dd>
                    </div>
                  </dl>
                </article>
                ))}
              </div>
              </>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 gg-pager border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
            <span>{loading ? "Cargando usuarios…" : loadFailed ? "Datos no disponibles" : visibleUsers.length === 0 ? "Sin resultados" : `Mostrando ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, visibleUsers.length)} de ${visibleUsers.length}`}</span>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2">Por página
                <select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }} className="h-8 rounded border border-slate-200 bg-white px-2">
                  {[5, 10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
              </label>
              <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} className="h-8 rounded border border-slate-200 px-3 disabled:opacity-40">Anterior</button>
              <span>Página {page} de {pageCount}</span>
              <button type="button" disabled={page >= pageCount} onClick={() => setPage((current) => current + 1)} className="h-8 rounded border border-slate-200 px-3 disabled:opacity-40">Siguiente</button>
            </div>
          </div>
        </section>
      )}

      {tab === "roles" && (
        <section id="panel-roles" role="tabpanel" aria-labelledby="tab-roles" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="gg-actions flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
            <label className="relative min-w-56 flex-1">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input aria-label="Buscar rol" value={roleSearch} onChange={(event) => setRoleSearch(event.target.value)} placeholder="Buscar rol..." className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm" />
            </label>
            <button type="button" disabled={loading || loadFailed} onClick={openNewRole} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white hover:bg-[var(--orbix-brand-dark)] disabled:opacity-50"><Plus size={16} /> Nuevo Rol</button>
          </div>
          {loading ? <p className="px-5 py-10 text-sm text-slate-500">Cargando roles…</p> : loadFailed ? (
            <p className="px-5 py-10 text-center text-sm text-rose-700">No se pudieron cargar los roles. Revisa el error anterior e inténtalo de nuevo.</p>
          ) : (
            <div className="gg-roles-table tabla-fija overflow-auto">
              <table className="w-full min-w-[980px] table-fixed text-left text-sm">
                <colgroup>
                  <col className="w-[20%]" />
                  <col className="w-[31%]" />
                  <col className="w-[12%]" />
                  <col className="w-[12%]" />
                  <col className="w-[11%]" />
                  <col className="w-[14%]" />
                </colgroup>
                <thead className="text-xs uppercase tracking-wide"><tr><th className="px-4 py-3">NOMBRE</th><th className="px-4 py-3">DESCRIPCIÓN</th><th className="px-4 py-3">USUARIOS</th><th className="px-4 py-3">PERMISOS</th><th className="px-4 py-3">ESTADO</th><th className="px-4 py-3">ACCIONES</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRoles.map((role) => (
                    <tr key={role.id}>
                      <td className="role-name-cell px-4 py-3 font-medium text-slate-800"><span className="role-name">{role.nombre}</span></td>
                      <td className="px-4 py-3 text-slate-600">{role.descripcion || "—"}</td>
                      <td className="px-4 py-3 text-slate-600">{role.usersCount} usuarios</td>
                      <td className="px-4 py-3 text-slate-600">{role.permissionCount} permisos</td>
                      <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${role.estado === 1 ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{role.estado === 1 ? "Activo" : "Inactivo"}</span></td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => openEditRole(role)} aria-label={`Editar ${role.nombre}`} title="Editar" className={actionClass}><Pencil size={13} /></button>
                          <button type="button" onClick={() => openRolePermissions(role)} aria-label={`Permisos de ${role.nombre}`} title="Permisos" className={actionClass}><KeyRound size={13} /></button>
                          <button type="button" disabled={saving} onClick={() => void toggleRoleState(role)} aria-label={`${role.estado === 1 ? "Desactivar" : "Activar"} ${role.nombre}`} title={role.estado === 1 ? "Desactivar" : "Activar"} className={actionClass}>{toggleIcon(role.estado === 1)}</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {visibleRoles.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No hay roles que coincidan.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
          {touchLayout === "mobile" && !loading && !loadFailed && (
            <div className="gg-card-list">
              {visibleRoles.map((role) => (
                <article key={role.id} className="gg-card">
                  <div className="gg-card-head">
                    <h2>{role.nombre}</h2>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${role.estado === 1 ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{role.estado === 1 ? "Activo" : "Inactivo"}</span>
                  </div>
                  <p className="gg-card-note">{role.descripcion || "Sin descripción"}</p>
                  <dl className="gg-card-details">
                    <div><dt>Usuarios</dt><dd>{role.usersCount}</dd></div>
                    <div><dt>Permisos</dt><dd>{role.permissionCount}</dd></div>
                  </dl>
                  <div className="gg-card-actions">
                    <button type="button" onClick={() => openEditRole(role)}><Pencil size={15} /> Editar</button>
                    <button type="button" onClick={() => openRolePermissions(role)}><KeyRound size={15} /> Permisos</button>
                    <button type="button" disabled={saving} onClick={() => void toggleRoleState(role)}>{toggleIcon(role.estado === 1)} {role.estado === 1 ? "Desactivar" : "Activar"}</button>
                  </div>
                </article>
              ))}
              {visibleRoles.length === 0 && <p className="gg-empty">No hay roles que coincidan.</p>}
            </div>
          )}
        </section>
      )}

      <section id="panel-permisos" role="tabpanel" aria-labelledby="tab-permisos" hidden={tab !== "permisos"}>
        <PermissionsMatrix roles={data.roles} requestedRole={requestedRole} onToast={showToast} onSaved={() => void loadAdminData()} />
      </section>

      {userModalOpen && (
        <div className="orbix-modal-overlay fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="user-modal-title" className="orbix-modal orbix-modal-scroll max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-xl">
            <header className="flex items-center justify-between bg-[var(--orbix-brand)] px-5 py-3 text-white">
              <h2 id="user-modal-title" className="text-base font-semibold">{editingUserId ? "Editar Usuario" : "Nuevo Usuario"}</h2>
              <button type="button" aria-label="Cerrar" onClick={() => setUserModalOpen(false)} className="grid size-8 place-items-center rounded-lg hover:bg-white/15"><X size={18} /></button>
            </header>
            <form noValidate onSubmit={saveUser} className="grid gap-4 p-5 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">Nombre *
                <input maxLength={150} placeholder="Nombre" value={userDraft.nombre} onChange={(event) => setUserDraft((current) => ({ ...current, nombre: event.target.value }))} className={fieldClass} />
              </label>
              <label className="text-sm font-medium text-slate-700">Apellidos
                <input maxLength={150} placeholder="Apellidos" value={userDraft.apellidos} onChange={(event) => setUserDraft((current) => ({ ...current, apellidos: event.target.value }))} className={fieldClass} />
              </label>
              <label className="text-sm font-medium text-slate-700">Carnet de Identidad (CI){editingUserId ? "" : " *"}
                <input maxLength={40} placeholder="Ej: 12345678" value={userDraft.ci} onChange={(event) => setUserDraft((current) => ({ ...current, ci: event.target.value }))} className={fieldClass} />
              </label>
              <label className="text-sm font-medium text-slate-700">Username
                <input maxLength={50} placeholder="Nombre de usuario" value={userDraft.username} onChange={(event) => setUserDraft((current) => ({ ...current, username: event.target.value }))} className={fieldClass} />
              </label>
              <label className="text-sm font-medium text-slate-700 sm:col-span-2">Email *
                <input type="email" maxLength={254} placeholder="correo@ejemplo.com" value={userDraft.email} onChange={(event) => setUserDraft((current) => ({ ...current, email: event.target.value }))} className={fieldClass} />
              </label>
              <label className="text-sm font-medium text-slate-700">Teléfono
                <input maxLength={40} placeholder="Teléfono" value={userDraft.telefono} onChange={(event) => setUserDraft((current) => ({ ...current, telefono: event.target.value }))} className={fieldClass} />
              </label>
              <label className="text-sm font-medium text-slate-700">Contraseña <span className="font-normal text-slate-500">{editingUserId ? "(dejar vacío para no cambiar)" : "(si no indica, se usa el CI)"}</span>
                <input type="password" maxLength={72} autoComplete="new-password" placeholder={editingUserId ? undefined : "Dejar vacío para usar CI"} value={userDraft.password} onChange={(event) => setUserDraft((current) => ({ ...current, password: event.target.value }))} className={fieldClass} />
              </label>
              <label className="text-sm font-medium text-slate-700 sm:col-span-2">Rol *
                <select value={userDraft.roleId} onChange={(event) => setUserDraft((current) => ({ ...current, roleId: event.target.value }))} className={`${fieldClass} bg-white`}>
                  <option value="">— Seleccione —</option>
                  {data.roles.filter((role) => role.estado === 1 || String(role.id) === userDraft.roleId).map((role) => <option key={role.id} value={role.id}>{role.nombre}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700 sm:col-span-2">Estado
                <select value={userDraft.estado} onChange={(event) => setUserDraft((current) => ({ ...current, estado: event.target.value as UserDraft["estado"] }))} className={`${fieldClass} bg-white`}>
                  <option value="ACTIVO">Activo</option><option value="INACTIVO">Inactivo</option>
                </select>
              </label>
              <div className="orbix-modal-actions flex justify-end gap-2 sm:col-span-2">
                <button type="button" onClick={() => setUserModalOpen(false)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700">Cancelar</button>
                <button type="submit" disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white disabled:opacity-50"><Save size={15} /> {saving ? "Guardando…" : "Guardar"}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {roleModalOpen && (
        <div className="orbix-modal-overlay fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="role-modal-title" className="orbix-modal orbix-modal-scroll w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-xl">
            <header className="flex items-center justify-between bg-[var(--orbix-brand)] px-5 py-3 text-white">
              <h2 id="role-modal-title" className="text-base font-semibold">{roleDraft.id ? "Editar Rol" : "Nuevo Rol"}</h2>
              <button type="button" aria-label="Cerrar" onClick={() => setRoleModalOpen(false)} className="grid size-8 place-items-center rounded-lg hover:bg-white/15"><X size={18} /></button>
            </header>
            <form noValidate onSubmit={saveRole} className="space-y-4 p-5">
              <label className="block text-sm font-medium text-slate-700">Nombre del Rol *
                <input maxLength={50} placeholder="Ej: Cajero, Vendedor, Gerente" value={roleDraft.nombre} onChange={(event) => setRoleDraft((current) => ({ ...current, nombre: event.target.value }))} className={fieldClass} />
              </label>
              <label className="block text-sm font-medium text-slate-700">Descripción
                <textarea maxLength={250} rows={3} placeholder="Descripción del rol y sus responsabilidades" value={roleDraft.descripcion} onChange={(event) => setRoleDraft((current) => ({ ...current, descripcion: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              </label>
              <label className="block text-sm font-medium text-slate-700">Estado
                <select value={roleDraft.estado} onChange={(event) => setRoleDraft((current) => ({ ...current, estado: Number(event.target.value) as 0 | 1 }))} className={`${fieldClass} bg-white`}>
                  <option value={1}>Activo</option><option value={0}>Inactivo</option>
                </select>
              </label>
              <div className="orbix-modal-actions flex justify-end gap-2 sm:col-span-2">
                <button type="button" onClick={() => setRoleModalOpen(false)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700">Cancelar</button>
                <button type="submit" disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white disabled:opacity-50"><Save size={15} /> {saving ? "Guardando…" : "Guardar"}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
