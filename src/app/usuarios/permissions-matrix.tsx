"use client";

// Réplica de la pantalla "Permisos por área" de CHAVIX (content/partials/permisos_ui_*).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle, BarChart3, BookOpen, Boxes, CheckCheck, ChevronRight, ChevronsDown, ChevronsUp,
  Contact, Crown, FileText, Home, KeyRound, Lock, Minus, Package, Plus, Save, Search, Settings,
  Shield, ShoppingCart, Square, Store, Undo2, Users, Wallet,
} from "lucide-react";

type Action = {
  accion: string;
  id_permiso: number;
  etiqueta: string;
  descripcion: string;
  tipo: "navegacion" | "accion";
  sensible: boolean;
  activo: boolean;
  asignable: boolean;
};
type Module = { slug: string; nombre: string; descripcion: string; id_navegacion: number | null; acciones: Action[] };
type Category = { clave: string; nombre: string; icono: string; descripcion: string; modulos: Module[] };
type RoleInfo = { id: number; nombre: string; estado: number; es_admin: boolean; usuarios_count: number; editable: boolean };
type Matrix = { rol: RoleInfo; categorias: Category[] };
type Item = { action: Action; module: Module };
type Confirmation = { title: string; accept: string; warn: boolean; body: React.ReactNode; onAccept: () => void };
type Toast = (message: string, type?: "success" | "error") => void;

const icons: Record<string, typeof Home> = {
  home: Home, shield: Shield, package: Package, contacts: Contact, invoice: FileText, cart: ShoppingCart,
  boxes: Boxes, cash: Wallet, book: BookOpen, chart: BarChart3, settings: Settings, store: Store,
};

