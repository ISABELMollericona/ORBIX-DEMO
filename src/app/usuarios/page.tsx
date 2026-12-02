"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { KeyRound, Pencil, Plus, Power, Search, ShieldCheck, Users } from "lucide-react";

type Branch = { id: number; nombre: string; tipo: string };
type Role = {
  id: number;
  nombre: string;
  descripcion: string | null;
  esAdmin: boolean;
  estado: number;
  usersCount: number;
  permissionCount: number;
};
type ModulePermissions = {
  id: number;
  slug: string;
  nombre: string;
  area: string;
  description: string;
  permissions: { id: number; accion: string; label?: string }[];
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
  rol: { id: number; nombre: string; esAdmin: boolean };
  branches: Branch[];
};
type AdminData = {
  users: ManagedUser[];
  roles: Role[];
  branches: Branch[];
  branchAccessMode: "asignacion" | "libre";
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
  branchIds: number[];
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
  branchIds: [],
  estado: "ACTIVO",
};
const emptyRole: RoleDraft = { id: null, nombre: "", descripcion: "", estado: 1 };
const fieldClass = "mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm";
const dateTimeFormatter = new Intl.DateTimeFormat("es-BO", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/La_Paz",
});
const permissionActionLabels: Record<string, string> = {
  VER: "Consultar",
  CREAR: "Crear",
  EDITAR: "Editar",
  ELIMINAR: "Eliminar",
  AUTORIZAR: "Autorizar",
  CERRAR: "Cerrar",
  EMITIR: "Emitir",
  ANULAR: "Anular",
};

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
  const [data, setData] = useState<AdminData>({
    users: [],
    roles: [],
    branches: [],
    branchAccessMode: "asignacion",
  });
  const [tab, setTab] = useState<Tab>("usuarios");
  const [userDraft, setUserDraft] = useState<UserDraft>(emptyUser);
  const [roleDraft, setRoleDraft] = useState<RoleDraft>(emptyRole);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [permissionRoleId, setPermissionRoleId] = useState("");
  const [permissionModules, setPermissionModules] = useState<ModulePermissions[]>([]);
  const [permissionIds, setPermissionIds] = useState<number[]>([]);
  const [permissionArea, setPermissionArea] = useState("Todas");
  const [permissionSearch, setPermissionSearch] = useState("");
  const [expandedPermissionModules, setExpandedPermissionModules] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [roleSearch, setRoleSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [permissionsLoading, setPermissionsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  function selectPermissionRole(roleId: string) {
    setPermissionRoleId(roleId);
    setPermissionModules([]);
    setPermissionIds([]);
    setPermissionArea("Todas");
    setPermissionSearch("");
    setExpandedPermissionModules([]);
    setPermissionsLoading(Boolean(roleId));
    setError("");
  }

  async function loadAdminData() {
    const response = await fetch("/api/usuarios", { cache: "no-store" });
    const result = await readApiResponse<AdminData>(response, "No se pudo cargar la administración.");
    setData({
      users: result.users,
      roles: result.roles,
      branches: result.branches,
      branchAccessMode: result.branchAccessMode,
    });
    setLoadFailed(false);
    setUserDraft((current) => ({
      ...current,
      roleId: current.roleId || String(result.roles.find((role) => !role.esAdmin && role.estado === 1)?.id ?? ""),
    }));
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
          setData({
            users: result.users,
            roles: result.roles,
            branches: result.branches,
            branchAccessMode: result.branchAccessMode,
          });
          setLoadFailed(false);
          setUserDraft((current) => ({
            ...current,
            roleId: String(result.roles.find((role) => !role.esAdmin && role.estado === 1)?.id ?? ""),
          }));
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

  useEffect(() => {
    if (!permissionRoleId) return;

    let active = true;
    void fetch(`/api/roles?roleId=${encodeURIComponent(permissionRoleId)}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await readApiResponse<{
          modules?: ModulePermissions[];
          permissionIds?: number[];
        }>(response, "No se pudieron cargar los permisos.");
        if (active) {
          const modules = result.modules ?? [];
          setPermissionModules(modules);
          setPermissionIds(result.permissionIds ?? []);
          setExpandedPermissionModules(modules.map(({ slug }) => slug));
          setError("");
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los permisos.");
      })
      .finally(() => {
        if (active) setPermissionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [permissionRoleId]);

  const visibleUsers = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return data.users.filter((user) => {
      const textMatch = !term || [
        user.nombre,
        user.apellidos ?? "",
        user.ci ?? "",
        user.username,
        user.email,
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
  const permissionAreas = useMemo(
    () => Array.from(new Set(permissionModules.map(({ area }) => area))),
    [permissionModules],
  );
  const visiblePermissionModules = useMemo(() => {
    const term = permissionSearch.trim().toLocaleLowerCase();
    return permissionModules.filter((module) =>
      (permissionArea === "Todas" || module.area === permissionArea) &&
      (!term || `${module.nombre} ${module.description}`.toLocaleLowerCase().includes(term)),
    );
  }, [permissionArea, permissionModules, permissionSearch]);
  const visiblePermissionIds = visiblePermissionModules.flatMap(({ permissions }) =>
    permissions.map(({ id }) => id),
  );
  const selectedVisiblePermissionCount = visiblePermissionIds.filter((id) =>
    permissionIds.includes(id),
  ).length;

  function openNewUser() {
    setEditingUserId(null);
    setUserDraft({
      ...emptyUser,
      roleId: String(data.roles.find((role) => !role.esAdmin && role.estado === 1)?.id ?? ""),
      branchIds: [],
    });
    setError("");
    setSuccess("");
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
      branchIds: user.branches.map(({ id }) => id),
      estado: user.estado === "ACTIVO" ? "ACTIVO" : "INACTIVO",
    });
    setError("");
    setSuccess("");
    setUserModalOpen(true);
  }

  async function saveUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(editingUserId ? `/api/usuarios/${editingUserId}` : "/api/usuarios", {
        method: editingUserId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...userDraft, roleId: Number(userDraft.roleId) }),
      });
      await readApiResponse<Record<string, unknown>>(response, "No se pudo guardar el usuario.");
      await loadAdminData();
      setUserModalOpen(false);
      setSuccess(editingUserId ? "Usuario actualizado." : "Usuario creado.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar el usuario.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleUserState(user: ManagedUser) {
    const estado = user.estado === "ACTIVO" ? "INACTIVO" : "ACTIVO";
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`/api/usuarios/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SET_STATE", estado }),
      });
      await readApiResponse<Record<string, unknown>>(response, "No se pudo cambiar el estado del usuario.");
      await loadAdminData();
      setSuccess(estado === "ACTIVO" ? "Usuario activado." : "Usuario desactivado.");
    } catch (stateError) {
      setError(stateError instanceof Error ? stateError.message : "No se pudo cambiar el estado del usuario.");
    } finally {
      setSaving(false);
    }
  }

  function openNewRole() {
    setRoleDraft(emptyRole);
    setError("");
    setSuccess("");
    setRoleModalOpen(true);
  }

  function openEditRole(role: Role) {
    if (role.esAdmin) return;
    setRoleDraft({
      id: role.id,
      nombre: role.nombre,
      descripcion: role.descripcion ?? "",
      estado: role.estado === 1 ? 1 : 0,
    });
    setError("");
    setSuccess("");
    setRoleModalOpen(true);
  }

  async function saveRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/roles", {
        method: roleDraft.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(roleDraft.id
          ? { action: "UPDATE", roleId: roleDraft.id, nombre: roleDraft.nombre, descripcion: roleDraft.descripcion, estado: roleDraft.estado }
          : { nombre: roleDraft.nombre, descripcion: roleDraft.descripcion, estado: roleDraft.estado }),
      });
      const result = await readApiResponse<{ role?: Role }>(response, "No se pudo guardar el rol.");
      await loadAdminData();
      if (result.role) selectPermissionRole(String(result.role.id));
      setRoleModalOpen(false);
      setSuccess(roleDraft.id ? "Rol actualizado." : "Rol creado. Configura sus permisos antes de asignarlo.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar el rol.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleRoleState(role: Role) {
    if (role.esAdmin || !window.confirm("¿Cambiar el estado de este rol?")) return;
    const estado = role.estado === 1 ? 0 : 1;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE",
          roleId: role.id,
          nombre: role.nombre,
          descripcion: role.descripcion ?? "",
          estado,
        }),
      });
      await readApiResponse<Record<string, unknown>>(response, "No se pudo cambiar el estado del rol.");
      await loadAdminData();
      setSuccess(estado === 1 ? "Rol activado." : "Rol desactivado.");
    } catch (stateError) {
      setError(stateError instanceof Error ? stateError.message : "No se pudo cambiar el estado del rol.");
    } finally {
      setSaving(false);
    }
  }

  function openRolePermissions(role: Role) {
    setTab("permisos");
    setError("");
    setSuccess("");
    selectPermissionRole(String(role.id));
  }

  async function savePermissions() {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roleId: Number(permissionRoleId), permissionIds }),
      });
      await readApiResponse<Record<string, unknown>>(response, "No se pudieron guardar los permisos.");
      setSuccess("Permisos del rol guardados.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudieron guardar los permisos.");
    } finally {
      setSaving(false);
    }
  }

  function togglePermission(id: number) {
    setPermissionIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }

  function togglePermissionModule(slug: string) {
    setExpandedPermissionModules((current) =>
      current.includes(slug) ? current.filter((value) => value !== slug) : [...current, slug],
    );
  }

  function selectVisiblePermissions(selected: boolean) {
    setPermissionIds((current) => {
      if (!selected) {
        const visibleIds = new Set(visiblePermissionIds);
        return current.filter((id) => !visibleIds.has(id));
      }
      return Array.from(new Set([...current, ...visiblePermissionIds]));
    });
  }

  return (
    <div className="space-y-5">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--orbix-brand)]">Principal</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Usuarios y roles</h1>
      </header>

      {error && !userModalOpen && !roleModalOpen && !loadFailed && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {loadFailed && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <span>{error || "No se pudo cargar la administración."}</span>
          <button type="button" onClick={() => void retryAdminData()} disabled={loading} className="h-9 rounded-lg border border-rose-300 px-3 font-semibold disabled:opacity-50">
            {loading ? "Reintentando…" : "Reintentar"}
          </button>
        </div>
      )}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</p>}

      <div className="flex flex-wrap border-b border-slate-200" role="tablist" aria-label="Administración de usuarios">
        {([
          ["usuarios", `Usuarios · ${loading || loadFailed ? "—" : data.users.length}`, Users],
          ["roles", `Roles · ${loading || loadFailed ? "—" : data.roles.length}`, ShieldCheck],
          ["permisos", "Permisos por área", KeyRound],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            id={`tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            onClick={() => { setTab(id); setError(""); setSuccess(""); }}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition ${
              tab === id ? "border-[var(--orbix-brand)] text-[var(--orbix-brand)]" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>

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
              <div className="users-table-scroll overflow-x-auto">
                <table className="w-full min-w-[850px] table-fixed text-left text-sm">
                <colgroup>
                  <col className="w-[14%]" />
                  <col className="w-[8%]" />
                  <col className="w-[15%]" />
                  <col className="w-[10%]" />
                  <col className="w-[14%]" />
                  <col className="w-[11%]" />
                  <col className="w-[8%]" />
                  <col className="w-[10%]" />
                  <col className="w-[10%]" />
                </colgroup>
                <thead className="text-xs uppercase tracking-wide">
                  <tr>
                    <th className="px-4 py-3">USUARIO</th>
                    <th className="px-4 py-3">CI</th>
                    <th className="px-4 py-3">EMAIL</th>
                    <th className="px-4 py-3">TELÉFONO</th>
                    <th className="px-4 py-3">ROL</th>
                    <th className="px-4 py-3">SUCURSALES</th>
                    <th className="px-4 py-3">ESTADO</th>
                    <th className="px-4 py-3">CREADO</th>
                    <th className="px-4 py-3">ACCIONES</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedUsers.map((user) => (
                    <tr key={user.id}>
                      <td className="px-4 py-3">
                        <span className="block break-words font-medium text-slate-800">{[user.nombre, user.apellidos].filter(Boolean).join(" ")}</span>
                        <span className="break-all text-xs text-slate-500">{user.username}</span>
                      </td>
                      <td className="break-words px-4 py-3 text-slate-600">{user.ci || "—"}</td>
                      <td className="break-all px-4 py-3 text-slate-600">{user.email}</td>
                      <td className="break-words px-4 py-3 text-slate-600">{user.telefono || "—"}</td>
                      <td className="break-words px-4 py-3 text-slate-600">{user.rol.nombre}</td>
                      <td className="break-words px-4 py-3 text-slate-600">{user.branches.map((branch) => branch.nombre).join(", ") || "—"}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${user.estado === "ACTIVO" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                          {user.estado === "ACTIVO" ? "Activo" : "Inactivo"}
                        </span>
                      </td>
                      <td className="break-words px-4 py-3 text-xs text-slate-600">
                        {dateTimeFormatter.format(new Date(user.createdAt))}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => openEditUser(user)} aria-label={`Editar ${user.nombre}`} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Pencil size={14} /></button>
                          {!user.rol.esAdmin && <button type="button" disabled={saving} onClick={() => void toggleUserState(user)} aria-label={`${user.estado === "ACTIVO" ? "Desactivar" : "Activar"} ${user.nombre}`} title={user.estado === "ACTIVO" ? "Desactivar usuario" : "Activar usuario"} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Power size={14} /></button>}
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
                      <h2>{[user.nombre, user.apellidos].filter(Boolean).join(" ")}</h2>
                      <p>{user.username}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditUser(user)}
                      aria-label={`Editar ${user.nombre}`}
                      className="grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                    >
                      <Pencil size={15} />
                    </button>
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
                      <dt>Sucursales</dt>
                      <dd>{user.branches.map((branch) => branch.nombre).join(", ") || "—"}</dd>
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
                      <dd>{dateTimeFormatter.format(new Date(user.createdAt))}</dd>
                    </div>
                  </dl>
                </article>
                ))}
              </div>
              </>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
            <span>{loading ? "Cargando usuarios…" : loadFailed ? "Datos no disponibles" : visibleUsers.length === 0 ? "0 usuarios" : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, visibleUsers.length)} de ${visibleUsers.length}`}</span>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2">Por página
                <select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }} className="h-8 rounded border border-slate-200 bg-white px-2">
                  {[5, 10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
              </label>
              <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} className="h-8 rounded border border-slate-200 px-3 disabled:opacity-40">Anterior</button>
              <span>{page} / {pageCount}</span>
              <button type="button" disabled={page >= pageCount} onClick={() => setPage((current) => current + 1)} className="h-8 rounded border border-slate-200 px-3 disabled:opacity-40">Siguiente</button>
            </div>
          </div>
        </section>
      )}

      {tab === "roles" && (
        <section id="panel-roles" role="tabpanel" aria-labelledby="tab-roles" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
            <label className="relative min-w-56 flex-1">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input aria-label="Buscar rol" value={roleSearch} onChange={(event) => setRoleSearch(event.target.value)} placeholder="Buscar rol…" className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm" />
            </label>
            <button type="button" disabled={loading || loadFailed} onClick={openNewRole} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white hover:bg-[var(--orbix-brand-dark)] disabled:opacity-50"><Plus size={16} /> Nuevo rol</button>
          </div>
          {loading ? <p className="px-5 py-10 text-sm text-slate-500">Cargando roles…</p> : loadFailed ? (
            <p className="px-5 py-10 text-center text-sm text-rose-700">No se pudieron cargar los roles. Revisa el error anterior e inténtalo de nuevo.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] table-fixed text-left text-sm">
                <colgroup>
                  <col className="w-[6%]" />
                  <col className="w-[20%]" />
                  <col className="w-[25%]" />
                  <col className="w-[12%]" />
                  <col className="w-[12%]" />
                  <col className="w-[11%]" />
                  <col className="w-[14%]" />
                </colgroup>
                <thead className="text-xs uppercase tracking-wide"><tr><th className="px-4 py-3">ID</th><th className="px-4 py-3">NOMBRE</th><th className="px-4 py-3">DESCRIPCIÓN</th><th className="px-4 py-3">USUARIOS</th><th className="px-4 py-3">PERMISOS</th><th className="px-4 py-3">ESTADO</th><th className="px-4 py-3">ACCIONES</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRoles.map((role) => (
                    <tr key={role.id}>
                      <td className="px-4 py-3 text-slate-600">{role.id}</td>
                      <td className="role-name-cell px-4 py-3 font-medium text-slate-800"><span className="role-name">{role.nombre}</span></td>
                      <td className="px-4 py-3 text-slate-600">{role.descripcion || "—"}</td>
                      <td className="px-4 py-3 text-slate-600">{role.usersCount}</td>
                      <td className="px-4 py-3 text-slate-600">{role.permissionCount}</td>
                      <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${role.estado === 1 ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{role.estado === 1 ? "Activo" : "Inactivo"}</span></td>
                      <td className="px-4 py-3">
                        {!role.esAdmin && <div className="flex items-center gap-1">
                          <button type="button" onClick={() => openEditRole(role)} aria-label={`Editar ${role.nombre}`} title="Editar rol" className="grid size-7 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Pencil size={13} /></button>
                          <button type="button" onClick={() => openRolePermissions(role)} aria-label={`Permisos de ${role.nombre}`} title="Permisos" className="grid size-7 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><KeyRound size={13} /></button>
                          <button type="button" disabled={saving} onClick={() => void toggleRoleState(role)} aria-label={`Cambiar estado de ${role.nombre}`} title="Cambiar estado" className="grid size-7 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Power size={13} /></button>
                        </div>}
                      </td>
                    </tr>
                  ))}
                  {visibleRoles.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">No hay roles que coincidan.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "permisos" && (
        <section id="panel-permisos" role="tabpanel" aria-labelledby="tab-permisos" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-semibold text-slate-900">Permisos por área</h2>
              <p className="mt-1 text-sm text-slate-500">Los permisos se validan también en cada operación de la API.</p>
            </div>
            <select aria-label="Rol para administrar permisos" value={permissionRoleId} onChange={(event) => selectPermissionRole(event.target.value)} className="h-10 min-w-56 rounded-lg border border-slate-200 bg-white px-3 text-sm">
              <option value="">Seleccionar rol</option>
              {data.roles.filter((role) => role.estado === 1).map((role) => <option key={role.id} value={role.id}>{role.nombre}</option>)}
            </select>
          </div>
          {loadFailed ? <p className="text-sm text-rose-700">Los permisos no se pueden administrar hasta que se recupere la conexión.</p> : permissionsLoading ? <p className="text-sm text-slate-500">Cargando permisos…</p> : !permissionRoleId ? (
            <p className="text-sm text-slate-500">Selecciona un rol para configurar sus accesos.</p>
          ) : permissionModules.length === 0 ? (
            <p className="text-sm text-amber-800">El catálogo de permisos no está disponible. Ejecuta el seed de permisos después de configurar la base de datos.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="relative min-w-56 flex-1">
                  <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    aria-label="Buscar módulo o acción"
                    value={permissionSearch}
                    onChange={(event) => setPermissionSearch(event.target.value)}
                    placeholder="Buscar módulo…"
                    className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setExpandedPermissionModules(visiblePermissionModules.map(({ slug }) => slug))} className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Expandir visibles</button>
                  <button type="button" onClick={() => setExpandedPermissionModules((current) => current.filter((slug) => !visiblePermissionModules.some((module) => module.slug === slug)))} className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Contraer visibles</button>
                  <button type="button" onClick={() => selectVisiblePermissions(true)} disabled={visiblePermissionIds.length === 0} className="h-9 rounded-lg border border-[var(--orbix-brand)] px-3 text-xs font-semibold text-[var(--orbix-brand)] disabled:opacity-50">Seleccionar visibles</button>
                  <button type="button" onClick={() => selectVisiblePermissions(false)} disabled={selectedVisiblePermissionCount === 0} className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 disabled:opacity-50">Deseleccionar visibles</button>
                </div>
              </div>
              <div className="grid gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
                <nav aria-label="Áreas de permisos" className="flex gap-2 overflow-x-auto lg:block lg:space-y-1">
                  <button
                    type="button"
                    aria-pressed={permissionArea === "Todas"}
                    onClick={() => setPermissionArea("Todas")}
                    className={`flex w-full shrink-0 items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${permissionArea === "Todas" ? "bg-[var(--orbix-brand)] text-white" : "text-slate-600 hover:bg-slate-50"}`}
                  >
                    <span>Todas las áreas</span>
                    <span>{permissionModules.length}</span>
                  </button>
                  {permissionAreas.map((area) => {
                    const areaModules = permissionModules.filter((module) => module.area === area);
                    const areaPermissionIds = areaModules.flatMap((module) => module.permissions.map(({ id }) => id));
                    const selectedCount = areaPermissionIds.filter((id) => permissionIds.includes(id)).length;
                    return (
                      <button
                        key={area}
                        type="button"
                        aria-pressed={permissionArea === area}
                        onClick={() => setPermissionArea(area)}
                        className={`flex w-full shrink-0 items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm ${permissionArea === area ? "bg-[var(--orbix-brand)] text-white" : "text-slate-600 hover:bg-slate-50"}`}
                      >
                        <span>{area}</span>
                        <span className="text-xs opacity-80">{selectedCount}/{areaPermissionIds.length}</span>
                      </button>
                    );
                  })}
                </nav>
                <div className="space-y-4">
                  {visiblePermissionModules.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">No hay módulos que coincidan con la búsqueda.</p>
                  ) : (
                    permissionAreas
                      .filter((area) => visiblePermissionModules.some((module) => module.area === area))
                      .filter((area) => permissionArea === "Todas" || permissionArea === area)
                      .map((area) => (
                        <section key={area} aria-label={area} className="space-y-3">
                          <h3 className="border-b border-slate-200 pb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{area}</h3>
                          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                            {visiblePermissionModules.filter((module) => module.area === area).map((module) => {
                              const selectedCount = module.permissions.filter(({ id }) => permissionIds.includes(id)).length;
                              const expanded = expandedPermissionModules.includes(module.slug);
                              return (
                                <article key={module.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                                  <button
                                    type="button"
                                    aria-expanded={expanded}
                                    onClick={() => togglePermissionModule(module.slug)}
                                    className="flex min-h-16 w-full items-center justify-between gap-3 px-3 py-3 text-left hover:bg-slate-50"
                                  >
                                    <span>
                                      <span className="block text-sm font-semibold text-slate-800">{module.nombre}</span>
                                      <span className="mt-1 block text-xs text-slate-500">{module.description}</span>
                                    </span>
                                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600">{selectedCount}/{module.permissions.length}</span>
                                  </button>
                                  {expanded && (
                                    <div className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-100 px-3 py-3">
                                      {module.permissions.map((permission) => {
                                        const label = permission.label ??
                                          permissionActionLabels[permission.accion] ??
                                          permission.accion;
                                        return (
                                          <label key={permission.id} className="flex items-center gap-2 text-xs text-slate-600">
                                            <input
                                              type="checkbox"
                                              aria-label={`${label} — ${module.nombre}`}
                                              checked={permissionIds.includes(permission.id)}
                                              onChange={() => togglePermission(permission.id)}
                                              className="size-4 accent-[var(--orbix-brand)]"
                                            />
                                            {label}
                                          </label>
                                        );
                                      })}
                                    </div>
                                  )}
                                </article>
                              );
                            })}
                          </div>
                        </section>
                      ))
                  )}
                  <p className="text-xs text-slate-500">{selectedVisiblePermissionCount} de {visiblePermissionIds.length} permisos visibles seleccionados.</p>
                  <div className="flex justify-end">
                    <button type="button" disabled={saving || permissionsLoading} onClick={() => void savePermissions()} className="h-10 rounded-lg bg-[var(--orbix-brand)] px-5 text-sm font-semibold text-white disabled:opacity-50">
                      {saving ? "Guardando…" : "Guardar permisos"}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {userModalOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="user-modal-title" className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
            <h2 id="user-modal-title" className="mb-5 text-lg font-semibold text-slate-900">{editingUserId ? "Editar usuario" : "Nuevo usuario"}</h2>
            {error && <p role="alert" className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
            <form onSubmit={saveUser} className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">Nombre *
                <input required minLength={2} maxLength={150} value={userDraft.nombre} onChange={(event) => setUserDraft((current) => ({ ...current, nombre: event.target.value }))} className={fieldClass} />
              </label>
              <label className="text-sm font-medium text-slate-700">Apellidos
                <input maxLength={150} value={userDraft.apellidos} onChange={(event) => setUserDraft((current) => ({ ...current, apellidos: event.target.value }))} className={fieldClass} />
              </label>
              <label className="text-sm font-medium text-slate-700">Carnet de Identidad (CI) *
                <input required maxLength={40} placeholder="Ej: 12345678" value={userDraft.ci} onChange={(event) => setUserDraft((current) => ({ ...current, ci: event.target.value }))} className={fieldClass} />
              </label>
              <label className="text-sm font-medium text-slate-700">Username
                <input maxLength={50} placeholder="Nombre de usuario" value={userDraft.username} onChange={(event) => setUserDraft((current) => ({ ...current, username: event.target.value }))} className={fieldClass} />
              </label>
              <label className="text-sm font-medium text-slate-700">Email *
                <input required type="email" maxLength={254} placeholder="correo@ejemplo.com" value={userDraft.email} onChange={(event) => setUserDraft((current) => ({ ...current, email: event.target.value }))} className={fieldClass} />
              </label>
              <label className="text-sm font-medium text-slate-700">Teléfono
                <input maxLength={40} value={userDraft.telefono} onChange={(event) => setUserDraft((current) => ({ ...current, telefono: event.target.value }))} className={fieldClass} />
              </label>
              <label className="text-sm font-medium text-slate-700">Contraseña <span className="font-normal text-slate-500">(si no indica, se usa el CI)</span>
                <input type="password" minLength={8} maxLength={72} autoComplete="new-password" placeholder="Dejar vacío para usar CI" value={userDraft.password} onChange={(event) => setUserDraft((current) => ({ ...current, password: event.target.value }))} className={fieldClass} />
              </label>
              <label className="text-sm font-medium text-slate-700">Rol *
                <select required value={userDraft.roleId} onChange={(event) => setUserDraft((current) => ({ ...current, roleId: event.target.value }))} className={`${fieldClass} bg-white`}>
                  <option value="">Seleccionar rol</option>
                  {data.roles.filter((role) => !role.esAdmin && role.estado === 1).map((role) => <option key={role.id} value={role.id}>{role.nombre}</option>)}
                </select>
              </label>
              {data.branchAccessMode === "asignacion" && <fieldset className="space-y-2 rounded-xl border border-slate-200 p-3 sm:col-span-2">
                <legend className="px-1 text-sm font-semibold text-slate-700">Sucursales autorizadas *</legend>
                {data.branches.map((branch) => (
                  <label key={branch.id} className="flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={userDraft.branchIds.includes(branch.id)} onChange={() => setUserDraft((current) => ({
                      ...current,
                      branchIds: current.branchIds.includes(branch.id)
                        ? current.branchIds.filter((id) => id !== branch.id)
                        : [...current.branchIds, branch.id],
                    }))} className="size-4 accent-[var(--orbix-brand)]" />
                    {branch.nombre}
                  </label>
                ))}
                {data.branches.length === 0 && <p className="text-xs text-amber-700">Crea una sucursal antes de asignar usuarios.</p>}
              </fieldset>}
              <label className="text-sm font-medium text-slate-700 sm:col-span-2">Estado
                <select value={userDraft.estado} onChange={(event) => setUserDraft((current) => ({ ...current, estado: event.target.value as UserDraft["estado"] }))} className={`${fieldClass} bg-white`}>
                  <option value="ACTIVO">Activo</option><option value="INACTIVO">Inactivo</option>
                </select>
              </label>
              {data.branchAccessMode === "asignacion" && userDraft.branchIds.length === 0 && <p className="text-xs text-amber-700 sm:col-span-2">Selecciona al menos una sucursal para continuar.</p>}
              <div className="flex justify-end gap-2 sm:col-span-2">
                <button type="button" onClick={() => setUserModalOpen(false)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700">Cancelar</button>
                <button type="submit" disabled={saving || (data.branchAccessMode === "asignacion" && userDraft.branchIds.length === 0)} className="h-10 rounded-lg bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Guardando…" : "Guardar"}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {roleModalOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="role-modal-title" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
            <h2 id="role-modal-title" className="mb-5 text-lg font-semibold text-slate-900">{roleDraft.id ? "Editar rol" : "Nuevo rol"}</h2>
            {error && <p role="alert" className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
            <form onSubmit={saveRole} className="space-y-4">
              <label className="block text-sm font-medium text-slate-700">Nombre del rol *
                <input required minLength={2} maxLength={80} value={roleDraft.nombre} onChange={(event) => setRoleDraft((current) => ({ ...current, nombre: event.target.value }))} className={fieldClass} />
              </label>
              <label className="block text-sm font-medium text-slate-700">Descripción
                <textarea maxLength={250} rows={3} value={roleDraft.descripcion} onChange={(event) => setRoleDraft((current) => ({ ...current, descripcion: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              </label>
              {roleDraft.id && (
                <label className="block text-sm font-medium text-slate-700">Estado
                  <select value={roleDraft.estado} onChange={(event) => setRoleDraft((current) => ({ ...current, estado: Number(event.target.value) as 0 | 1 }))} className={`${fieldClass} bg-white`}>
                    <option value={1}>Activo</option><option value={0}>Inactivo</option>
                  </select>
                </label>
              )}
              {!roleDraft.id && (
                <label className="block text-sm font-medium text-slate-700">Estado
                  <select value={roleDraft.estado} onChange={(event) => setRoleDraft((current) => ({ ...current, estado: Number(event.target.value) as 0 | 1 }))} className={`${fieldClass} bg-white`}>
                    <option value={1}>Activo</option><option value={0}>Inactivo</option>
                  </select>
                </label>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRoleModalOpen(false)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700">Cancelar</button>
                <button type="submit" disabled={saving} className="h-10 rounded-lg bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Guardando…" : "Guardar"}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
