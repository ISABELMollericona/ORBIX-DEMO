"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Download, FileText, Menu, Pencil, Plus, RefreshCw, X } from "lucide-react";
import { MoreVertical } from "lucide-react";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { useExportar, type Informe } from "@/components/exportar";

type Supplier = {
  id: number;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  nombreFiscal: string;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  contacto: string | null;
  estado: string;
};

type SupplierForm = {
  tipoDocumento: string;
  numeroDocumento: string;
  nombreFiscal: string;
  telefono: string;
  email: string;
  direccion: string;
  contacto: string;
  estado: string;
};

const emptyForm: SupplierForm = {
  tipoDocumento: "NIT",
  numeroDocumento: "",
  nombreFiscal: "",
  telefono: "",
  email: "",
  direccion: "",
  contacto: "",
  estado: "ACTIVO",
};

const columns = [
  { key: "tipoDocumento", label: "Tipo Documento" },
  { key: "numeroDocumento", label: "Número Documento" },
  { key: "nombreFiscal", label: "Nombre Fiscal" },
  { key: "telefono", label: "Teléfono" },
  { key: "estado", label: "Estado" },
] as const;

type ColumnKey = (typeof columns)[number]["key"];

async function fetchSuppliers() {
  const response = await fetch("/api/proveedores", { cache: "no-store" });
  const result = (await response.json()) as { error?: string; suppliers?: Supplier[] };
  if (!response.ok) throw new Error(result.error || "No se pudieron cargar proveedores.");
  return result.suppliers ?? [];
}

