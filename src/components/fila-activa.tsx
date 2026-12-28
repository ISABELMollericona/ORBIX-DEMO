"use client";

import { useEffect } from "react";

// Al tocar una celda se ilumina toda su fila, para no perder de vista el producto al mirar a los lados.
// Hay listas que no son tablas (fichas en celular y tablet, filas sueltas en escritorio): también se iluminan.
const FICHAS = ".gc-card, .ge-card, .ga-card, .gd-card, .gb-card, .gg-card, .gc-sup-card, .customer-card, .users-mobile-card, .gb-cat-row, .ga-return-item, .touch-pos-lines > li, .touch-pos-products > li, .divide-y > div, .divide-y > button, .divide-y > li";

const CSS = `:is(${FICHAS})[data-fila-activa]:not(#_) { background: color-mix(in srgb, var(--orbix-brand) 24%, #fff) !important; outline: 2px solid var(--orbix-brand); outline-offset: -2px; }
[data-fila-activa]:is(${FICHAS}) > button:is(.touch-pos-product, .gb-card-main, .customer-card-main):not(#_) { background: transparent !important; }
table tbody tr[data-fila-activa] > td, table tbody tr[data-fila-activa]:nth-child(n) > td:nth-child(n),
.jexcel > tbody > tr[data-fila-activa] > td:nth-child(n) { background: color-mix(in srgb, var(--orbix-brand) 24%, #fff) !important; color: #0f172a !important; }
table tbody tr[data-fila-activa] > td { box-shadow: inset 0 2px 0 var(--orbix-brand), inset 0 -2px 0 var(--orbix-brand); }`;

export function FilaActiva() {
  useEffect(() => {
    function marcar(event: Event) {
      const target = event.target as HTMLElement | null;
      if (!target?.closest) return;
      // Con las flechas del teclado la selección se mueve sin clic: se sigue a la celda resaltada.
      const celda = event.type === "keyup"
        ? target.closest("td") ?? document.querySelector(".jexcel tbody td.highlight-selected")
        : target.closest("td");
      const fila = celda?.closest("tbody > tr") ?? target.closest(FICHAS);
      if (!fila) return;
      const lista = fila.closest("table") ?? fila.parentElement;
      lista?.querySelectorAll("[data-fila-activa]").forEach((otra) => otra.removeAttribute("data-fila-activa"));
      fila.setAttribute("data-fila-activa", "");
    }
    // Después de que la tabla haya actualizado su propia selección.
    const despues = (event: Event) => { window.setTimeout(() => marcar(event), 0); };
    document.addEventListener("click", despues, true);
    document.addEventListener("keyup", despues, true);
    return () => {
      document.removeEventListener("click", despues, true);
      document.removeEventListener("keyup", despues, true);
    };
  }, []);

  // En cantidades enteras no se puede escribir coma, punto ni signo (antes 2,5 se guardaba como 2 sin avisar).
  useEffect(() => {
    function soloEnteros(event: Event) {
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || input.type !== "number") return;
      const entero = input.step === "1" || (input.step === "" && input.min === "1");
      if (entero && /[.,eE+-]/.test((event as InputEvent).data ?? "")) event.preventDefault();
    }
    document.addEventListener("beforeinput", soloEnteros, true);
    return () => document.removeEventListener("beforeinput", soloEnteros, true);
  }, []);

  return <style>{CSS}</style>;
}
