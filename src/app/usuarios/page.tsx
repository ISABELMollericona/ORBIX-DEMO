"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Building2, ShieldCheck, UserPlus } from "lucide-react";

type Branch = { id: number; nombre: string; tipo: string };
type Role = { id: number; nombre: string; esAdmin: boolean };
type ModulePermissions = {
  id: number;
  slug: string;
  nombre: string;
  permissions: { id: number; accion: string }[];
};
type ManagedUser = {
  id: number;
  nombre: string;
  username: string;
  email: string;
  estado: string;
  rol: { id: number; nombre: string; esAdmin: boolean };
  branches: Branch[];
};
type AdminData = { users: ManagedUser[]; roles: Role[]; branches: Branch[] };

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

export default function UsersPage() {
  const [data, setData] = useState<AdminData>({ users: [], roles: [], branches: [] });
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roleId, setRoleId] = useState("");
  const [branchIds, setBranchIds] = useState<number[]>([]);
  const [roleName, setRoleName] = useState("");
  const [roleDescription, setRoleDescription] = useState("");
  const [permissionRoleId, setPermissionRoleId] = useState("");
  const [permissionModules, setPermissionModules] = useState<ModulePermissions[]>([]);
  const [permissionIds, setPermissionIds] = useState<number[]>([]);
  const [permissionsLoading, setPermissionsLoading] = useState(false);
  const [branchName, setBranchName] = useState("");
  const [branchType, setBranchType] = useState("SUCURSAL");
  const [branchMunicipality, setBranchMunicipality] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function loadAdminData() {
    const response = await fetch("/api/usuarios", { cache: "no-store" });
    const result = (await response.json()) as AdminData & { error?: string };
    if (!response.ok) throw new Error(result.error || "No se pudo cargar administración.");
    setData({ users: result.users, roles: result.roles, branches: result.branches });
    setRoleId((current) => current || String(result.roles.find((role) => !role.esAdmin)?.id ?? ""));
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/usuarios", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as AdminData & { error?: string };
        if (!response.ok) throw new Error(result.error || "No se pudo cargar administración.");
        if (active) {
          setData({ users: result.users, roles: result.roles, branches: result.branches });
          setRoleId(String(result.roles.find((role) => !role.esAdmin)?.id ?? ""));
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Error al cargar administración.");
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
    void fetch(`/api/roles?roleId=${permissionRoleId}`, { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as {
          modules?: ModulePermissions[];
          permissionIds?: number[];
          error?: string;
        };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar los permisos.");
        if (active) {
          setPermissionModules(result.modules ?? []);
          setPermissionIds(result.permissionIds ?? []);
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Error al cargar permisos.");
      })
      .finally(() => {
        if (active) setPermissionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [permissionRoleId]);

  async function addRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await fetch("/api/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre: roleName, descripcion: roleDescription }),
      });
      const result = (await response.json()) as { role?: Role; error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo registrar el rol.");
      await loadAdminData();
      if (result.role) setPermissionRoleId(String(result.role.id));
      setRoleName("");
      setRoleDescription("");
      setSuccess("Rol creado. Configura los permisos antes de asignarlo a usuarios.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo registrar el rol.");
    } finally {
      setSaving(false);
    }
  }

  async function savePermissions() {
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await fetch("/api/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleId: Number(permissionRoleId),
          permissionIds,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudieron guardar los permisos.");
      setSuccess("Permisos del rol guardados.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudieron guardar los permisos.");
    } finally {
      setSaving(false);
    }
  }

  function selectPermissionRole(roleId: string) {
    setPermissionRoleId(roleId);
    setPermissionsLoading(Boolean(roleId));
  }

  function togglePermission(id: number) {
    setPermissionIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }

  async function addBranch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await fetch("/api/sucursales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre: branchName,
          tipo: branchType,
          municipio: branchMunicipality,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo registrar la sucursal.");
      await loadAdminData();
      setBranchName("");
      setBranchMunicipality("");
      setSuccess("Sucursal creada y asignada a tu usuario administrador.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo registrar la sucursal.");
    } finally {
      setSaving(false);
    }
  }

  async function addUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await fetch("/api/usuarios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre: name,
          username,
          email,
          password,
          roleId: Number(roleId),
          branchIds,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo registrar el usuario.");
      await loadAdminData();
      setName("");
      setUsername("");
      setEmail("");
      setPassword("");
      setBranchIds([]);
      setSuccess("Usuario creado con acceso a las sucursales seleccionadas.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo registrar el usuario.");
    } finally {
      setSaving(false);
    }
  }

  function toggleBranch(id: number) {
    setBranchIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }

  return (
    <div className="space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Administración</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Usuarios y sucursales</h1>
        <p className="mt-2 text-sm text-slate-500">
          Administra las cuentas activas, roles y sucursales a las que tienen acceso.
        </p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</p>}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Cargando usuarios y sucursales…</div>
      ) : (
        <>
          <section className="grid gap-5 xl:grid-cols-3">
            <form onSubmit={addRole} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <ShieldCheck size={17} className="text-emerald-700" />
                <h2 className="font-semibold text-slate-900">Nuevo rol</h2>
              </div>
              <input required minLength={2} maxLength={80} value={roleName} onChange={(event) => setRoleName(event.target.value)} placeholder="Nombre del rol" className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              <input maxLength={250} value={roleDescription} onChange={(event) => setRoleDescription(event.target.value)} placeholder="Descripción (opcional)" className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              <button disabled={saving} className="h-9 w-full rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Crear rol</button>
              <p className="text-xs leading-5 text-slate-500">La matriz de permisos detallados por módulo está pendiente.</p>
            </form>

            <form onSubmit={addBranch} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <Building2 size={17} className="text-emerald-700" />
                <h2 className="font-semibold text-slate-900">Nueva sucursal</h2>
              </div>
              <input required minLength={2} maxLength={120} value={branchName} onChange={(event) => setBranchName(event.target.value)} placeholder="Nombre" className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              <div className="grid grid-cols-2 gap-2">
                <select value={branchType} onChange={(event) => setBranchType(event.target.value)} className="h-10 rounded-xl border border-slate-200 bg-white px-2 text-sm">
                  <option value="SUCURSAL">Sucursal</option>
                  <option value="ALMACEN">Almacén</option>
                </select>
                <input maxLength={120} value={branchMunicipality} onChange={(event) => setBranchMunicipality(event.target.value)} placeholder="Municipio" className="h-10 rounded-xl border border-slate-200 px-2 text-sm" />
              </div>
              <button disabled={saving} className="h-9 w-full rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Crear sucursal</button>
            </form>

            <form onSubmit={addUser} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <UserPlus size={17} className="text-emerald-700" />
                <h2 className="font-semibold text-slate-900">Nuevo usuario</h2>
              </div>
              <input required minLength={2} maxLength={150} value={name} onChange={(event) => setName(event.target.value)} placeholder="Nombre completo" className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              <input required minLength={3} maxLength={50} pattern="[a-zA-Z0-9._-]{3,50}" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Usuario" className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              <input required type="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Correo" className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              <input required type="password" minLength={12} maxLength={72} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Contraseña (mínimo 12 caracteres)" className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              <select required value={roleId} onChange={(event) => setRoleId(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                <option value="">Seleccionar rol</option>
                {data.roles.filter((role) => !role.esAdmin).map((role) => (
                  <option key={role.id} value={role.id}>{role.nombre}</option>
                ))}
              </select>
              <fieldset className="space-y-2">
                <legend className="text-xs font-medium text-slate-600">Sucursales autorizadas</legend>
                {data.branches.map((branch) => (
                  <label key={branch.id} className="flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={branchIds.includes(branch.id)} onChange={() => toggleBranch(branch.id)} className="size-4 accent-emerald-700" />
                    {branch.nombre}
                  </label>
                ))}
                {data.branches.length === 0 && <p className="text-xs text-amber-700">Crea una sucursal antes de añadir usuarios.</p>}
              </fieldset>
              <button disabled={saving || !roleId || branchIds.length === 0} className="h-9 w-full rounded-lg bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
                {saving ? "Guardando…" : "Crear usuario"}
              </button>
            </form>
          </section>

          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-semibold text-slate-900">Permisos por módulo</h2>
                <p className="mt-1 text-sm text-slate-500">Los permisos se validan también en cada operación de la API.</p>
              </div>
              <select
                value={permissionRoleId}
                onChange={(event) => selectPermissionRole(event.target.value)}
                className="h-10 min-w-56 rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="">Seleccionar rol</option>
                {data.roles.filter((role) => !role.esAdmin).map((role) => (
                  <option key={role.id} value={role.id}>{role.nombre}</option>
                ))}
              </select>
            </div>
            {permissionsLoading ? (
              <p className="text-sm text-slate-500">Cargando permisos…</p>
            ) : !permissionRoleId ? (
              <p className="text-sm text-slate-500">Selecciona un rol para configurar sus accesos.</p>
            ) : permissionModules.length === 0 ? (
              <p role="alert" className="text-sm text-amber-800">No existe el catálogo de permisos. Ejecuta `npm run db:seed:permissions` después de configurar la base de datos.</p>
            ) : (
              <>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {permissionModules.map((module) => (
                    <fieldset key={module.id} className="space-y-2 rounded-xl border border-slate-200 p-3">
                      <legend className="px-1 text-sm font-semibold text-slate-800">{module.nombre}</legend>
                      <div className="grid grid-cols-2 gap-2">
                        {module.permissions.map((permission) => (
                          <label key={permission.id} className="flex items-center gap-2 text-xs text-slate-600">
                            <input
                              type="checkbox"
                              checked={permissionIds.includes(permission.id)}
                              onChange={() => togglePermission(permission.id)}
                              className="size-4 accent-emerald-700"
                            />
                            {permissionActionLabels[permission.accion] ?? permission.accion}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={saving || permissionsLoading}
                  onClick={() => void savePermissions()}
                  className="h-10 rounded-lg bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {saving ? "Guardando…" : "Guardar permisos"}
                </button>
              </>
            )}
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="font-semibold text-slate-900">Cuentas activas</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Usuario</th>
                    <th className="px-5 py-3 font-medium">Correo</th>
                    <th className="px-5 py-3 font-medium">Rol</th>
                    <th className="px-5 py-3 font-medium">Sucursales</th>
                    <th className="px-5 py-3 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.users.map((user) => (
                    <tr key={user.id}>
                      <td className="px-5 py-3.5">
                        <span className="block font-medium text-slate-800">{user.nombre}</span>
                        <span className="text-xs text-slate-500">@{user.username}</span>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">{user.email}</td>
                      <td className="px-5 py-3.5 text-slate-600">{user.rol.nombre}</td>
                      <td className="px-5 py-3.5 text-slate-600">{user.branches.map((branch) => branch.nombre).join(", ") || "—"}</td>
                      <td className="px-5 py-3.5">
                        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">{user.estado}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
