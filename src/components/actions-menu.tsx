"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Menu } from "lucide-react";

export type MenuItem = {
  label: string;
  icon?: ReactNode;
  hint?: string;
  onSelect?: () => void;
  children?: Array<{ label: string; icon?: ReactNode; onSelect: () => void }>;
};

const itemClass = "flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50";

/** Menú ☰ con submenús, como el de las pantallas de CHAVIX. */
export function ActionsMenu({ items, label }: { items: MenuItem[]; label: string }) {
  const [open, setOpen] = useState(false);
  const [submenu, setSubmenu] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function close(event: Event) {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  function run(action: () => void) {
    setOpen(false);
    action();
  }

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => { setOpen(!open); setSubmenu(""); }}
        className="flex h-[31px] items-center rounded-lg bg-[var(--orbix-brand)] px-2.5 text-white hover:opacity-90"
      >
        <Menu size={17} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-64 rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
          {items.map((item) => (
            <div key={item.label} className="relative" onMouseEnter={() => setSubmenu(item.children ? item.label : "")}>
              <button
                type="button"
                role="menuitem"
                aria-haspopup={item.children ? "menu" : undefined}
                onClick={() => item.children ? setSubmenu(item.label) : run(() => item.onSelect?.())}
                className={itemClass}
              >
                {item.icon}
                <span className="flex-1">{item.label}</span>
                {item.hint && <span className="text-[11px] text-slate-400">{item.hint}</span>}
                {item.children && <ChevronRight size={13} className="text-slate-400" />}
              </button>
              {item.children && submenu === item.label && (
                <div role="menu" className="absolute right-full top-0 min-w-40 rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
                  {item.children.map((child) => (
                    <button key={child.label} type="button" role="menuitem" onClick={() => run(child.onSelect)} className={itemClass}>
                      {child.icon}
                      {child.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
