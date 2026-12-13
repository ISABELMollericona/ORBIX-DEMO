"use client";

import { useEffect, type ReactNode } from "react";

type ModalDialogProps = {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  confirmDisabled?: boolean;
  size?: "md" | "lg" | "xl";
  scrollable?: boolean;
  onConfirm?: () => void;
  onClose: () => void;
  children?: ReactNode;
};

export function ModalDialog({
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  destructive = false,
  busy = false,
  confirmDisabled = false,
  size = "md",
  scrollable = false,
  onConfirm,
  onClose,
  children,
}: ModalDialogProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  return (
    <div
      className="orbix-modal-overlay fixed inset-0 z-[70] grid place-items-center bg-slate-950/50 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-dialog-title"
        aria-describedby="modal-dialog-description"
        className={`orbix-modal orbix-modal-scroll w-full ${
          size === "xl" ? "max-w-4xl" : size === "lg" ? "max-w-2xl" : "max-w-md"
        } rounded-2xl bg-white p-5 shadow-2xl ${scrollable ? "max-h-[90vh] overflow-y-auto" : ""}`}
      >
        <h2 id="modal-dialog-title" className="text-lg font-semibold text-slate-950">
          {title}
        </h2>
        <p id="modal-dialog-description" className="mt-2 text-sm leading-6 text-slate-600">
          {description}
        </p>
        {children && <div className="mt-4">{children}</div>}
        {onConfirm && (
          <div className="orbix-modal-actions mt-6 flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              disabled={busy || confirmDisabled}
              onClick={onConfirm}
              className={`h-10 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-50 ${
                destructive ? "bg-rose-700 hover:bg-rose-800" : "bg-emerald-700 hover:bg-emerald-800"
              }`}
            >
              {confirmLabel}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
