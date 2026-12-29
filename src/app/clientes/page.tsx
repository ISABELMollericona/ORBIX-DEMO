"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Columns3, Database, FileSpreadsheet, Menu, MoreVertical, Pencil, Plus, RefreshCw, RotateCcw, X } from "lucide-react";
import { ModalDialog } from "@/components/modal-dialog";
import { useRowContextMenu } from "@/components/row-context-menu";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { CustomerImportDialog } from "./import-dialog";
import { BotonesExportar } from "@/components/exportar";

const draftKey = "orbix_cliente_nuevo";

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
  const touchLayout = useTouchLayout();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [name, setName] = useState("");
  const [documentType, setDocumentType] = useState("NIT");
  const [documentNumber, setDocumentNumber] = useState("");
  const [complement, setComplement] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState("ACTIVO");
  const [notice, setNotice] = useState("");
  const [draftRestored, setDraftRestored] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [importSource, setImportSource] = useState<"excel" | "bd" | null>(null);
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
  const [loadedUrl, setLoadedUrl] = useState("");
  const [hiddenColumns, setHiddenColumns] = useState<string[]>([]);
  const [columnsMenuOpen, setColumnsMenuOpen] = useState(false);

  const matchesSearch = (customer: Customer) => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return true;
    const searchableColumns = column && touchLayout !== "mobile"
      ? customerColumns.filter((item) => item.id === column)
      : customerColumns;
    const values = searchableColumns.map((item) => item.value(customer));
    return values.some((value) => value.toLocaleLowerCase().includes(term));
  };
  const visibleCustomers = customers.filter(matchesSearch);
  const visibleColumns = customerColumns.filter((item) => !hiddenColumns.includes(item.id));
  // El buscador consulta en la base, para encontrar también a los clientes antiguos.
  const term = search.trim();
  const searchColumn = touchLayout === "mobile" ? "" : column;
  const listUrl = `/api/clientes?${new URLSearchParams({ includeInactive: "1", ...(term ? { q: term, column: searchColumn } : {}) })}`;
  const searching = loadedUrl !== listUrl;

  async function exportReport() {
    const response = await fetch("/api/clientes?includeInactive=1&exportar=1", { cache: "no-store" });
    const result = (await response.json()) as { error?: string; customers?: Customer[] };
    if (!response.ok) throw new Error(result.error || "No se pudieron cargar clientes.");
    const rows = (result.customers ?? []).filter(matchesSearch);
    return {
      title: "Clientes",
      tables: [{ headers: visibleColumns.map((item) => item.title), rows: rows.map((customer) => visibleColumns.map((item) => item.value(customer))) }],
      summary: [["Clientes", String(rows.length)], ...(search.trim() ? [["Búsqueda", search.trim()] as [string, string]] : [])] as [string, string][],
    };
  }

  async function loadCustomers() {
    const response = await fetch(listUrl, { cache: "no-store" });
    const result = (await response.json()) as { error?: string; customers?: Customer[] };
    if (!response.ok) throw new Error(result.error || "No se pudieron cargar clientes.");
    setCustomers(result.customers ?? []);
  }

  useEffect(() => {
    let active = true;
    // Se espera un momento a que se termine de escribir.
    const timer = window.setTimeout(() => {
      void fetch(listUrl, { cache: "no-store" })
        .then(async (response) => {
          const result = (await response.json()) as { error?: string; customers?: Customer[] };
          if (!response.ok) throw new Error(result.error || "No se pudieron cargar clientes.");
          if (active) {
            setCustomers(result.customers ?? []);
            setError("");
          }
        })
        .catch((loadError: unknown) => {
          // La lista anterior queda en pantalla y el buscador la sigue filtrando.
          if (active) setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar clientes.");
        })
        .finally(() => {
          if (!active) return;
          setLoadedUrl(listUrl);
          setLoading(false);
        });
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [listUrl]);

  useEffect(() => {
    if (!modalOpen || editingId !== null) return;
    if (!documentNumber && !name) return;
    localStorage.setItem(draftKey, JSON.stringify({ documentType, documentNumber, complement, name, phone, email, ts: Date.now() }));
  }, [modalOpen, editingId, documentType, documentNumber, complement, name, phone, email]);

  function openNew() {
    clearForm();
    try {
      const draft = JSON.parse(localStorage.getItem(draftKey) ?? "null") as Record<string, string> & { ts?: number } | null;
      if (draft?.ts && Date.now() - draft.ts < 7 * 24 * 3_600_000) {
        setDocumentType(draft.documentType || "NIT");
        setDocumentNumber(draft.documentNumber ?? "");
        setComplement(draft.complement ?? "");
        setName(draft.name ?? "");
        setPhone(draft.phone ?? "");
        setEmail(draft.email ?? "");
        setDraftRestored(Boolean(draft.name || draft.documentNumber));
      }
    } catch {
      localStorage.removeItem(draftKey);
    }
    setModalOpen(true);
  }

  async function refresh() {
    setMenuOpen(false);
    setError("");
    try {
      await loadCustomers();
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar clientes.");
    }
  }

  async function addCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    setNotice("");
    if (!documentNumber.trim()) {
      setFormError("El número de documento es obligatorio");
      return;
    }
    if (!name.trim()) {
      setFormError("El nombre es obligatorio");
      return;
    }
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
          estado: status,
        }),
      });
      const result = (await response.json()) as { error?: string; message?: string; offline?: boolean };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar el cliente.");
      if (!editingId) localStorage.removeItem(draftKey);
      // Sin internet la lista no se puede volver a pedir.
      if (!result.offline) await loadCustomers();
      clearForm();
      setNotice(result.message ?? "");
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
    setStatus(customer.estado);
    setDraftRestored(false);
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
    setStatus("ACTIVO");
    setDraftRestored(false);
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
      const result = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo actualizar el cliente.");
      await loadCustomers();
      if (editingId === customer.id) clearForm();
      setNotice(result.message ?? "");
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
      onSelect: openNew,
    },
  ]);

  const selectedCustomer = visibleCustomers.find((customer) => customer.id === selectedId) ?? null;

  return (
    <div className="customers-screen -mx-4 -my-7 flex h-[calc(100dvh-52px)] min-h-0 flex-1 flex-col gap-2 sm:-mx-7 sm:-my-9">
      <h1 className="sr-only">Clientes</h1>
      {error && <p role="alert" className="shrink-0 border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
      {notice && <p role="status" className="shrink-0 border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{notice}</p>}

      <section className="flex min-h-0 flex-1 flex-col overflow-hidden border border-slate-300 bg-white">
        <div className="shrink-0 border-b border-slate-200 px-2 py-1.5">
          {touchLayout !== "mobile" && (
            <label className="mb-1 block text-[9px] font-semibold uppercase tracking-wide text-slate-600">
              Selecciona la columna que deseas buscar
            </label>
          )}
          <div className="customers-search flex gap-1">
            {touchLayout !== "mobile" && (
              <select
                aria-label="Columna para buscar"
                value={column}
                onChange={(event) => setColumn(event.target.value)}
                className="h-7 w-[170px] border border-slate-300 bg-white px-2 text-[11px]"
              >
                <option value="">Todas las columnas</option>
                {customerColumns.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select>
            )}
            <input
              aria-label="Buscar clientes"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar"
              className="customers-search-input h-7 min-w-0 flex-1 border border-slate-300 px-2 text-[11px] outline-none focus:border-[var(--orbix-brand)]"
            />
            <BotonesExportar className="[&>button]:h-7 [&>button]:px-2 [&>button]:text-[11px]" disabled={loading} informe={exportReport} />
            <div className="customers-columns-menu relative">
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
            <div className="relative">
              <button type="button" title="Opciones" aria-label="Opciones" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)} className="grid size-7 place-items-center bg-[var(--orbix-brand)] text-white hover:bg-[var(--orbix-brand-dark)]">
                <Menu size={15} />
              </button>
              {menuOpen && (
                <div role="menu" className="absolute right-0 top-full z-30 mt-1 w-56 border border-slate-300 bg-white py-1 text-[11px] shadow-lg">
                  <p className="px-3 py-1 font-semibold text-slate-500">Importar</p>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setImportSource("excel"); }} className="flex w-full items-center gap-2 px-5 py-1.5 text-left hover:bg-slate-50">
                    <FileSpreadsheet size={13} /> Excel
                  </button>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setImportSource("bd"); }} className="flex w-full items-center gap-2 px-5 py-1.5 text-left hover:bg-slate-50">
                    <Database size={13} /> Base de Datos
                  </button>
                  <button type="button" role="menuitem" onClick={() => void refresh()} className="flex w-full items-center gap-2 border-t border-slate-100 px-3 py-1.5 text-left hover:bg-slate-50">
                    <RefreshCw size={13} /> Actualizar <span className="ml-auto text-slate-400">F5</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {!loading && customers.length === 500 && (
          <p role="status" className="shrink-0 px-3 py-1 text-[11px] text-amber-700">
            {term ? "Hay 500 o más coincidencias; escribe algo más para afinar." : "Se muestran los últimos 500 clientes. El buscador busca en todos."}
          </p>
        )}

        {loading ? (
          <p className="px-3 py-6 text-xs text-slate-500">Cargando clientes…</p>
        ) : visibleCustomers.length === 0 ? (
          <p className="min-h-0 flex-1 px-3 py-6 text-center text-xs text-slate-500" onContextMenu={(event) => { event.preventDefault(); openNew(); }}>
            {searching ? "Buscando…" : term || customers.length ? "No hay clientes que coincidan con la búsqueda." : "Todavía no hay clientes registrados."}
          </p>
        ) : touchLayout === "mobile" ? (
          <ul className="customer-cards" aria-label="Directorio de clientes">
            {visibleCustomers.map((customer) => (
              <li key={customer.id} className="customer-card">
                <button type="button" className="customer-card-main" onClick={() => editCustomer(customer)}>
                  <strong>{customer.nombre}</strong>
                  <span>{customer.tipoDocumento} {customer.nitCi}{customer.complemento ? `-${customer.complemento}` : ""}</span>
                  {customer.telefono && <span>{customer.telefono}</span>}
                  {customer.correo && <span>{customer.correo}</span>}
                  <em data-status={customer.estado}>{customer.estado}</em>
                </button>
                <button
                  type="button"
                  className="customer-card-more"
                  aria-label={`Acciones de ${customer.nombre}`}
                  onClick={(event) => customerContextMenu.openContextMenu(event, customer)}
                >
                  <MoreVertical size={20} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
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
                    onDoubleClick={() => editCustomer(customer)}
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

      </section>

      {touchLayout === "tablet" && (
        <div className="customers-tablet-actions">
          <button type="button" data-primary="true" onClick={openNew}><Plus size={16} /> Nuevo cliente</button>
          <button type="button" disabled={!selectedCustomer} onClick={() => selectedCustomer && editCustomer(selectedCustomer)}><Pencil size={16} /> Editar</button>
          <button type="button" disabled={!selectedCustomer || updatingId !== null} onClick={() => setStatusTarget(selectedCustomer)}><RotateCcw size={16} /> Activar / Desactivar</button>
        </div>
      )}
      {touchLayout === "mobile" && (
        <button type="button" className="orbix-fab" onClick={openNew}><Plus size={20} aria-hidden="true" /> Nuevo cliente</button>
      )}

      {customerContextMenu.contextMenu}
      {statusTarget && (
        <ModalDialog
          title={statusTarget.estado === "ACTIVO" ? "Desactivar cliente" : "Activar cliente"}
          description={`¿Está seguro de ${statusTarget.estado === "ACTIVO" ? "desactivar" : "activar"} al cliente "${statusTarget.nombre}"?`}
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
      {importSource && (
        <CustomerImportDialog source={importSource} onClose={() => setImportSource(null)} onImported={() => void refresh()} />
      )}
      {modalOpen && (
        <div className="orbix-modal-overlay fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-3" role="dialog" aria-modal="true" aria-labelledby="customer-title">
          <form onSubmit={addCustomer} noValidate className="orbix-modal orbix-modal-scroll max-h-[92vh] w-full max-w-lg overflow-auto rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[var(--orbix-brand)] px-4 py-2.5 text-white">
              <h2 id="customer-title" className="text-sm font-semibold uppercase">{editingId ? "Editar Cliente" : "Nuevo Cliente"}</h2>
              <button type="button" aria-label="Cerrar" onClick={clearForm} className="grid size-7 place-items-center rounded hover:bg-white/15"><X size={16} /></button>
            </div>
            <div className="grid gap-3 p-4 sm:grid-cols-2">
              {formError && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 sm:col-span-2">{formError}</p>}
              {draftRestored && <p role="status" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 sm:col-span-2">Se restauró el borrador del formulario.</p>}
              <label className="block text-xs font-medium text-slate-600">
                Tipo Documento *
                <select value={documentType} onChange={(event) => setDocumentType(event.target.value)} className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm">
                  <option value="NIT">NIT</option>
                  <option value="CI">CI</option>
                  <option value="CEX">CEX</option>
                  <option value="PAS">PAS</option>
                  {documentType === "OD" && <option value="OD">OD</option>}
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Número Documento *
                <input maxLength={20} placeholder="Ej: 12345678" value={documentNumber} onChange={(event) => setDocumentNumber(event.target.value)} className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm uppercase placeholder:normal-case" />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Complemento
                <input maxLength={20} placeholder="Ej: 1E" value={complement} onChange={(event) => setComplement(event.target.value)} className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm" />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Estado
                <select value={status} onChange={(event) => setStatus(event.target.value)} className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm">
                  <option value="ACTIVO">ACTIVO</option>
                  <option value="INACTIVO">INACTIVO</option>
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-600 sm:col-span-2">
                Nombre / Razón Social *
                <input maxLength={150} placeholder="Nombre completo o razón social" value={name} onChange={(event) => setName(event.target.value)} className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm uppercase placeholder:normal-case" />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Teléfono
                <input maxLength={40} placeholder="Ej: 70012345" value={phone} onChange={(event) => setPhone(event.target.value)} className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm" />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Correo
                <input maxLength={254} placeholder="Ej: correo@email.com" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm" />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">
              <button type="button" onClick={clearForm} className="h-9 rounded-md border border-slate-300 px-4 text-xs font-semibold text-slate-700">Cancelar</button>
              <button type="submit" disabled={saving} className="h-9 rounded-md bg-[var(--orbix-brand)] px-4 text-xs font-semibold text-white disabled:opacity-50">{saving ? "Guardando…" : "Guardar"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
