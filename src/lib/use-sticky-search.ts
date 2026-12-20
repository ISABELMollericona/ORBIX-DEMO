import { useEffect, type RefObject } from "react";

const searchSelector = 'input[type="search"], input[placeholder^="Buscar" i]';
const barClass = "orbix-sticky-search";
const clipClass = "orbix-sticky-clip";
const floatClass = "orbix-float-search";
/** Alto máximo de una barra de búsqueda con sus filtros. */
const maxBarHeight = 200;

/** Lo que delata que el bloque ya es la pantalla entera (aunque sea baja porque la lista está vacía). */
const notPartOfBar = '.orbix-modal-overlay, [aria-modal="true"], table, ul';

/** El bloque que acompaña al buscador: se sube hasta que el padre ya contiene también la lista. */
function findBar(input: HTMLElement, main: HTMLElement): HTMLElement | null {
  let bar: HTMLElement = input;
  while (
    bar.parentElement &&
    bar.parentElement !== main &&
    bar.parentElement.offsetHeight <= maxBarHeight &&
    !bar.parentElement.querySelector(notPartOfBar)
  ) {
    bar = bar.parentElement;
  }
  return bar === input ? input.parentElement : bar;
}

function pin(main: HTMLElement) {
  const offset = -parseFloat(getComputedStyle(main).paddingTop || "0");
  // Las listas llegan después que los filtros: cada vez se vuelve a decidir desde cero.
  for (const node of main.querySelectorAll<HTMLElement>(`.${barClass}`)) node.classList.remove(barClass);
  const end = main.lastElementChild?.getBoundingClientRect().bottom ?? 0;
  for (const input of main.querySelectorAll<HTMLInputElement>(searchSelector)) {
    if (!input.offsetParent || input.classList.contains(floatClass) || input.closest(`.orbix-modal-overlay, .${barClass}`)) continue;
    delete input.dataset.floatSearch;
    const bar = findBar(input, main);
    if (!bar || bar === main) continue;
    // Si el bloque es muy alto, o la lista está fuera de su caja, no puede quedarse pegado
    // durante todo el recorrido: entonces flota solo el buscador (ver floatTall).
    const reach = bar.parentElement?.getBoundingClientRect().bottom ?? 0;
    if (bar.offsetHeight > maxBarHeight || end - reach > 120) {
      input.dataset.floatSearch = "";
      continue;
    }
    // Dentro de un panel con su propio desplazamiento el buscador ya queda quieto o no puede fijarse.
    const clipped: HTMLElement[] = [];
    let scroller = false;
    for (let node = bar.parentElement; node && node !== main; node = node.parentElement) {
      const overflow = getComputedStyle(node).overflowY;
      if (overflow === "hidden") clipped.push(node);
      else if (overflow === "auto" || overflow === "scroll") scroller = true;
    }
    if (scroller) continue;
    // «clip» recorta igual que «hidden», pero deja que la barra se quede arriba.
    for (const node of clipped) node.classList.add(clipClass);
    bar.classList.add(barClass);
    bar.style.top = `${offset}px`;
  }
}

/** Cuando el buscador de un bloque alto se va por arriba, se muestra fijo bajo la barra superior. */
function floatTall(main: HTMLElement) {
  const top = main.getBoundingClientRect().top;
  for (const input of main.querySelectorAll<HTMLInputElement>("input[data-float-search]")) {
    const holder = input.parentElement;
    if (!holder || !holder.offsetParent) continue;
    const gone = holder.getBoundingClientRect().bottom < top + input.offsetHeight;
    if (gone === input.classList.contains(floatClass)) continue;
    // Se reserva su hueco para que la página no salte.
    holder.style.minHeight = gone ? `${holder.offsetHeight}px` : "";
    input.style.top = gone ? `${top + 6}px` : "";
    input.classList.toggle(floatClass, gone);
  }
}

/** En teléfono y tablet, los buscadores de cualquier módulo se quedan arriba al bajar por la lista. */
export function useStickySearch(mainRef: RefObject<HTMLElement | null>, enabled: boolean, pathname: string) {
  useEffect(() => {
    const main = mainRef.current;
    if (!enabled || !main) return;
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => pin(main));
    };
    schedule();
    const onScroll = () => floatTall(main);
    main.addEventListener("scroll", onScroll, { passive: true });
    const observer = new MutationObserver(schedule);
    observer.observe(main, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      main.removeEventListener("scroll", onScroll);
      for (const input of main.querySelectorAll<HTMLInputElement>("input[data-float-search]")) {
        input.classList.remove(floatClass);
        input.style.top = "";
        if (input.parentElement) input.parentElement.style.minHeight = "";
        delete input.dataset.floatSearch;
      }
      for (const node of main.querySelectorAll<HTMLElement>(`.${barClass}`)) {
        node.classList.remove(barClass);
        node.style.top = "";
      }
      for (const node of main.querySelectorAll(`.${clipClass}`)) node.classList.remove(clipClass);
    };
  }, [mainRef, enabled, pathname]);
}
