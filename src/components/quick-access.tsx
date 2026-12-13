"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  ArrowDownRight,
  Banknote,
  BarChart3,
  Boxes,
  ClipboardList,
  FileText,
  Package,
  ReceiptText,
  ShoppingCart,
  SlidersHorizontal,
  Truck,
  UserPlus,
  Warehouse,
} from "lucide-react";
import { useTouchLayout } from "@/lib/use-touch-layout";

// Computadora y .exe: la lista de siempre.
const desktopShortcuts = [
  { href: "/ventas", label: "Nueva Venta", icon: ReceiptText },
  { href: "/clientes", label: "Clientes", icon: UserPlus },
  { href: "/reportes", label: "Informes", icon: BarChart3 },
  { href: "/compras/registro", label: "Reg. Compra", icon: ShoppingCart },
  { href: "/productos", label: "Productos", icon: Package },
  { href: "/reportes/ventas", label: "Reportes", icon: BarChart3 },
  { href: "/inventario/ingresos", label: "Inventario", icon: Warehouse },
];

// Teléfono y tablet: el usuario elige entre estas opciones.
const touchOptions = [
  { href: "/ventas", label: "Ventas", icon: ReceiptText },
  { href: "/productos", label: "Productos", icon: Package },
  { href: "/compras", label: "Compras", icon: ShoppingCart },
  { href: "/clientes", label: "Clientes", icon: UserPlus },
  { href: "/caja", label: "Caja", icon: Banknote },
  { href: "/cotizaciones", label: "Cotizaciones", icon: FileText },
  { href: "/facturas/historial", label: "Historial", icon: ClipboardList },
  { href: "/proveedores", label: "Proveedores", icon: Truck },
  { href: "/inventario", label: "Inventario", icon: Boxes },
  { href: "/inventario/ingresos", label: "Ingresos", icon: Warehouse },
  { href: "/reportes", label: "Informes", icon: BarChart3 },
  { href: "/reportes/ventas", label: "Reporte de ventas", icon: BarChart3 },
];

const defaultHrefs = ["/ventas", "/productos", "/compras"];
const storageKey = "orbix-quick-access";
const changeEvent = "orbix:quick-access";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(changeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(changeEvent, onChange);
  };
}

const getSnapshot = () => window.localStorage.getItem(storageKey) ?? "";

function parseSelection(saved: string): string[] {
  try {
    const value: unknown = JSON.parse(saved);
    if (Array.isArray(value)) return value.filter((href): href is string => typeof href === "string");
  } catch {
    // Sin elección guardada (o dañada): se usan los accesos por defecto.
  }
  return defaultHrefs;
}

export function QuickAccess() {
  const touch = useTouchLayout() !== "desktop";
  const saved = useSyncExternalStore(subscribe, getSnapshot, () => "");
  const selected = useMemo(() => parseSelection(saved), [saved]);
  const [editing, setEditing] = useState(false);
  const shortcuts = touch ? touchOptions.filter(({ href }) => selected.includes(href)) : desktopShortcuts;

  function toggle(href: string) {
    const next = selected.includes(href) ? selected.filter((item) => item !== href) : [...selected, href];
    window.localStorage.setItem(storageKey, JSON.stringify(next));
    window.dispatchEvent(new Event(changeEvent));
  }

  return (
    <section>
      <div className="dashboard-shortcuts-heading mb-4 flex items-center gap-2">
        <ArrowDownRight size={18} className="text-[var(--orbix-brand)]" />
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-900">Accesos rápidos</h2>
        {touch && (
          <button type="button" className="orbix-quick-edit" aria-expanded={editing} onClick={() => setEditing((value) => !value)}>
            <SlidersHorizontal size={14} aria-hidden="true" />
            {editing ? "Listo" : "Elegir"}
          </button>
        )}
      </div>
      {touch && editing && (
        <fieldset className="orbix-quick-options">
          <legend>Marca los accesos que quieres ver en este equipo</legend>
          {touchOptions.map(({ href, label }) => (
            <label key={href}>
              <input type="checkbox" checked={selected.includes(href)} onChange={() => toggle(href)} />
              {label}
            </label>
          ))}
        </fieldset>
      )}
      <div className="dashboard-shortcuts grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
        {shortcuts.map(({ href, label, icon: Icon }) => (
          <Link
            key={href + label}
            href={href}
            className={`dashboard-shortcut group flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-700 shadow-sm transition hover:-translate-y-0.5 hover:border-[var(--orbix-brand)] hover:text-[var(--orbix-brand)]${href === "/ventas" ? " dashboard-shortcut-primary" : ""}`}
          >
            <Icon size={16} />
            {label}
          </Link>
        ))}
      </div>
    </section>
  );
}
