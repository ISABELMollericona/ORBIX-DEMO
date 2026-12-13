"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { currentTouchLayout } from "@/lib/use-touch-layout";

export type RowContextMenuAction = {
  label: string;
  onSelect?: () => void;
  disabled?: boolean;
  destructive?: boolean;
  title?: string;
  icon?: ReactNode;
};

type MenuState = {
  left: number;
  top: number;
  actions: RowContextMenuAction[];
  sheet: boolean;
};

export function useRowContextMenu<Row>(
  getActions: (row: Row) => RowContextMenuAction[],
) {
  const [menu, setMenu] = useState<MenuState | null>(null);

  function openContextMenu(event: MouseEvent<HTMLElement>, row: Row) {
    const actions = getActions(row);
    if (!actions.length) return;

    event.preventDefault();
    event.stopPropagation();
    const menuHeight = Math.min(actions.length * 38 + 8, window.innerHeight * 0.7);
    setMenu({
      left: Math.max(8, Math.min(event.clientX, window.innerWidth - 232)),
      top: Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8)),
      actions,
      sheet: currentTouchLayout() === "mobile",
    });
  }

  function closeContextMenu() {
    setMenu(null);
  }

  useEffect(() => {
    if (!menu) return;
    function close() {
      setMenu(null);
    }
    function closeOnKey(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("click", close);
    document.addEventListener("scroll", close, true);
    document.addEventListener("keydown", closeOnKey);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("scroll", close, true);
      document.removeEventListener("keydown", closeOnKey);
      window.removeEventListener("resize", close);
    };
  }, [menu]);

  const contextMenu = menu ? (
    <>
    {/* En el celular el menú es una hoja inferior; el fondo evita tocar lo de atrás. */}
    {menu.sheet && <div className="orbix-row-menu-backdrop" aria-hidden="true" />}
    <div
      role="menu"
      aria-label="Acciones de la fila"
      onClick={(event) => event.stopPropagation()}
      className="orbix-row-menu fixed z-[80] max-h-[70vh] w-56 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl"
      style={{ left: menu.left, top: menu.top }}
    >
      {menu.actions.map((action) => (
        <button
          key={action.label}
          type="button"
          role="menuitem"
          disabled={action.disabled || !action.onSelect}
          title={action.title}
          onClick={() => {
            setMenu(null);
            action.onSelect?.();
          }}
          className={`flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium disabled:cursor-not-allowed disabled:opacity-45 ${
            action.destructive
              ? "text-rose-700 hover:bg-rose-50"
              : "text-slate-700 hover:bg-slate-100"
          }`}
        >
          {action.icon}
          {action.label}
        </button>
      ))}
    </div>
    </>
  ) : null;

  return { openContextMenu, closeContextMenu, contextMenu };
}
