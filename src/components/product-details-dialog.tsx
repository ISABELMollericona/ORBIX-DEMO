"use client";

import { ModalDialog } from "@/components/modal-dialog";

export type ProductDetailField = {
  label: string;
  value: string;
};

export function ProductDetailsDialog({
  name,
  description = "Información del producto seleccionado.",
  fields,
  onClose,
  children,
}: {
  children?: React.ReactNode;
  name: string;
  description?: string;
  fields: ProductDetailField[];
  onClose: () => void;
}) {
  return (
    <ModalDialog
      title={name}
      description={description}
      size="lg"
      onClose={onClose}
    >
      <dl className="grid gap-3 sm:grid-cols-2">
        {fields.map((field) => (
          <div key={field.label} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              {field.label}
            </dt>
            <dd className="mt-1 break-words text-sm text-slate-800">{field.value || "—"}</dd>
          </div>
        ))}
      </dl>
      {children}
      <div className="mt-3 flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="h-9 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100"
        >
          Cerrar
        </button>
      </div>
    </ModalDialog>
  );
}
