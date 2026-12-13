"use client";

import { useState } from "react";

// Campo de cantidad para las vistas táctiles: se escribe la cifra en vez de tocar N veces.
// Al tocarlo selecciona todo, puede quedar vacío mientras se escribe y, si se deja vacío
// o con un valor no válido, vuelve a la cantidad anterior.
export function QuantityInput({ value, onCommit, label, decimal = false, live = true, readOnly = false, className }: {
  value: number;
  onCommit: (value: number) => void;
  label: string;
  /** Productos a granel: admite decimales. */
  decimal?: boolean;
  /** false: confirma solo al salir del campo (cuando cada cambio se valida contra el stock). */
  live?: boolean;
  readOnly?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  function commit(text: string) {
    const parsed = Number(text.replace(",", "."));
    const next = decimal ? parsed : Math.trunc(parsed);
    if (Number.isFinite(next) && next > 0 && next !== value) onCommit(next);
  }

  return (
    <input
      type="text"
      inputMode={decimal ? "decimal" : "numeric"}
      enterKeyHint="done"
      autoComplete="off"
      aria-label={label}
      className={className}
      readOnly={readOnly}
      value={draft ?? (value ? String(value) : "")}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => {
        setDraft(event.target.value);
        if (live) commit(event.target.value);
      }}
      onBlur={() => {
        if (!live && draft !== null) commit(draft);
        setDraft(null);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  );
}
