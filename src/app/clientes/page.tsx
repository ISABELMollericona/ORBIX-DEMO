"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Pencil, RotateCcw, UserRoundPlus } from "lucide-react";

type Customer = {
  id: number;
  nombre: string;
  tipoDocumento: string;
  nitCi: string | null;
  complemento: string | null;
  correo: string | null;
  telefono: string | null;
  estado: string;
};

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [name, setName] = useState("");
  const [documentType, setDocumentType] = useState("NIT");
  const [documentNumber, setDocumentNumber] = useState("");
  const [complement, setComplement] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [column, setColumn] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const visibleCustomers = customers.filter((customer) => {
    if (statusFilter && customer.estado !== statusFilter) return false;
    const term = search.trim().toLocaleLowerCase();
    if (!term) return true;
    const fields: Record<string, string> = {
      tipoDocumento: customer.tipoDocumento,
      nitCi: customer.nitCi ?? "",
      complemento: customer.complemento ?? "",
      nombre: customer.nombre,
      telefono: customer.telefono ?? "",
      estado: customer.estado,
    };
    const values = column
      ? [fields[column] ?? ""]
      : Object.values(fields);
    return values.some((value) => value.toLocaleLowerCase().includes(term));
  });

  async function loadCustomers() {
    const response = await fetch("/api/clientes?includeInactive=1", { cache: "no-store" });
    const result = (await response.json()) as { error?: string; customers?: Customer[] };
    if (!response.ok) throw new Error(result.error || "No se pudieron cargar clientes.");
    setCustomers(result.customers ?? []);
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/clientes?includeInactive=1", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as { error?: string; customers?: Customer[] };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar clientes.");
        if (active) setCustomers(result.customers ?? []);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar clientes.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function addCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const response = await fetch("/api/clientes", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          nombre: name,
          tipoDocumento: documentType,
          nitCi: documentNumber,
          complemento: complement,
          correo: email,
          telefono: phone,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar el cliente.");
      await loadCustomers();
      clearForm();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar el cliente.");
    } finally {
      setSaving(false);
    }
  }

  function editCustomer(customer: Customer) {
    setEditingId(customer.id);
    setName(customer.nombre);
    setDocumentType(customer.tipoDocumento);
    setDocumentNumber(customer.nitCi ?? "");
    setComplement(customer.complemento ?? "");
    setEmail(customer.correo ?? "");
    setPhone(customer.telefono ?? "");
    setError("");
  }

  function clearForm() {
    setEditingId(null);
    setName("");
    setDocumentType("NIT");
    setDocumentNumber("");
    setComplement("");
    setEmail("");
    setPhone("");
  }

  async function changeStatus(customer: Customer) {
    setError("");
    setUpdatingId(customer.id);
    try {
      const response = await fetch("/api/clientes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: customer.id,
          operation: "estado",
          estado: customer.estado === "ACTIVO" ? "INACTIVO" : "ACTIVO",
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo actualizar el cliente.");
      await loadCustomers();
      if (editingId === customer.id) clearForm();
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : "No se pudo actualizar el cliente.");
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-7">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Ventas</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Clientes</h1>
        <p className="mt-2 text-sm text-slate-500">Datos de identificación para las notas de venta.</p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

      <div className="grid gap-5 xl:grid-cols-[1.4fr_0.8fr]">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="space-y-3 border-b border-slate-100 px-5 py-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Directorio</h2>
              <span className="text-xs text-slate-500">{visibleCustomers.length} clientes</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-[180px_1fr_150px]">
              <select aria-label="Columna para buscar" value={column} onChange={(event) => setColumn(event.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm">
                <option value="">Todas las columnas</option>
                <option value="tipoDocumento">Tipo documento</option>
                <option value="nitCi">Número documento</option>
                <option value="complemento">Complemento</option>
                <option value="nombre">Nombre fiscal</option>
                <option value="telefono">Teléfono</option>
                <option value="estado">Estado</option>
              </select>
              <input aria-label="Buscar clientes" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar" className="h-9 rounded-lg border border-slate-200 px-3 text-sm" />
              <select aria-label="Filtrar por estado" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm">
                <option value="">Todos los estados</option><option value="ACTIVO">ACTIVO</option><option value="INACTIVO">INACTIVO</option>
              </select>
            </div>
          </div>
          {loading ? (
            <p className="px-5 py-8 text-sm text-slate-500">Cargando clientes…</p>
          ) : visibleCustomers.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">{customers.length ? "No hay clientes que coincidan con los filtros." : "Todavía no hay clientes registrados."}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-left text-sm">
                <thead className="bg-emerald-700 text-xs text-white">
                  <tr>
                    <th className="px-4 py-3 font-semibold">TIPO DOCU.</th>
                    <th className="px-4 py-3 font-semibold">NÚM. DOCUMENTO</th>
                    <th className="px-4 py-3 font-semibold">COMPL.</th>
                    <th className="px-4 py-3 font-semibold">NOMBRE FISCAL</th>
                    <th className="px-4 py-3 font-semibold">CORREO</th>
                    <th className="px-4 py-3 font-semibold">ESTADO</th>
                    <th className="px-4 py-3 font-semibold">ACCIONES</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleCustomers.map((customer) => (
                    <tr key={customer.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">{customer.tipoDocumento}</td>
                      <td className="px-4 py-3">{customer.nitCi}</td>
                      <td className="px-4 py-3">{customer.complemento ?? ""}</td>
                      <td className="px-4 py-3 font-medium text-slate-800">{customer.nombre}</td>
                      <td className="px-4 py-3">{customer.correo ?? ""}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${customer.estado === "ACTIVO" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{customer.estado}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex gap-2">
                          <button type="button" onClick={() => editCustomer(customer)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-white">
                            <Pencil size={13} className="mr-1 inline" /> Editar
                          </button>
                          <button type="button" disabled={updatingId === customer.id} onClick={() => void changeStatus(customer)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-white disabled:opacity-50">
                            {customer.estado === "ACTIVO" ? "Desactivar" : <><RotateCcw size={13} className="mr-1 inline" /> Reactivar</>}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <form onSubmit={addCustomer} className="h-fit space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <UserRoundPlus size={18} className="text-emerald-700" />
            <h2 className="font-semibold text-slate-900">{editingId ? "Editar cliente" : "Nuevo cliente"}</h2>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Nombre o razón social</span>
            <input required minLength={2} maxLength={150} value={name} onChange={(event) => setName(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Tipo de documento</span>
            <select value={documentType} onChange={(event) => setDocumentType(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
              <option value="NIT">NIT</option>
              <option value="CI">Cédula de identidad</option>
              <option value="CEX">Cédula de identidad de extranjero</option>
              <option value="PAS">Pasaporte</option>
              <option value="OD">Otro documento de identidad</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Número de documento</span>
            <input required maxLength={20} value={documentNumber} onChange={(event) => setDocumentNumber(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Complemento (opcional)</span>
            <input maxLength={20} value={complement} onChange={(event) => setComplement(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Correo (opcional)</span>
            <input type="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Teléfono (opcional)</span>
            <input maxLength={40} value={phone} onChange={(event) => setPhone(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" />
          </label>
          <button disabled={saving} className="h-10 w-full rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
            {saving ? "Guardando…" : editingId ? "Guardar cambios" : "Registrar cliente"}
          </button>
          {editingId && <button type="button" onClick={clearForm} className="h-9 w-full rounded-xl border border-slate-200 text-sm font-medium text-slate-600">Cancelar edición</button>}
          <p className="text-xs leading-5 text-slate-500">
            Los datos se guardan para identificar notas de venta. No equivalen a validar el NIT con SIAT.
          </p>
        </form>
      </div>
    </div>
  );
}
