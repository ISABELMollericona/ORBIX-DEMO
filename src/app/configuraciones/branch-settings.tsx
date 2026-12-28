"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Building2, Pencil, Plus, Search, Users, Warehouse, X } from "lucide-react";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { BotonesExportar } from "@/components/exportar";

type Branch = {
  id: number;
  nombre: string;
  tipo: "SUCURSAL" | "ALMACEN";
  codigoSin: number | null;
  municipio: string | null;
  direccion: string | null;
  telefono: string | null;
  estado: number;
  usersCount: number;
};

type BranchUser = { id: number; nombre: string; username: string; assigned: boolean };
type BranchAccessMode = "asignacion" | "libre";

type BranchDraft = {
  nombre: string;
  tipo: "SUCURSAL" | "ALMACEN";
  codigoSin: string;
  municipio: string;
  direccion: string;
  telefono: string;
  estado: boolean;
};

const emptyDraft: BranchDraft = {
  nombre: "",
  tipo: "SUCURSAL",
  codigoSin: "",
  municipio: "",
  direccion: "",
  telefono: "",
  estado: true,
};

export function BranchSettingsSection() {
  const touchLayout = useTouchLayout();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [draft, setDraft] = useState<BranchDraft>(emptyDraft);
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [canAdminister, setCanAdminister] = useState(false);
  const [accessMode, setAccessMode] = useState<BranchAccessMode>("asignacion");
  const [savingAccessMode, setSavingAccessMode] = useState(false);
  const [assignmentBranch, setAssignmentBranch] = useState<Branch | null>(null);
  const [branchUsers, setBranchUsers] = useState<BranchUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [savingUsers, setSavingUsers] = useState(false);

  const visibleBranches = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return branches;
    return branches.filter((branch) =>
      [
        branch.nombre,
        branch.tipo,
        branch.codigoSin?.toString() ?? "",
        branch.municipio ?? "",
        branch.direccion ?? "",
      ].some((value) => value.toLocaleLowerCase().includes(term)),
    );
  }, [branches, search]);

  async function loadBranches() {
    const response = await fetch("/api/sucursales", { cache: "no-store" });
    const result = await response.json() as { error?: string; branches?: Branch[]; canAdminister?: boolean };
    if (!response.ok) throw new Error(result.error || "No se pudieron cargar las sucursales.");
    setBranches(result.branches ?? []);
    setCanAdminister(result.canAdminister === true);
    window.dispatchEvent(new Event("orbix:sucursales"));
    if (result.canAdminister) {
      const modeResponse = await fetch("/api/sucursales/access-mode", { cache: "no-store" });
      const modeResult = await modeResponse.json() as { error?: string; mode?: BranchAccessMode };
      if (!modeResponse.ok) throw new Error(modeResult.error || "No se pudo cargar el modo de acceso.");
      setAccessMode(modeResult.mode === "libre" ? "libre" : "asignacion");
    }
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/sucursales", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { error?: string; branches?: Branch[]; canAdminister?: boolean };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar las sucursales.");
        if (active) {
          setBranches(result.branches ?? []);
          setCanAdminister(result.canAdminister === true);
          if (result.canAdminister) {
            const modeResponse = await fetch("/api/sucursales/access-mode", { cache: "no-store" });
            const modeResult = await modeResponse.json() as { error?: string; mode?: BranchAccessMode };
            if (!modeResponse.ok) throw new Error(modeResult.error || "No se pudo cargar el modo de acceso.");
            if (active) setAccessMode(modeResult.mode === "libre" ? "libre" : "asignacion");
          }
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar las sucursales.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function openBranchUsers(branch: Branch) {
    setAssignmentBranch(branch);
    setBranchUsers([]);
    setError("");
    setLoadingUsers(true);
    try {
      const response = await fetch(`/api/sucursales/${branch.id}/usuarios`, { cache: "no-store" });
      const result = await response.json() as { error?: string; users?: BranchUser[] };
      if (!response.ok) throw new Error(result.error || "No se pudieron cargar los usuarios.");
      setBranchUsers(result.users ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los usuarios.");
    } finally {
      setLoadingUsers(false);
    }
  }

  async function saveBranchUsers() {
    if (!assignmentBranch) return;
    setError("");
    setSavingUsers(true);
    try {
      const response = await fetch(`/api/sucursales/${assignmentBranch.id}/usuarios`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userIds: branchUsers.filter((user) => user.assigned).map((user) => user.id) }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudieron guardar las asignaciones.");
      await loadBranches();
      setAssignmentBranch(null);
      setNotice("Usuarios de la sucursal actualizados.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudieron guardar las asignaciones.");
    } finally {
      setSavingUsers(false);
    }
  }

  async function saveAccessMode() {
    setError("");
    setNotice("");
    setSavingAccessMode(true);
    try {
      const response = await fetch("/api/sucursales/access-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: accessMode }),
      });
      const result = await response.json() as { error?: string; mode?: BranchAccessMode };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar el modo de acceso.");
      if (result.mode) setAccessMode(result.mode);
      setNotice("Modo de acceso guardado.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar el modo de acceso.");
    } finally {
      setSavingAccessMode(false);
    }
  }

  function openCreate(tipo: BranchDraft["tipo"]) {
    setEditingId(null);
    setDraft({ ...emptyDraft, tipo });
    setError("");
    setNotice("");
    setFormOpen(true);
  }

  function openEdit(branch: Branch) {
    setEditingId(branch.id);
    setDraft({
      nombre: branch.nombre,
      tipo: branch.tipo,
      codigoSin: branch.codigoSin === null ? "" : String(branch.codigoSin),
      municipio: branch.municipio ?? "",
      direccion: branch.direccion ?? "",
      telefono: branch.telefono ?? "",
      estado: branch.estado === 1,
    });
    setError("");
    setNotice("");
    setFormOpen(true);
  }

  async function saveBranch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    const body = {
      ...(editingId ? { id: editingId } : {}),
      ...draft,
      codigoSin: draft.tipo === "ALMACEN" || draft.codigoSin === "" ? null : Number(draft.codigoSin),
    };

    try {
      const response = await fetch("/api/sucursales", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json() as { error?: string; branch?: Branch };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar la sucursal.");
      if (!result.branch) throw new Error("La respuesta no incluyó la sucursal guardada.");
      await loadBranches();
      setFormOpen(false);
      setNotice(editingId ? "Sucursal actualizada." : "Sucursal creada y asignada a tu usuario.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar la sucursal.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--orbix-brand)]">Principal</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Sucursales y almacenes</h1>
        </div>
        {canAdminister && <div className="gg-actions flex flex-wrap gap-2">
          <button type="button" onClick={() => openCreate("SUCURSAL")} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white hover:bg-[var(--orbix-brand-dark)]">
            <Plus size={16} /> Nueva sucursal
          </button>
          <button type="button" onClick={() => openCreate("ALMACEN")} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <Warehouse size={16} /> Nuevo almacén
          </button>
        </div>}
      </header>

      {error && !formOpen && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      {canAdminister && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900">Acceso de usuarios</h2>
          <div className="gg-actions mt-4 flex flex-wrap items-end gap-3">
            <label className="min-w-72 flex-1 text-sm font-medium text-slate-700">
              Modo de acceso
              <select value={accessMode} onChange={(event) => setAccessMode(event.target.value as BranchAccessMode)} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">
                <option value="asignacion">Por asignación: cada usuario solo opera en sus sucursales</option>
                <option value="libre">Libre: cualquier usuario cambia de sucursal</option>
              </select>
            </label>
            <button type="button" onClick={() => void saveAccessMode()} disabled={savingAccessMode} className="h-10 rounded-lg border border-[var(--orbix-brand)] px-4 text-sm font-semibold text-[var(--orbix-brand)] disabled:opacity-50">
              {savingAccessMode ? "Guardando…" : "Guardar modo"}
            </button>
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-500">Los administradores siempre ven todas las sucursales. Un usuario sin sucursales asignadas opera en la principal.</p>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-slate-900">Ubicaciones registradas</h2>
            <p className="mt-1 text-xs text-slate-500">{visibleBranches.length} ubicaciones</p>
          </div>
          <label className="relative block sm:w-72">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              aria-label="Buscar sucursales y almacenes"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar ubicación"
              className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm"
            />
          </label>
          <BotonesExportar informe={() => ({
            title: "Sucursales y almacenes",
            tables: [{ headers: ["ID", "Nombre", "Tipo", "Código SIN", "Dirección", "Teléfono", "Municipio", "Usuarios", "Estado"], rows: visibleBranches.map((branch) => [branch.id, branch.nombre, branch.tipo === "ALMACEN" ? "Almacén" : "Sucursal", branch.tipo === "ALMACEN" ? "" : branch.codigoSin ?? "", branch.direccion ?? "", branch.telefono ?? "", branch.municipio ?? "", branch.usersCount, branch.estado === 1 ? "Activa" : "Inactiva"]) }],
          })} />
        </div>
        {loading ? (
          <p className="px-5 py-10 text-sm text-slate-500">Cargando ubicaciones…</p>
        ) : visibleBranches.length === 0 ? (
          <p className="px-5 py-10 text-sm text-slate-500">
            {branches.length === 0 ? "No hay ubicaciones asignadas a tu usuario." : "No hay resultados para esa búsqueda."}
          </p>
        ) : (
          <div className="gg-branch-table overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Nombre</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Código SIN</th>
                  <th className="px-4 py-3">Dirección</th>
                  <th className="px-4 py-3">Teléfono</th>
                  <th className="px-4 py-3">Municipio</th>
                  <th className="px-4 py-3">Usuarios</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleBranches.map((branch) => (
                  <tr key={branch.id} className={branch.estado === 1 ? "" : "opacity-60"}>
                    <td className="px-4 py-3 text-slate-500">{branch.id}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">
                      <span className="inline-flex items-center gap-2">
                        {branch.tipo === "ALMACEN" ? <Warehouse size={16} /> : <Building2 size={16} />}
                        {branch.nombre}
                        {branch.id === 1 && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">Principal</span>}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{branch.tipo === "ALMACEN" ? "Almacén" : "Sucursal"}</td>
                    <td className="px-4 py-3 text-slate-600">{branch.tipo === "ALMACEN" ? "—" : branch.codigoSin ?? "—"}</td>
                    <td className="max-w-48 truncate px-4 py-3 text-slate-600">{branch.direccion || "—"}</td>
                    <td className="px-4 py-3 text-slate-600">{branch.telefono || "—"}</td>
                    <td className="px-4 py-3 text-slate-600">{branch.municipio || "—"}</td>
                    <td className="px-4 py-3 text-slate-600"><span className="inline-flex items-center gap-1"><Users size={14} />{branch.usersCount}</span></td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${branch.estado === 1 ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                        {branch.estado === 1 ? "Activa" : "Inactiva"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {canAdminister && <div className="flex items-center gap-1">
                        <button type="button" onClick={() => void openBranchUsers(branch)} aria-label={`Administrar usuarios de ${branch.nombre}`} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
                          <Users size={14} />
                        </button>
                        <button type="button" onClick={() => openEdit(branch)} aria-label={`Editar ${branch.nombre}`} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
                          <Pencil size={14} />
                        </button>
                      </div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {touchLayout === "mobile" && !loading && visibleBranches.length > 0 && (
          <div className="gg-card-list">
            {visibleBranches.map((branch) => (
              <article key={branch.id} className={`gg-card ${branch.estado === 1 ? "" : "gg-card-off"}`}>
                <div className="gg-card-head">
                  <h2>{branch.tipo === "ALMACEN" ? <Warehouse size={15} /> : <Building2 size={15} />} {branch.nombre}{branch.id === 1 ? " · Principal" : ""}</h2>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${branch.estado === 1 ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{branch.estado === 1 ? "Activa" : "Inactiva"}</span>
                </div>
                <dl className="gg-card-details">
                  <div><dt>Tipo</dt><dd>{branch.tipo === "ALMACEN" ? "Almacén" : "Sucursal"}</dd></div>
                  <div><dt>Código SIN</dt><dd>{branch.tipo === "ALMACEN" ? "—" : branch.codigoSin ?? "—"}</dd></div>
                  <div><dt>Municipio</dt><dd>{branch.municipio || "—"}</dd></div>
                  <div><dt>Teléfono</dt><dd>{branch.telefono || "—"}</dd></div>
                  <div className="gg-wide"><dt>Dirección</dt><dd>{branch.direccion || "—"}</dd></div>
                  <div><dt>Usuarios</dt><dd>{branch.usersCount}</dd></div>
                </dl>
                {canAdminister && (
                  <div className="gg-card-actions">
                    <button type="button" onClick={() => void openBranchUsers(branch)}><Users size={15} /> Usuarios</button>
                    <button type="button" onClick={() => openEdit(branch)}><Pencil size={15} /> Editar</button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs leading-5 text-slate-600">
        El código SIN es el número de sucursal registrado en el Padrón del SIN (0 = Casa Matriz). Antes de facturar desde una sucursal nueva debe estar registrada en el SIN y tener su punto de venta y CUIS en SIAT. Un almacén guarda stock y recibe o envía traspasos, pero no vende ni abre caja.
      </p>

      {assignmentBranch && (
        <div className="orbix-modal-overlay fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !savingUsers) setAssignmentBranch(null);
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="branch-users-title" className="orbix-modal orbix-modal-scroll max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 id="branch-users-title" className="text-lg font-semibold text-slate-900">Usuarios asignados</h2>
                <p className="text-sm text-slate-500">{assignmentBranch.nombre}</p>
              </div>
              <button type="button" onClick={() => setAssignmentBranch(null)} aria-label="Cerrar asignación de usuarios" className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><X size={18} /></button>
            </div>
            {error && <p role="alert" className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
            {loadingUsers ? <p className="py-8 text-sm text-slate-500">Cargando usuarios…</p> : branchUsers.length === 0 ? <p className="py-8 text-sm text-slate-500">No hay usuarios activos para asignar.</p> : (
              <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                {branchUsers.map((user) => (
                  <label key={user.id} className="gg-check flex cursor-pointer items-center gap-3 py-3">
                    <input type="checkbox" checked={user.assigned} onChange={(event) => setBranchUsers((current) => current.map((item) => item.id === user.id ? { ...item, assigned: event.target.checked } : item))} className="size-4 accent-[var(--orbix-brand)]" />
                    <span className="min-w-0"><span className="block truncate text-sm font-medium text-slate-800">{user.nombre}</span><span className="text-xs text-slate-500">{user.username}</span></span>
                  </label>
                ))}
              </div>
            )}
            <div className="orbix-modal-actions mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setAssignmentBranch(null)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700">Cancelar</button>
              <button type="button" onClick={() => void saveBranchUsers()} disabled={savingUsers || loadingUsers} className="h-10 rounded-lg bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white disabled:opacity-50">{savingUsers ? "Guardando…" : "Guardar asignaciones"}</button>
            </div>
          </section>
        </div>
      )}

      {formOpen && (
        <div className="orbix-modal-overlay fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setFormOpen(false);
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="branch-form-title" className="orbix-modal orbix-modal-scroll max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 id="branch-form-title" className="text-lg font-semibold text-slate-900">
                {editingId ? "Editar" : "Nueva"} {draft.tipo === "ALMACEN" ? "ubicación" : "sucursal"}
              </h2>
              <button type="button" onClick={() => setFormOpen(false)} aria-label="Cerrar formulario" className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><X size={18} /></button>
            </div>
            {error && <p role="alert" className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
            <form onSubmit={saveBranch} className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">
                Tipo *
                <select
                  value={draft.tipo}
                  disabled={editingId === 1}
                  onChange={(event) => setDraft((current) => ({ ...current, tipo: event.target.value as BranchDraft["tipo"] }))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3"
                >
                  <option value="SUCURSAL">Sucursal</option>
                  <option value="ALMACEN">Almacén</option>
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">
                Nombre *
                <input required minLength={2} maxLength={120} value={draft.nombre} onChange={(event) => setDraft((current) => ({ ...current, nombre: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3" />
              </label>
              {draft.tipo === "SUCURSAL" && (
                <label className="text-sm font-medium text-slate-700">
                  Código SIN
                  <input type="number" min={0} step={1} value={draft.codigoSin} onChange={(event) => setDraft((current) => ({ ...current, codigoSin: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3" />
                </label>
              )}
              <label className="text-sm font-medium text-slate-700">
                Municipio
                <input maxLength={120} value={draft.municipio} onChange={(event) => setDraft((current) => ({ ...current, municipio: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3" />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Teléfono
                <input maxLength={40} value={draft.telefono} onChange={(event) => setDraft((current) => ({ ...current, telefono: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3" />
              </label>
              <label className="text-sm font-medium text-slate-700 sm:col-span-2">
                Dirección
                <input maxLength={250} value={draft.direccion} onChange={(event) => setDraft((current) => ({ ...current, direccion: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3" />
              </label>
              {editingId !== null && editingId !== 1 && (
                <label className="gg-check flex items-center gap-2 text-sm font-medium text-slate-700 sm:col-span-2">
                  <input type="checkbox" checked={draft.estado} onChange={(event) => setDraft((current) => ({ ...current, estado: event.target.checked }))} className="size-4 accent-[var(--orbix-brand)]" />
                  Activa
                </label>
              )}
              <div className="orbix-modal-actions flex justify-end gap-2 sm:col-span-2">
                <button type="button" onClick={() => setFormOpen(false)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700">Cancelar</button>
                <button type="submit" disabled={saving} className="h-10 rounded-lg bg-[var(--orbix-brand)] px-4 text-sm font-semibold text-white disabled:opacity-50">
                  {saving ? "Guardando…" : "Guardar"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
