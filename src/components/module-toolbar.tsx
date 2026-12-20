"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, MoreHorizontal } from "lucide-react";
import { isPurchaseCurrency, type PurchaseCurrency } from "@/lib/purchase-currency";

type ModuleToolbarLink = { href: string; label: string };
type ModuleToolbarAction = { label: string; onSelect: () => void };

export function ModuleToolbar({
  links,
  actions = [],
  panelVisible,
  onTogglePanel,
  collapsed,
  onToggleCollapse,
  collapseLabel = "formulario",
  currency,
  onCurrencyChange,
  exchangeRate,
  onExchangeRateChange,
}: {
  links: ModuleToolbarLink[];
  actions?: ModuleToolbarAction[];
  panelVisible?: boolean;
  onTogglePanel?: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  collapseLabel?: string;
  currency?: PurchaseCurrency;
  onCurrencyChange?: (value: PurchaseCurrency) => void;
  exchangeRate?: string;
  onExchangeRateChange?: (value: string) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;

    function closeMenu(event: PointerEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }

    document.addEventListener("pointerdown", closeMenu);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeMenu);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);

  return (
    <div className="flex flex-wrap items-center justify-end gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
      {onTogglePanel && typeof panelVisible === "boolean" && (
        <button
          type="button"
          role="switch"
          aria-checked={panelVisible}
          aria-label={panelVisible ? "Ocultar panel" : "Mostrar panel"}
          onClick={onTogglePanel}
          className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs font-medium text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbix-brand)] focus-visible:ring-offset-2"
        >
          <span>{panelVisible ? "Ocultar panel" : "Mostrar panel"}</span>
          <span className={`relative inline-block h-5 w-9 shrink-0 rounded-full ring-1 ring-inset ring-black/10 transition-colors ${panelVisible ? "bg-[var(--orbix-brand)]" : "bg-slate-300"}`}>
            <span className={`absolute left-0.5 top-0.5 size-4 rounded-full bg-white shadow-md ring-1 ring-black/10 transition-transform duration-200 ${panelVisible ? "translate-x-4" : "translate-x-0"}`} />
          </span>
        </button>
      )}

      {currency && onCurrencyChange && (
        <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
          Moneda
          <select
            aria-label="Moneda de compra"
            value={currency}
            onChange={(event) => {
              if (isPurchaseCurrency(event.target.value)) onCurrencyChange(event.target.value);
            }}
            className="h-8 rounded border border-slate-300 bg-white px-2 text-xs text-slate-800"
          >
            <option value="BOB">Bs</option>
            <option value="USD">USD</option>
          </select>
        </label>
      )}

      {exchangeRate !== undefined && onExchangeRateChange && (
        <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
          T.C.
          <input
            aria-label="Tipo de cambio"
            type="number"
            min="0.01"
            max="10000"
            step="0.01"
            required
            value={exchangeRate}
            onChange={(event) => onExchangeRateChange(event.target.value)}
            className="h-8 w-20 rounded border border-slate-300 px-2 text-right text-xs text-slate-800"
          />
        </label>
      )}

      {onToggleCollapse && typeof collapsed === "boolean" && (
        <button
          type="button"
          aria-label={`${collapsed ? "Expandir" : "Colapsar"} ${collapseLabel}`}
          onClick={onToggleCollapse}
          className="inline-flex h-8 items-center gap-1 rounded border border-slate-300 px-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          {collapsed ? "Expandir" : "Colapsar"}
        </button>
      )}

      <div className="relative" ref={menuRef}>
        <button
          type="button"
          aria-label="Opciones"
          data-toolbar-options
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          className="grid size-8 place-items-center rounded text-slate-600 hover:bg-slate-100"
        >
          <MoreHorizontal size={19} />
        </button>
        {menuOpen && (
          <div className="absolute right-0 top-full z-50 mt-1 min-w-48 overflow-hidden rounded-md border border-slate-200 bg-white py-1 shadow-lg">
            {links.map((item) => (
              <Link
                key={`${item.href}:${item.label}`}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="block px-3 py-2 text-xs text-slate-700 hover:bg-slate-50"
              >
                {item.label}
              </Link>
            ))}
            {actions.map((action) => (
              <button
                key={action.label}
                type="button"
                onClick={() => {
                  action.onSelect();
                  setMenuOpen(false);
                }}
                className="block w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
              >
                {action.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