const buttonClass = "inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const primaryClass = "inline-flex items-center gap-1.5 rounded-lg bg-[var(--orbix-brand)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40";
const selectClass = "h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm";

const normalize = (value: string) => value.toLocaleLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

export function PermissionsMatrix({
  roles,
  requestedRole,
  onToast,
  onSaved,
}: {
  roles: { id: number; nombre: string; estado: number }[];
  requestedRole: { id: number; nonce: number } | null;
  onToast: Toast;
  onSaved: () => void;
}) {
  const [roleId, setRoleId] = useState<number | null>(null);
  const [matrix, setMatrix] = useState<Matrix | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [original, setOriginal] = useState<Set<number>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [stateFilter, setStateFilter] = useState("todos");
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const latestRequest = useRef(0);

  const added = Array.from(selected).filter((id) => !original.has(id));
  const removed = Array.from(original).filter((id) => !selected.has(id));
  const changes = added.length + removed.length;

  const load = useCallback(async (id: number) => {
    const request = ++latestRequest.current;
    setRoleId(id);
    setMatrix(null);
    setLoadError("");
    try {
      const response = await fetch(`/api/roles?roleId=${id}`, { cache: "no-store" });
      const result = (await response.json()) as Matrix & { error?: string };
      if (!response.ok) throw new Error(result.error);
      if (request !== latestRequest.current) return;
      const assigned = new Set(
        result.categorias.flatMap((category) =>
          category.modulos.flatMap((module) => module.acciones.filter((action) => action.activo).map((action) => action.id_permiso)),
        ),
      );
      const first = result.categorias.find((category) => category.modulos.some((module) => module.acciones.some((action) => action.activo)));
      setMatrix(result);
      setOriginal(assigned);
      setSelected(new Set(assigned));
      setOpen((current) => (current.size ? current : new Set([(first ?? result.categorias[0])?.clave ?? ""])));
    } catch (error) {
      if (request !== latestRequest.current) return;
      setLoadError(error instanceof Error && error.message ? error.message : "No se pudo cargar la matriz de permisos");
    }
  }, []);

  function clearRole() {
    latestRequest.current += 1;
    setRoleId(null);
    setMatrix(null);
    setSelected(new Set());
    setOriginal(new Set());
    setLoadError("");
  }

  function changeRole(id: number | null) {
    const apply = () => (id ? void load(id) : clearRole());
    if (changes > 0 && id !== roleId) {
      setConfirmation({
        title: "Cambios sin guardar",
        accept: "Descartar y cambiar",
        warn: true,
        body: <><p>El rol <b>{matrix?.rol.nombre}</b> tiene cambios de permisos sin guardar.</p><p>Si continúa, se descartarán.</p></>,
        onAccept: apply,
      });
      return;
    }
    apply();
  }

  // Botón "Permisos" de la tabla de roles.
  const handledNonce = useRef(0);
  useEffect(() => {
    if (!requestedRole || requestedRole.nonce === handledNonce.current) return;
    handledNonce.current = requestedRole.nonce;
    changeRole(requestedRole.id);
  });

  useEffect(() => {
    if (changes === 0) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changes]);

  const categories = matrix?.categorias ?? [];
  const items = new Map<number, Item & { category: Category }>();
  for (const category of categories) {
    for (const entry of category.modulos) {
      for (const action of entry.acciones) items.set(action.id_permiso, { action, module: entry, category });
    }
  }
  const editable = matrix?.rol.editable ?? false;
  const canModify = (action: Action) => editable && action.asignable;

  function matches(action: Action, module: Module) {
    const id = action.id_permiso;
    if (stateFilter === "asignados" && !selected.has(id)) return false;
    if (stateFilter === "sin" && selected.has(id)) return false;
    if (stateFilter === "sensibles" && !action.sensible) return false;
    if (stateFilter === "cambios" && selected.has(id) === original.has(id)) return false;
    if (!query) return true;
    const term = normalize(query);
    return (
      normalize(`${module.nombre} ${module.descripcion} ${module.slug}`).includes(term) ||
      normalize(`${action.etiqueta} ${action.descripcion} ${action.accion}`).includes(term)
    );
  }

  const visible = categories
    .filter((category) => !categoryFilter || category.clave === categoryFilter)
    .map((category) => ({
      category,
      modules: category.modulos
        .map((module) => ({ module, actions: module.acciones.filter((action) => matches(action, module)) }))
        .filter(({ actions }) => actions.length > 0),
    }))
    .filter(({ modules }) => modules.length > 0);

  // Marcar una acción agrega el acceso al módulo; quitar el acceso quita sus acciones.
  function put(next: Set<number>, { action, module }: Item, on: boolean) {
    if (!canModify(action)) return;
    if (on) {
      next.add(action.id_permiso);
      const navigation = module.acciones.find((candidate) => candidate.id_permiso === module.id_navegacion);
      if (action.tipo !== "navegacion" && navigation && canModify(navigation)) next.add(navigation.id_permiso);
    } else {
      next.delete(action.id_permiso);
      if (action.tipo === "navegacion") {
        for (const sibling of module.acciones) if (canModify(sibling)) next.delete(sibling.id_permiso);
      }
    }
  }

  function toggle(item: Item, on: boolean) {
    const next = new Set(selected);
    put(next, item, on);
    if (!on && item.action.tipo === "navegacion") {
      const dropped = Array.from(selected).filter((id) => !next.has(id)).length;
      if (dropped > 1) onToast(`Al quitar el acceso al módulo también se quitaron sus ${dropped - 1} acciones.`);
    }
    if (on && item.action.tipo !== "navegacion" && Array.from(next).filter((id) => !selected.has(id)).length > 1) {
      onToast("Se agregó también el acceso al módulo (menú), necesario para usar la acción.");
    }
    setSelected(next);
  }

  function bulk(list: Item[], mark: boolean) {
    const next = new Set(selected);
    let done = 0;
    let skipped = 0;
    for (const item of list) {
      if (!canModify(item.action)) continue;
      if (mark && item.action.sensible) skipped += 1;
      else if (next.has(item.action.id_permiso) !== mark) {
        put(next, item, mark);
        done += 1;
      }
    }
    setSelected(next);
    const extra = skipped ? ` ${skipped} sensibles no se marcan en bloque: márquelos uno a uno.` : "";
    onToast(`${mark ? "Se marcaron" : "Se quitaron"} ${done} permisos.${extra}`, skipped ? "error" : "success");
  }

  const moduleItems = (module: Module) => module.acciones.map((action) => ({ action, module }));
  const categoryItems = (category: Category) => category.modulos.flatMap(moduleItems);
  const visibleItems = () => visible.flatMap(({ modules }) => modules.flatMap(({ module, actions }) => actions.map((action) => ({ action, module }))));
  const count = (actions: Action[]) => actions.filter((action) => selected.has(action.id_permiso)).length;
  const categoryActions = (category: Category) => category.modulos.flatMap((module) => module.acciones);

  async function send(confirmed: boolean) {
    if (!roleId) return;
    setSaving(true);
    try {
      const response = await fetch("/api/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roleId, permissionIds: Array.from(selected).filter((id) => items.get(id)?.action.asignable), confirmarPrivilegios: confirmed }),
      });
      const result = (await response.json()) as { message?: string; error?: string; total?: number; requiereConfirmacion?: boolean };
      if (!response.ok) {
        if (result.requiereConfirmacion) {
          setConfirmation({
            title: "Confirmar privilegios sensibles",
            accept: "Confirmar",
            warn: true,
            body: <p>{result.error}</p>,
            onAccept: () => void send(true),
          });
          return;
        }
        throw new Error(result.error);
      }
      onToast(`${result.message ?? "Permisos guardados"} (${result.total} permisos)`);
      onSaved();
      await load(roleId);
    } catch (error) {
      onToast(error instanceof Error && error.message ? error.message : "Error al guardar permisos", "error");
    } finally {
      setSaving(false);
    }
  }

  function save() {
    if (!matrix || !editable || changes === 0) return;
    const sensitive = added.map((id) => items.get(id)).filter((item) => item?.action.sensible);
    const losing = removed.length > 0 && matrix.rol.usuarios_count > 0;
    if (!sensitive.length && !losing) {
      void send(false);
      return;
    }
    setConfirmation({
      title: "Confirmar cambios de permisos",
      accept: "Guardar cambios",
      warn: sensitive.length > 0,
      body: (
        <>
          <p>Rol: <b>{matrix.rol.nombre}</b> · {added.length} permiso(s) a otorgar, {removed.length} a retirar.</p>
          {sensitive.length > 0 && (
            <>
              <p className="font-bold text-rose-700">Vas a otorgar privilegios sensibles:</p>
              <ul className="list-disc pl-5">
                {sensitive.map((item) => <li key={item!.action.id_permiso}>{item!.action.etiqueta} <small>({item!.module.nombre})</small></li>)}
              </ul>
            </>
          )}
          {losing && <p>{matrix.rol.usuarios_count} usuario(s) con este rol perderán acceso a las funciones retiradas.</p>}
        </>
      ),
      onAccept: () => void send(sensitive.length > 0),
    });
  }

  const total = items.size;
  const totalSelected = Array.from(selected).filter((id) => items.has(id)).length;
  const activeSensitive = Array.from(items.values()).filter((item) => item.action.sensible && selected.has(item.action.id_permiso));
  const searching = Boolean(query) || stateFilter !== "todos";

  return (
    <div className="space-y-3">
      <div className="gg-perm-head flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="permission-role" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-700"><Shield size={15} className="text-[var(--orbix-brand)]" /> Rol</label>
          <select id="permission-role" aria-label="Rol a configurar" value={roleId ?? ""} onChange={(event) => changeRole(Number(event.target.value) || null)} className={`${selectClass} min-w-56`}>
            <option value="">— Seleccione un rol —</option>
            {roles.filter((role) => role.estado === 1).map((role) => <option key={role.id} value={role.id}>{role.nombre}</option>)}
          </select>
          {matrix && <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600"><Users size={12} /> {matrix.rol.usuarios_count} usuario(s)</span>}
          {matrix?.rol.estado === 0 && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs text-amber-800">Inactivo</span>}
          {matrix?.rol.es_admin && <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs text-rose-700"><Crown size={12} /> Administrador</span>}
        </div>
        <div className="gg-perm-save flex flex-wrap items-center gap-2 text-xs text-slate-600">
          {changes > 0 && <span className="font-semibold text-amber-700">● Cambios sin guardar ({changes})</span>}
          {matrix && <span><b>{totalSelected}</b> de {total} permisos asignados</span>}
          <button type="button" className={buttonClass} disabled={changes === 0} onClick={() => { setSelected(new Set(original)); onToast("Se descartaron los cambios sin guardar."); }}><Undo2 size={13} /> Descartar cambios</button>
          <button type="button" className={primaryClass} disabled={saving || changes === 0 || !editable} onClick={save}><Save size={13} /> Guardar permisos</button>
        </div>
      </div>

      {matrix?.rol.es_admin && (
        <p className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900"><Crown size={15} className="mt-0.5 shrink-0" /><span><b>Rol administrador.</b> Tiene acceso total al sistema; esta matriz no lo limita. Solo un administrador puede modificarlo.</span></p>
      )}
      {matrix && !editable && (
        <p className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700"><Lock size={15} className="mt-0.5 shrink-0" />No puedes modificar los permisos de este rol (es tu propio rol, un rol administrador o un rol con más privilegios que los tuyos). Se muestra en modo lectura.</p>
      )}

      {matrix && (
        <div className="gg-perm-filters flex flex-wrap items-center gap-2">
          <label className="relative min-w-56 flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="search" aria-label="Buscar permisos" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar permiso: «anular», «caja», «SIAT»…" className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm" />
          </label>
          <select aria-label="Filtrar por área" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className={selectClass}>
            <option value="">Todas las áreas</option>
            {categories.map((category) => <option key={category.clave} value={category.clave}>{category.nombre}</option>)}
          </select>
          <select aria-label="Filtrar por estado" value={stateFilter} onChange={(event) => setStateFilter(event.target.value)} className={selectClass}>
            <option value="todos">Todos los permisos</option>
            <option value="asignados">Solo asignados</option>
            <option value="sin">Solo sin asignar</option>
            <option value="sensibles">Solo sensibles</option>
            <option value="cambios">Solo con cambios</option>
          </select>
          <button type="button" className={buttonClass} onClick={() => setOpen(new Set(categories.map((category) => category.clave)))}><ChevronsDown size={13} /> Expandir</button>
          <button type="button" className={buttonClass} onClick={() => setOpen(new Set())}><ChevronsUp size={13} /> Contraer</button>
          <span className="flex-1" />
          <button type="button" className={buttonClass} title="Marca los permisos visibles que no son sensibles" onClick={() => bulk(visibleItems(), true)}><CheckCheck size={13} /> Seleccionar visibles</button>
          <button type="button" className={buttonClass} onClick={() => bulk(visibleItems(), false)}><Square size={13} /> Deseleccionar visibles</button>
        </div>
      )}

      <div className="gg-perm-layout grid items-start gap-3 xl:grid-cols-[200px_minmax(0,1fr)_230px]">
        <nav aria-label="Áreas" className={matrix ? "gg-perm-areas rounded-xl border border-slate-200 bg-white p-2 shadow-sm" : "hidden"}>
          <p className="px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Áreas</p>
          {categories.map((category) => {
            const Icon = icons[category.icono] ?? Package;
            const actions = categoryActions(category);
            const active = categoryFilter === category.clave;
            return (
              <button key={category.clave} type="button" aria-pressed={active} onClick={() => { setCategoryFilter(active ? "" : category.clave); if (!active) setOpen((current) => new Set(current).add(category.clave)); }} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs ${active ? "bg-[var(--orbix-brand)] text-white" : "text-slate-600 hover:bg-slate-50"}`}>
                <Icon size={13} className="shrink-0" /><span className="flex-1">{category.nombre}</span><span className="tabular-nums opacity-70">{count(actions)}/{actions.length}</span>
              </button>
            );
          })}
        </nav>

        <section className="min-w-0 space-y-2 xl:col-start-2">
          {!matrix ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-12 text-center text-sm text-slate-500">
              {loadError ? <><AlertTriangle size={24} className="mx-auto mb-2 text-rose-600" /><span className="text-rose-700">{loadError}</span></> : <><KeyRound size={24} className="mx-auto mb-2" />{roleId ? "Cargando permisos…" : "Seleccione un rol para configurar sus permisos"}</>}
            </div>
          ) : visible.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-12 text-center text-sm text-slate-500">Ningún permiso coincide con la búsqueda o el filtro.</p>
          ) : visible.map(({ category, modules }) => {
            const Icon = icons[category.icono] ?? Package;
            const actions = categoryActions(category);
            const expanded = searching || open.has(category.clave);
            return (
              <article key={category.clave} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                <button type="button" aria-expanded={expanded} onClick={() => setOpen((current) => { const next = new Set(current); if (!next.delete(category.clave)) next.add(category.clave); return next; })} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50">
                  <Icon size={17} className="shrink-0 text-[var(--orbix-brand)]" />
                  <span className="min-w-0 flex-1"><b className="block text-sm text-slate-800">{category.nombre}</b><span className="block text-xs text-slate-500">{category.descripcion}</span></span>
                  <span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100"><span className="block h-full bg-[var(--orbix-brand)]" style={{ width: `${actions.length ? Math.round((count(actions) * 100) / actions.length) : 0}%` }} /></span>
                  <span className="text-xs tabular-nums text-slate-500">{count(actions)}/{actions.length}</span>
                  <ChevronRight size={15} className={`shrink-0 text-slate-400 transition ${expanded ? "rotate-90" : ""}`} />
                </button>
                {expanded && (
                  <div className="space-y-2 border-t border-slate-100 p-3">
                    <div className="gg-actions flex gap-2">
                      <button type="button" className={buttonClass} onClick={() => bulk(categoryItems(category), true)}><CheckCheck size={13} /> Marcar área</button>
                      <button type="button" className={buttonClass} onClick={() => bulk(categoryItems(category), false)}><Square size={13} /> Quitar área</button>
                    </div>
                    <div className="gg-perm-modules grid gap-2 2xl:grid-cols-2">
                      {modules.map(({ module, actions: shown }) => (
                        <div key={module.slug} className="rounded-lg border border-slate-200 p-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div><b className="block text-sm text-slate-800">{module.nombre}</b><span className="block text-xs text-slate-500">{module.descripcion}</span></div>
                            <span className="text-xs tabular-nums text-slate-500">{count(module.acciones)}/{module.acciones.length}</span>
                          </div>
                          <div className="my-1.5 flex gap-3 text-xs font-semibold text-[var(--orbix-brand)]">
                            <button type="button" onClick={() => bulk(moduleItems(module), true)}>Marcar</button>
                            <button type="button" onClick={() => bulk(moduleItems(module), false)}>Quitar</button>
                          </div>
                          {shown.map((action) => {
                            const disabled = !canModify(action);
                            const on = selected.has(action.id_permiso);
                            return (
                              <label key={action.id_permiso} title={action.descripcion || undefined} className={`flex items-start gap-2 rounded-md px-1.5 py-1 text-xs ${on !== original.has(action.id_permiso) ? "bg-amber-50" : ""} ${disabled ? "opacity-60" : "cursor-pointer hover:bg-slate-50"}`}>
                                <input type="checkbox" checked={on} disabled={disabled} onChange={(event) => toggle({ action, module }, event.target.checked)} className="mt-0.5 size-4 accent-[var(--orbix-brand)]" />
                                <span className="min-w-0">
                                  <b className="font-semibold text-slate-700">{action.etiqueta}</b>
                                  {action.tipo === "navegacion" && <span title="Controla si el módulo aparece en el menú y se puede abrir" className="ml-1 rounded bg-sky-50 px-1 text-[10px] font-bold text-sky-700">Menú</span>}
                                  {action.sensible && <span title="Privilegio de alto riesgo: no se marca en bloque" className="ml-1 rounded bg-rose-50 px-1 text-[10px] font-bold text-rose-700">Sensible</span>}
                                  {!action.asignable && <Lock size={11} className="ml-1 inline text-slate-400" aria-label="Tú no posees este permiso, por eso no puedes otorgarlo" />}
                                  {action.descripcion && <small className="block text-slate-500">{action.descripcion}</small>}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </section>

        {matrix && (
          <aside aria-label="Resumen del rol" className="gg-perm-aside space-y-2 text-xs">
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Rol seleccionado</p>
              <p className="mt-1 text-sm font-bold text-slate-900">{matrix.rol.nombre}</p>
              <p className="mt-1 text-3xl font-bold text-[var(--orbix-brand)]">{totalSelected}</p>
              <p className="text-slate-500">permisos asignados</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">Por área</p>
              {categories.map((category) => {
                const actions = categoryActions(category);
                return (
                  <div key={category.clave} className="flex items-center gap-2 py-0.5">
                    <span className="min-w-0 flex-1 truncate text-slate-600">{category.nombre}</span>
                    <span className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-100"><span className="block h-full bg-[var(--orbix-brand)]" style={{ width: `${actions.length ? Math.round((count(actions) * 100) / actions.length) : 0}%` }} /></span>
                    <span className="w-5 text-right tabular-nums">{count(actions)}</span>
                  </div>
                );
              })}
            </div>
            <div className="rounded-xl border border-rose-200 bg-white p-3 shadow-sm">
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-rose-700">Privilegios sensibles activos ({activeSensitive.length})</p>
              {activeSensitive.length === 0 ? <span className="text-slate-400">Ninguno</span> : (
                <ul className="space-y-1">{activeSensitive.map((item) => <li key={item.action.id_permiso} className="flex gap-1.5"><Shield size={12} className="mt-0.5 shrink-0 text-rose-600" />{item.action.etiqueta} · {item.module.nombre}</li>)}</ul>
              )}
            </div>
            {changes > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-amber-800">Cambios pendientes</p>
                <ul className="space-y-1">
                  {added.slice(0, 12).map((id) => <li key={id} className="flex gap-1.5"><Plus size={12} className="mt-0.5 shrink-0 text-emerald-700" />{items.get(id)?.action.etiqueta}</li>)}
                  {removed.slice(0, 12).map((id) => <li key={id} className="flex gap-1.5"><Minus size={12} className="mt-0.5 shrink-0 text-rose-700" />{items.get(id)?.action.etiqueta}</li>)}
                  {changes > 24 && <li>…y más</li>}
                </ul>
              </div>
            )}
          </aside>
        )}
      </div>

      {confirmation && (
        <div className="orbix-modal-overlay fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
          <section role="dialog" aria-modal="true" aria-label={confirmation.title} className="orbix-modal w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-xl">
            <header className={`flex items-center gap-2 px-5 py-3 font-semibold text-white ${confirmation.warn ? "bg-rose-700" : "bg-[var(--orbix-brand)]"}`}><AlertTriangle size={16} /> {confirmation.title}</header>
            <div className="max-h-[50vh] space-y-2 overflow-y-auto px-5 py-4 text-sm text-slate-700">{confirmation.body}</div>
            <footer className="orbix-modal-actions flex justify-end gap-2 border-t border-slate-100 px-5 py-3">
              <button type="button" className={buttonClass} onClick={() => setConfirmation(null)}>Cancelar</button>
              <button type="button" className={primaryClass} onClick={() => { const { onAccept } = confirmation; setConfirmation(null); onAccept(); }}>{confirmation.accept}</button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}
