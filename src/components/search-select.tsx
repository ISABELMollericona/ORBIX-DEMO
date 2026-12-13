"use client";

import { useState } from "react";

export type SelectOption = { value: string; label: string };

/** Lista con buscador, como los combos del formulario de producto de CHAVIX. */
export function SearchSelect({
  value,
  options,
  onChange,
  label,
  placeholder = "Buscar...",
  invalid = false,
}: {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = options.find((option) => option.value === value)?.label ?? "";
  const term = query.trim().toLocaleLowerCase("es");
  const matches = options.filter((option) => option.label.toLocaleLowerCase("es").includes(term)).slice(0, 200);

  function choose(next: string) {
    onChange(next);
    setOpen(false);
  }

  return (
    <div className="relative min-w-0 flex-1">
      <input
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={`${label}-opciones`}
        autoComplete="off"
        value={open ? query : selected}
        placeholder={open && selected ? selected : placeholder}
        onFocus={() => { setQuery(""); setOpen(true); }}
        onBlur={() => setOpen(false)}
        onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) { event.stopPropagation(); setOpen(false); }
          if (event.key === "Enter") {
            event.preventDefault();
            if (open && term && matches[0]) choose(matches[0].value);
          }
        }}
        className={`h-10 w-full rounded-lg border bg-white px-3 text-sm outline-none focus:border-[var(--orbix-brand)] ${invalid ? "border-red-600" : "border-slate-300"}`}
      />
      {open && (
        <ul id={`${label}-opciones`} role="listbox" className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
          {value && !term && (
            <li role="option" aria-selected={false} onMouseDown={(event) => { event.preventDefault(); choose(""); }} className="cursor-pointer px-3 py-1.5 text-sm text-slate-400 hover:bg-slate-50">
              Seleccione...
            </li>
          )}
          {matches.map((option) => (
            <li
              key={option.value}
              role="option"
              aria-selected={option.value === value}
              onMouseDown={(event) => { event.preventDefault(); choose(option.value); }}
              className={`cursor-pointer px-3 py-1.5 text-sm uppercase hover:bg-slate-100 ${option.value === value ? "bg-[var(--orbix-brand-soft)]" : ""}`}
            >
              {option.label}
            </li>
          ))}
          {!matches.length && <li className="px-3 py-1.5 text-sm text-slate-400">Sin resultados</li>}
        </ul>
      )}
    </div>
  );
}