export default function SuppliersPage() {
  const touchLayout = useTouchLayout();
  const [cardMenu, setCardMenu] = useState(false);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [column, setColumn] = useState<ColumnKey>("tipoDocumento");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState<SupplierForm | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const term = search.trim().toLocaleLowerCase();
  // En el celular no hay selector de columna: se busca en todos los datos de la tarjeta.
  const visibleSuppliers = suppliers.filter((supplier) => !term || (touchLayout === "mobile"
    ? [supplier.nombreFiscal, supplier.numeroDocumento, supplier.telefono, supplier.email, supplier.estado]
    : [supplier[column]]).some((value) => (value ?? "").toLocaleLowerCase().includes(term)));
  const selectedSupplier = suppliers.find((supplier) => supplier.id === selectedId) ?? null;

  async function reload() {
    try {
      setSuppliers(await fetchSuppliers());
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Error al cargar proveedores.");
    }
  }

  useEffect(() => {
    let active = true;
    void fetchSuppliers()
      .then((list) => { if (active) setSuppliers(list); })
      .catch((error: unknown) => window.alert(error instanceof Error ? error.message : "Error al cargar proveedores."))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    function close(event: MouseEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setMenuOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuOpen]);

  function openNew() {
    setEditingId(null);
    setForm({ ...emptyForm });
  }

  function openEdit(supplier: Supplier | null) {
    if (!supplier) {
      window.alert("Selecciona un proveedor primero");
      return;
    }
    setSelectedId(supplier.id);
    setEditingId(supplier.id);
    setForm({
      tipoDocumento: supplier.tipoDocumento ?? "NIT",
      numeroDocumento: supplier.numeroDocumento ?? "",
      nombreFiscal: supplier.nombreFiscal,
      telefono: supplier.telefono ?? "",
      email: supplier.email ?? "",
      direccion: supplier.direccion ?? "",
      contacto: supplier.contacto ?? "",
      estado: supplier.estado,
    });
  }

  async function saveSupplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const response = await fetch("/api/proveedores", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...(editingId ? { id: editingId } : {}), ...form }),
      });
      const result = (await response.json()) as { error?: string; message?: string; offline?: boolean };
      if (!response.ok) throw new Error(result.error || "Error al guardar");
      setForm(null);
      if (result.offline) window.alert(result.message);
      else await reload();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus() {
    if (!selectedSupplier) {
      window.alert("Selecciona un proveedor primero");
      return;
    }
    const active = selectedSupplier.estado === "ACTIVO";
    if (!window.confirm(`¿${active ? "Desactivar" : "Activar"} el proveedor "${selectedSupplier.nombreFiscal}"?`)) return;
    setSaving(true);
    try {
      const response = await fetch("/api/proveedores", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selectedSupplier.id, operation: "estado", estado: active ? "INACTIVO" : "ACTIVO" }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Error");
      await reload();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Error de conexión");
    } finally {
      setSaving(false);
    }
  }

  const output = useExportar();
  const informe = (): Informe => ({
    title: "Proveedores",
    tables: [{ headers: columns.map((item) => item.label), rows: visibleSuppliers.map((supplier) => columns.map((item) => supplier[item.key] ?? "")) }],
    summary: [["Proveedores", String(visibleSuppliers.length)], ...(term ? [["Búsqueda", search.trim()] as [string, string]] : [])],
  });

  const update = (key: keyof SupplierForm) => (value: string) => setForm((current) => current && { ...current, [key]: value });

  return (
    <div className="suppliers-screen gc-sup flex flex-col gap-3">
      <div>
        {touchLayout !== "mobile" && <label htmlFor="supplier-column" className="mb-1 block text-sm text-slate-600">Selecciona la columna que deseas buscar</label>}
        <div className="gc-sup-search flex items-center gap-2">
          {touchLayout !== "mobile" && (
          <select id="supplier-column" value={column} onChange={(event) => setColumn(event.target.value as ColumnKey)} className="h-9 min-w-40 rounded border border-slate-300 bg-white px-2 text-sm">
            {columns.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select>
          )}
          <input aria-label="Buscar" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar" className="h-9 min-w-0 flex-1 rounded border border-slate-300 bg-white px-3 text-sm" />
          <div ref={menuRef} className="relative">
            <button type="button" title="Opciones" aria-label="Opciones" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)} className="grid h-9 w-10 place-items-center rounded bg-emerald-700 text-white">
              <Menu size={17} />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-full z-20 mt-1 min-w-48 rounded-md border border-slate-200 bg-white py-1 text-sm shadow-lg">
                <button type="button" onClick={() => { setMenuOpen(false); output.excel(informe); }} className="flex w-full items-center gap-2 px-4 py-2 text-left text-emerald-700 hover:bg-slate-50">
                  <Download size={15} /> Exportar Excel
                </button>
                <button type="button" onClick={() => { setMenuOpen(false); output.pdf(informe); }} className="flex w-full items-center gap-2 px-4 py-2 text-left text-emerald-700 hover:bg-slate-50">
                  <FileText size={15} /> Exportar PDF
                </button>
                <button type="button" onClick={() => { setMenuOpen(false); void reload(); }} className="flex w-full items-center gap-2 px-4 py-2 text-left text-emerald-700 hover:bg-slate-50">
                  <RefreshCw size={15} /> Actualizar
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="gc-sup-table max-h-[calc(100vh-280px)] min-h-64 overflow-auto border border-slate-300 bg-white">
        <table className="w-full min-w-[680px] border-collapse text-left text-sm">
          <thead className="sticky top-0 text-xs text-white">
            <tr>{columns.map((item) => <th key={item.key} className="px-3 py-2 uppercase">{item.label}</th>)}</tr>
          </thead>
          <tbody>
            {visibleSuppliers.map((supplier) => (
              <tr
                key={supplier.id}
                tabIndex={0}
                aria-selected={selectedId === supplier.id}
                onClick={() => setSelectedId(supplier.id)}
                onDoubleClick={() => openEdit(supplier)}
                onKeyDown={(event) => { if (event.key === "Enter") openEdit(supplier); }}
                className={`cursor-pointer border-b border-slate-200 ${selectedId === supplier.id ? "bg-emerald-100" : "hover:bg-slate-50"}`}
              >
                {columns.map((item) => <td key={item.key} className={`px-3 py-1.5 ${item.key === "estado" ? "text-center" : ""}`}>{supplier[item.key] ?? ""}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {loading && <p className="px-3 py-6 text-center text-sm text-slate-500">Cargando proveedores…</p>}
      </div>

      {touchLayout === "mobile" && (
        <div className="gc-sup-cards">
          {!loading && visibleSuppliers.length === 0 && <p className="gc-empty">Sin proveedores.</p>}
          {visibleSuppliers.map((supplier) => (
            <article key={supplier.id} onClick={() => setSelectedId(supplier.id)} className={`gc-sup-card ${selectedId === supplier.id ? "gc-selected" : ""}`}>
              <div className="gc-sup-main">
                <strong>{supplier.nombreFiscal}</strong>
                <span>{supplier.tipoDocumento ?? "NIT"}: {supplier.numeroDocumento || "—"}</span>
                {supplier.telefono && <a href={`tel:${supplier.telefono.replace(/[^\d+]/g, "")}`} onClick={(event) => event.stopPropagation()}>{supplier.telefono}</a>}
                {supplier.email && <a href={`mailto:${supplier.email}`} onClick={(event) => event.stopPropagation()}>{supplier.email}</a>}
                <em className={supplier.estado === "ACTIVO" ? "gc-on" : "gc-off"}>{supplier.estado}</em>
              </div>
              <button type="button" aria-label={`Acciones de ${supplier.nombreFiscal}`} onClick={(event) => { event.stopPropagation(); setSelectedId(supplier.id); setCardMenu(true); }} className="gc-sup-more"><MoreVertical size={20} /></button>
            </article>
          ))}
        </div>
      )}

      {touchLayout === "mobile" && (
        <button type="button" onClick={openNew} className="orbix-fab"><Plus size={18} /> Agregar</button>
      )}

      {touchLayout === "mobile" && cardMenu && selectedSupplier && (
        <>
          <div className="orbix-row-menu-backdrop" onClick={() => setCardMenu(false)} />
          <div className="orbix-row-menu gc-sup-menu fixed z-[80] bg-white shadow-2xl" role="menu">
            <p className="gc-menu-title">{selectedSupplier.nombreFiscal}</p>
            <button type="button" role="menuitem" onClick={() => { setCardMenu(false); openEdit(selectedSupplier); }}><Pencil size={16} /> Editar</button>
            <button type="button" role="menuitem" disabled={saving} onClick={() => { setCardMenu(false); void toggleStatus(); }}><RefreshCw size={16} /> {selectedSupplier.estado === "ACTIVO" ? "Desactivar" : "Activar"}</button>
          </div>
        </>
      )}

      <div className="gc-sup-actions flex flex-wrap gap-2">
        <button type="button" onClick={openNew} className="inline-flex h-10 items-center gap-2 rounded-md bg-green-600 px-5 text-sm font-semibold text-white hover:bg-green-700">
          <Plus size={15} /> Agregar nuevo
        </button>
        <button type="button" onClick={() => openEdit(selectedSupplier)} className="inline-flex h-10 items-center gap-2 rounded-md bg-slate-500 px-5 text-sm font-semibold text-white hover:bg-slate-600">
          <Pencil size={14} /> Editar
        </button>
        <button type="button" disabled={saving} onClick={() => void toggleStatus()} className="inline-flex h-10 items-center gap-2 rounded-md bg-orange-600 px-5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
          <RefreshCw size={14} /> Activar/Desactivar
        </button>
      </div>

      {output.preview}
      {form && (
        <div className="orbix-modal-overlay fixed inset-0 z-[70] grid place-items-center bg-slate-950/55 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="supplier-title" className="orbix-modal flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
            <header className="flex items-center justify-between bg-emerald-700 px-6 py-4 text-white">
              <h2 id="supplier-title" className="text-base font-bold uppercase">{editingId ? "Editar Proveedor" : "Nuevo Proveedor"}</h2>
              <button type="button" aria-label="Cerrar" onClick={() => setForm(null)} className="grid h-8 w-8 place-items-center rounded-md bg-white/20">
                <X size={18} />
              </button>
            </header>
            <form id="supplier-form" onSubmit={saveSupplier} className="gc-sup-form space-y-4 overflow-y-auto px-6 py-5">
              <div className="grid grid-cols-[1fr_2fr] gap-3">
                <Select label="Tipo Documento" required value={form.tipoDocumento} onChange={update("tipoDocumento")} options={[["NIT", "NIT"], ["CI", "CI"], ["CEX", "CEX"], ["PAS", "PASAPORTE"], ["OD", "OD"]]} />
                <Field label="Número Documento" required value={form.numeroDocumento} onChange={update("numeroDocumento")} maxLength={20} />
              </div>
              <Field label="Nombre Fiscal / Razón Social" required value={form.nombreFiscal} onChange={update("nombreFiscal")} maxLength={200} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Teléfono" value={form.telefono} onChange={update("telefono")} maxLength={50} />
                <Field label="Email" type="email" value={form.email} onChange={update("email")} maxLength={150} />
              </div>
              <Field label="Dirección" value={form.direccion} onChange={update("direccion")} maxLength={300} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Persona de Contacto" value={form.contacto} onChange={update("contacto")} maxLength={200} />
                <Select label="Estado" value={form.estado} onChange={update("estado")} options={[["ACTIVO", "ACTIVO"], ["INACTIVO", "INACTIVO"]]} />
              </div>
            </form>
            <footer className="orbix-modal-actions flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3">
              <button type="button" onClick={() => setForm(null)} className="h-9 rounded-md bg-slate-500 px-5 text-sm font-semibold text-white">Cancelar</button>
              <button type="submit" form="supplier-form" disabled={saving} className="h-9 rounded-md bg-green-600 px-6 text-sm font-semibold text-white disabled:opacity-50">Guardar</button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}

const labelClass = "mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600";
const inputClass = "h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm";

function Field({ label, value, onChange, type = "text", ...props }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  maxLength?: number;
}) {
  return (
    <label className="block">
      <span className={labelClass}>{label} {props.required && <span className="text-red-600">*</span>}</span>
      <input type={type} value={value} onChange={(event) => onChange(event.target.value)} className={inputClass} {...props} />
    </label>
  );
}

function Select({ label, value, onChange, options, required }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<[string, string]>;
  required?: boolean;
}) {
  return (
    <label className="block">
      <span className={labelClass}>{label} {required && <span className="text-red-600">*</span>}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className={inputClass}>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </label>
  );
}
