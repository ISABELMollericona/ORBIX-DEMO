"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Pencil, RotateCcw, UserPlus } from "lucide-react";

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

export default function SuppliersPage() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [document, setDocument] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [documentType, setDocumentType] = useState("NIT");
  const [address, setAddress] = useState("");
  const [contact, setContact] = useState("");
  const [status, setStatus] = useState("ACTIVO");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [column, setColumn] = useState("tipoDocumento");

  const visibleSuppliers = suppliers.filter((supplier) => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return true;
    const fields: Record<string, string> = {
      tipoDocumento: supplier.tipoDocumento ?? "",
      numeroDocumento: supplier.numeroDocumento ?? "",
      nombreFiscal: supplier.nombreFiscal,
      telefono: supplier.telefono ?? "",
      estado: supplier.estado,
    };
    const values = column ? [fields[column] ?? ""] : Object.values(fields);
    return values.some((value) => value.toLocaleLowerCase().includes(term));
  });

  async function loadSuppliers() {
    const response = await fetch("/api/proveedores", { cache: "no-store" });
    const result = (await response.json()) as { error?: string; suppliers?: Supplier[] };
    if (!response.ok) throw new Error(result.error || "No se pudieron cargar proveedores.");
    setSuppliers(result.suppliers ?? []);
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/proveedores", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as { error?: string; suppliers?: Supplier[] };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar proveedores.");
        if (active) setSuppliers(result.suppliers ?? []);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Error al cargar proveedores.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function addSupplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const response = await fetch("/api/proveedores", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          nombreFiscal: name,
          tipoDocumento: documentType,
          numeroDocumento: document,
          telefono: phone,
          email,
          direccion: address,
          contacto: contact,
          estado: status,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar el proveedor.");
      await loadSuppliers();
      clearForm();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar el proveedor.");
    } finally {
      setSaving(false);
    }
  }

  function editSupplier(supplier: Supplier) {
    setEditingId(supplier.id);
    setName(supplier.nombreFiscal);
    setDocumentType(supplier.tipoDocumento ?? "");
    setDocument(supplier.numeroDocumento ?? "");
    setPhone(supplier.telefono ?? "");
    setEmail(supplier.email ?? "");
    setAddress(supplier.direccion ?? "");
    setContact(supplier.contacto ?? "");
    setStatus(supplier.estado);
    setError("");
  }

  function clearForm() {
    setEditingId(null);
    setName("");
    setDocumentType("NIT");
    setDocument("");
    setPhone("");
    setEmail("");
    setAddress("");
    setContact("");
    setStatus("ACTIVO");
  }

  async function changeStatus(supplier: Supplier) {
    setError("");
    setUpdatingId(supplier.id);
    try {
      const response = await fetch("/api/proveedores", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: supplier.id,
          operation: "estado",
          estado: supplier.estado === "ACTIVO" ? "INACTIVO" : "ACTIVO",
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo actualizar el proveedor.");
      await loadSuppliers();
      if (editingId === supplier.id) clearForm();
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : "No se pudo actualizar el proveedor.");
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Abastecimiento</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Proveedores</h1>
        <p className="mt-2 text-sm text-slate-500">Contactos de suministro para el supermercado.</p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

      <div className="grid gap-5 xl:grid-cols-[1.4fr_0.8fr]">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="space-y-3 border-b border-slate-100 px-5 py-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Directorio</h2>
              <span className="text-xs text-slate-500">{visibleSuppliers.length} proveedores</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-[190px_1fr]">
              <select aria-label="Columna para buscar" value={column} onChange={(event) => setColumn(event.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm">
                <option value="tipoDocumento">Tipo documento</option>
                <option value="numeroDocumento">Número documento</option>
                <option value="nombreFiscal">Nombre fiscal</option>
                <option value="telefono">Teléfono</option>
                <option value="estado">Estado</option>
                <option value="">Todas las columnas</option>
              </select>
              <input aria-label="Buscar proveedores" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar" className="h-9 rounded-lg border border-slate-200 px-3 text-sm" />
            </div>
          </div>
          {loading ? (
            <p className="px-5 py-8 text-sm text-slate-500">Cargando proveedores…</p>
          ) : visibleSuppliers.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">{suppliers.length ? "No hay proveedores que coincidan con la búsqueda." : "Todavía no hay proveedores registrados."}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead className="bg-emerald-700 text-xs text-white">
                  <tr><th className="px-4 py-3">TIPO DOCUMENTO</th><th className="px-4 py-3">NÚMERO DOCUMENTO</th><th className="px-4 py-3">NOMBRE FISCAL</th><th className="px-4 py-3">TELÉFONO</th><th className="px-4 py-3">ESTADO</th><th className="px-4 py-3">ACCIONES</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleSuppliers.map((supplier) => (
                    <tr key={supplier.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">{supplier.tipoDocumento}</td><td className="px-4 py-3">{supplier.numeroDocumento}</td><td className="px-4 py-3 font-medium text-slate-800">{supplier.nombreFiscal}</td><td className="px-4 py-3">{supplier.telefono ?? ""}</td>
                      <td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${supplier.estado === "ACTIVO" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{supplier.estado}</span></td>
                      <td className="px-4 py-3"><div className="flex gap-2">
                        <button type="button" onClick={() => editSupplier(supplier)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-white"><Pencil size={13} className="mr-1 inline" /> Editar</button>
                        <button type="button" disabled={updatingId === supplier.id} onClick={() => void changeStatus(supplier)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-white disabled:opacity-50">{supplier.estado === "ACTIVO" ? "Desactivar" : <><RotateCcw size={13} className="mr-1 inline" /> Reactivar</>}</button>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <form onSubmit={addSupplier} className="h-fit space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <UserPlus size={18} className="text-emerald-700" />
            <h2 className="font-semibold text-slate-900">{editingId ? "Editar proveedor" : "Nuevo proveedor"}</h2>
          </div>
          <Field label="Razón social" value={name} onChange={setName} required maxLength={200} />
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Tipo de documento</span>
            <select required value={documentType} onChange={(event) => setDocumentType(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
              <option value="NIT">NIT</option><option value="CI">CI</option><option value="CEX">CEX</option><option value="PAS">PASAPORTE</option><option value="OD">OD</option>
            </select>
          </label>
          <Field label="N.º de documento" value={document} onChange={setDocument} required maxLength={20} />
          <Field label="Teléfono" value={phone} onChange={setPhone} maxLength={50} />
          <Field label="Correo" value={email} onChange={setEmail} type="email" maxLength={150} />
          <Field label="Dirección" value={address} onChange={setAddress} maxLength={300} />
          <Field label="Persona de contacto" value={contact} onChange={setContact} maxLength={200} />
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Estado</span>
            <select value={status} onChange={(event) => setStatus(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="ACTIVO">ACTIVO</option><option value="INACTIVO">INACTIVO</option></select>
          </label>
          <button disabled={saving} className="h-10 w-full rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
            {saving ? "Guardando…" : editingId ? "Guardar cambios" : "Registrar proveedor"}
          </button>
          {editingId && <button type="button" onClick={clearForm} className="h-9 w-full rounded-xl border border-slate-200 text-sm font-medium text-slate-600">Cancelar edición</button>}
        </form>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  ...props
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  maxLength?: number;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-slate-600">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-emerald-600"
        {...props}
      />
    </label>
  );
}
