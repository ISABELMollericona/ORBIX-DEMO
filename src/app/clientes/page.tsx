"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Columns3, Pencil, Plus, RotateCcw } from "lucide-react";
import { ModalDialog } from "@/components/modal-dialog";
import { useRowContextMenu } from "@/components/row-context-menu";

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

type CustomerColumn = {
  id: string;
  title: string;
  width: string;
  value: (customer: Customer) => string;
};

const customerColumns: CustomerColumn[] = [
  { id: "tipoDocumento", title: "TIPO DOCU.", width: "11%", value: (customer) => customer.tipoDocumento },
  { id: "nitCi", title: "NÚM. DOCUMENTO", width: "15%", value: (customer) => customer.nitCi ?? "" },
  { id: "complemento", title: "COMPL.", width: "8%", value: (customer) => customer.complemento ?? "" },
  { id: "nombre", title: "NOMBRE FISCAL", width: "28%", value: (customer) => customer.nombre },
  { id: "correo", title: "CORREO", width: "26%", value: (customer) => customer.correo ?? "" },
  { id: "estado", title: "ESTADO", width: "12%", value: (customer) => customer.estado },
];

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [name, setName] = useState("");
  const [documentType, setDocumentType] = useState("NIT");
  const [documentNumber, setDocumentNumber] = useState("");
  const [complement, setComplement] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [statusTarget, setStatusTarget] = useState<Customer | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [column, setColumn] = useState("");
  const [hiddenColumns, setHiddenColumns] = useState<string[]>([]);
  const [columnsMenuOpen, setColumnsMenuOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const visibleCustomers = customers.filter((customer) => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return true;
    const searchableColumns = column
      ? customerColumns.filter((item) => item.id === column)
      : customerColumns;
    const values = searchableColumns.map((item) => item.value(customer));
    return values.some((value) => value.toLocaleLowerCase().includes(term));
  });
  const selectedCustomer = visibleCustomers.find((customer) => customer.id === selectedId) ?? null;
  const visibleColumns = customerColumns.filter((item) => !hiddenColumns.includes(item.id));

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
    setFormError("");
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
      setFormError(saveError instanceof Error ? saveError.message : "No se pudo guardar el cliente.");
    } finally {
      setSaving(false);
    }
  }

  function editCustomer(customer: Customer) {
    setSelectedId(customer.id);
    setEditingId(customer.id);
    setName(customer.nombre);
    setDocumentType(customer.tipoDocumento);
    setDocumentNumber(customer.nitCi ?? "");
    setComplement(customer.complemento ?? "");
    setEmail(customer.correo ?? "");
    setPhone(customer.telefono ?? "");
    setError("");
    setFormError("");
    setModalOpen(true);
  }

  function clearForm() {
    setEditingId(null);
    setModalOpen(false);
    setFormError("");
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

  const customerContextMenu = useRowContextMenu<Customer>((customer) => [
    {
      label: "Editar cliente",
      icon: <Pencil size={14} />,
      onSelect: () => editCustomer(customer),
    },
    {
      label: customer.estado === "ACTIVO" ? "Desactivar cliente" : "Activar cliente",
      icon: <RotateCcw size={14} />,
      disabled: updatingId !== null,
      onSelect: () => setStatusTarget(customer),
    },
    {
      label: "Nuevo cliente",
      icon: <Plus size={14} />,
      onSelect: () => {
        clearForm();
        setModalOpen(true);
      },
    },
  ]);

  return (
    <div className="customers-screen -mx-4 -my-7 flex h-[calc(100dvh-52px)] min-h-0 flex-1 flex-col gap-2 sm:-mx-7 sm:-my-9">
      <h1 className="sr-only">Clientes</h1>
      {error && <p role="alert" className="shrink-0 border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}

      <section className="flex min-h-0 flex-1 flex-col overflow-hidden border border-slate-300 bg-white">
        <div className="shrink-0 border-b border-slate-200 px-2 py-1.5">
          <label className="mb-1 block text-[9px] font-semibold uppercase tracking-wide text-slate-600">
            Selecciona la columna que deseas buscar
          </label>
          <div className="flex gap-1">
            <select
              aria-label="Columna para buscar"
              value={column}
              onChange={(event) => setColumn(event.target.value)}
              className="h-7 w-[170px] border border-slate-300 bg-white px-2 text-[11px]"
            >
              <option value="">Todas las columnas</option>
              {customerColumns.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
            <input
              aria-label="Buscar clientes"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar"
              className="h-7 min-w-0 flex-1 border border-slate-300 px-2 text-[11px] outline-none focus:border-[var(--orbix-brand)]"
            />
            <div className="relative">
              <button
                type="button"
                aria-label="Mostrar u ocultar columnas"
                aria-expanded={columnsMenuOpen}
                onClick={() => setColumnsMenuOpen((open) => !open)}
                className="grid size-7 place-items-center bg-[var(--orbix-brand)] text-white hover:bg-[var(--orbix-brand-dark)]"
              >
                <Columns3 size={15} />
              </button>
              {columnsMenuOpen && (
                <div className="absolute right-0 top-full z-30 mt-1 w-48 border border-slate-300 bg-white p-2 shadow-lg">
                  {customerColumns.map((item) => {
                    const visible = !hiddenColumns.includes(item.id);
                    return (
                      <label key={item.id} className="flex cursor-pointer items-center gap-2 px-1 py-1 text-[11px] hover:bg-slate-50">
                        <input
                          type="checkbox"
                          checked={visible}
                          disabled={visible && visibleColumns.length === 1}
                          onChange={() => setHiddenColumns((current) => visible
                            ? [...current, item.id]
                            : current.filter((id) => id !== item.id))}
                        />
                        {item.title}
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {loading ? (
          <p className="px-3 py-6 text-xs text-slate-500">Cargando clientes…</p>
        ) : visibleCustomers.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-500">
            {customers.length ? "No hay clientes que coincidan con la búsqueda." : "Todavía no hay clientes registrados."}
          </p>
        ) : (
          <div className="customer-table-scroll min-h-0 flex-1 overflow-auto">
            <table aria-label="Directorio de clientes" className="customer-grid w-full min-w-[690px] table-fixed border-collapse text-[11px]">
              <colgroup>
                {visibleColumns.map((item) => <col key={item.id} style={{ width: item.width }} />)}
              </colgroup>
              <thead className="sticky top-0 z-10 text-[10px] text-white">
                <tr>
                  {visibleColumns.map((item) => (
                    <th key={item.id} className="border border-[var(--orbix-brand-dark)] px-1.5 py-1.5 text-center font-semibold">
                      {item.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleCustomers.map((customer) => (
                  <tr
                    key={customer.id}
                    tabIndex={0}
                    aria-selected={selectedId === customer.id}
                    onClick={() => setSelectedId(customer.id)}
                    onContextMenu={(event) => {
                      setSelectedId(customer.id);
                      customerContextMenu.openContextMenu(event, customer);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelectedId(customer.id);
                      }
                    }}
                    className="customer-row cursor-pointer border-b border-slate-200 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--orbix-brand)]"
                  >
                    {visibleColumns.map((item) => (
                      <td
                        key={item.id}
                        title={item.value(customer)}
                        className="overflow-hidden text-ellipsis whitespace-nowrap border-r border-slate-200 px-1.5 py-1 text-center last:border-r-0"
                      >
                        {item.value(customer)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-1 border-t border-slate-200 bg-slate-50 px-2 py-1.5">
          <button type="button" onClick={() => { clearForm(); setModalOpen(true); }} className="inline-flex h-8 items-center gap-1.5 bg-[var(--orbix-brand)] px-3 text-xs font-semibold text-white hover:bg-[var(--orbix-brand-dark)]">
            <Plus size={14} /> Agregar nuevo
          </button>
          <button type="button" disabled={!selectedCustomer} onClick={() => selectedCustomer && editCustomer(selectedCustomer)} className="inline-flex h-8 items-center gap-1.5 border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50">
            <Pencil size={13} /> Editar
          </button>
          <button type="button" disabled={!selectedCustomer || updatingId !== null} onClick={() => selectedCustomer && void changeStatus(selectedCustomer)} className="inline-flex h-8 items-center gap-1.5 border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50">
            <RotateCcw size={13} /> {selectedCustomer?.estado === "ACTIVO" ? "Desactivar" : "Activar"}
          </button>
        </div>
      </section>

      {customerContextMenu.contextMenu}
      {statusTarget && (
        <ModalDialog
          title={statusTarget.estado === "ACTIVO" ? "Desactivar cliente" : "Activar cliente"}
          description={`¿Estás seguro de ${statusTarget.estado === "ACTIVO" ? "desactivar" : "activar"} a ${statusTarget.nombre}?`}
          confirmLabel={statusTarget.estado === "ACTIVO" ? "Desactivar" : "Activar"}
          destructive={statusTarget.estado === "ACTIVO"}
          busy={updatingId === statusTarget.id}
          onClose={() => setStatusTarget(null)}
          onConfirm={() => {
            const customer = statusTarget;
            setStatusTarget(null);
            void changeStatus(customer);
          }}
        />
      )}
      {modalOpen && (
        <ModalDialog
          title={editingId ? "Editar cliente" : "Nuevo cliente"}
          description="Completa los datos de identificación del cliente."
          confirmLabel={saving ? "Guardando…" : editingId ? "Guardar cambios" : "Registrar cliente"}
          size="lg"
          scrollable
          busy={saving}
          onClose={clearForm}
          onConfirm={() => formRef.current?.requestSubmit()}
        >
          <form ref={formRef} onSubmit={addCustomer} className="grid gap-4 sm:grid-cols-2">
            {formError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 sm:col-span-2">{formError}</p>}
            <label className="block sm:col-span-2">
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
            <p className="text-xs leading-5 text-slate-500 sm:col-span-2">
              Los datos se guardan para identificar notas de venta. No equivalen a validar el NIT con SIAT.
            </p>
          </form>
        </ModalDialog>
      )}
    </div>
  );
}
