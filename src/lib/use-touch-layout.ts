import { useSyncExternalStore } from "react";

// Mismas condiciones que src/app/responsive.css: ancho menor a 1024px Y pantalla táctil.
// Con ratón (computadora y .exe) el resultado siempre es "desktop".
const mobileQuery = "(max-width: 767.98px) and (pointer: coarse)";
const tabletQuery = "(min-width: 768px) and (max-width: 1023.98px) and (pointer: coarse)";

export type TouchLayout = "desktop" | "tablet" | "mobile";

export function currentTouchLayout(): TouchLayout {
  if (window.matchMedia(mobileQuery).matches) return "mobile";
  return window.matchMedia(tabletQuery).matches ? "tablet" : "desktop";
}

function subscribe(onChange: () => void) {
  const lists = [mobileQuery, tabletQuery].map((query) => window.matchMedia(query));
  lists.forEach((list) => list.addEventListener("change", onChange));
  return () => lists.forEach((list) => list.removeEventListener("change", onChange));
}

/** En el servidor y durante la hidratación es "desktop", así el HTML inicial no cambia. */
export function useTouchLayout() {
  return useSyncExternalStore(subscribe, currentTouchLayout, (): TouchLayout => "desktop");
}
