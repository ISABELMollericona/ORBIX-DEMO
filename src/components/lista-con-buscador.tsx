"use client";

import { useEffect } from "react";

// Las listas desplegables largas abren con un buscador: se escribe cualquier parte de la palabra.
// Se apoya en el <select> de siempre (mismo valor, mismos eventos), así sirve para todas las pantallas.
const MINIMO = 8; // las listas cortas (Sí/No, estados) siguen como siempre

const CSS = `.lcb{position:fixed;inset:auto;margin:0;padding:8px;border:1px solid #cbd5e1;border-radius:12px;background:#fff;color:#0f172a;box-shadow:0 18px 45px rgba(15,23,42,.28);overflow:hidden;box-sizing:border-box}
.lcb:popover-open{display:flex;flex-direction:column;gap:8px}
.lcb input{width:100%;box-sizing:border-box;min-height:42px;padding:8px 12px;border:2px solid #94a3b8;border-radius:8px;background:#fff;color:#0f172a;font-size:16px;outline:none}
.lcb input:focus{border-color:#2563eb}
.lcb ul{list-style:none;margin:0;padding:0;overflow-y:auto;overscroll-behavior:contain;flex:1;min-height:0}
.lcb li{padding:9px 12px;border-radius:8px;font-size:14px;cursor:pointer;overflow-wrap:anywhere}
.lcb li[aria-selected="true"]{font-weight:700;background:#eef2f7}
.lcb li.activa{background:#1d4ed8;color:#fff}
.lcb li.vacio{cursor:default;color:#64748b}
.lcb mark{background:#fde68a;color:#0f172a;padding:0}
@media (pointer:coarse){.lcb li{padding:13px 12px;font-size:15px}}`;

// Sin mayúsculas ni tildes, letra por letra para que las posiciones coincidan con el texto original.
const plano = (texto: string) => Array.from(texto, (c) => c.normalize("NFD")[0].toLowerCase()).join("");

function sirve(el: EventTarget | null): el is HTMLSelectElement {
  return el instanceof HTMLSelectElement && !el.disabled && !el.multiple && el.size <= 1
    && el.options.length >= MINIMO && !el.hasAttribute("data-nativo");
}

export function ListaConBuscador() {
  useEffect(() => {
    let cerrar: ((volver?: boolean) => void) | null = null;

    function abrir(select: HTMLSelectElement, inicial = "") {
      cerrar?.(false);
      const caja = document.createElement("div");
      caja.className = "lcb";
      caja.setAttribute("popover", "manual");
      const buscador = document.createElement("input");
      buscador.type = "search";
      buscador.placeholder = "Escribe para buscar…";
      buscador.setAttribute("aria-label", "Buscar en la lista");
      buscador.autocomplete = "off";
      buscador.value = inicial;
      const lista = document.createElement("ul");
      lista.setAttribute("role", "listbox");
      caja.append(buscador, lista);
      // Dentro del modal, si lo hay: así el modal no le quita el foco ni se cierra al elegir.
      (select.closest("dialog, [role=dialog], .modal, [class*=modal]") ?? document.body).append(caja);
      caja.showPopover();

      let visibles: HTMLOptionElement[] = [];
      let activa = 0;

      function ubicar() {
        const r = select.getBoundingClientRect();
        const alto = window.visualViewport?.height ?? window.innerHeight;
        const ancho = Math.min(Math.max(r.width, 260), window.innerWidth - 16);
        caja.style.width = `${ancho}px`;
        caja.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - ancho - 8))}px`;
        const abajo = alto - r.bottom - 12;
        const arriba = r.top - 12;
        const haciaAbajo = abajo >= 260 || abajo >= arriba;
        caja.style.maxHeight = `${Math.max(180, Math.min(360, haciaAbajo ? abajo : arriba))}px`;
        caja.style.top = haciaAbajo ? `${r.bottom + 4}px` : "auto";
        caja.style.bottom = haciaAbajo ? "auto" : `${window.innerHeight - r.top + 4}px`;
      }

      function marcar(indice: number) {
        activa = Math.max(0, Math.min(indice, visibles.length - 1));
        lista.querySelectorAll("li").forEach((li, i) => li.classList.toggle("activa", i === activa));
        lista.children[activa]?.scrollIntoView({ block: "nearest" });
      }

      function pintar() {
        const palabras = plano(buscador.value).split(/\s+/).filter(Boolean);
        const opciones = Array.from(select.options).filter((o) => !o.hidden && !o.disabled);
        visibles = opciones.filter((o) => palabras.every((p) => plano(o.text).includes(p)));
        // Primero las que empiezan con lo escrito.
        if (palabras.length) visibles.sort((a, b) => Number(!plano(a.text).startsWith(palabras[0])) - Number(!plano(b.text).startsWith(palabras[0])));
        lista.replaceChildren(...visibles.map((opcion, i) => {
          const li = document.createElement("li");
          li.setAttribute("role", "option");
          li.setAttribute("aria-selected", String(opcion.selected));
          const inicio = palabras.length ? plano(opcion.text).indexOf(palabras[0]) : -1;
          if (inicio < 0) li.textContent = opcion.text;
          else {
            const marca = document.createElement("mark");
            const letras = Array.from(opcion.text);
            const fin = inicio + Array.from(palabras[0]).length;
            marca.textContent = letras.slice(inicio, fin).join("");
            li.append(letras.slice(0, inicio).join(""), marca, letras.slice(fin).join(""));
          }
          li.addEventListener("click", () => elegir(i));
          return li;
        }));
        if (!visibles.length) {
          const li = document.createElement("li");
          li.className = "vacio";
          li.textContent = "No hay coincidencias";
          lista.append(li);
        }
        marcar(palabras.length ? 0 : Math.max(0, visibles.findIndex((o) => o.selected)));
      }

      function elegir(indice: number) {
        const opcion = visibles[indice];
        if (!opcion) return;
        if (select.value !== opcion.value) {
          // El "setter" original: así React también se entera del cambio.
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, opcion.value);
          select.dispatchEvent(new Event("input", { bubbles: true }));
          select.dispatchEvent(new Event("change", { bubbles: true }));
        }
        cerrar?.();
      }

      function teclas(e: KeyboardEvent) {
        e.stopPropagation();
        if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); marcar(activa + (e.key === "ArrowDown" ? 1 : -1)); }
        else if (e.key === "Enter") { e.preventDefault(); elegir(activa); }
        else if (e.key === "Escape") { e.preventDefault(); cerrar?.(); }
        else if (e.key === "Tab") cerrar?.();
      }

      const fuera = (e: Event) => { if (!caja.contains(e.target as Node) && e.target !== select) cerrar?.(false); };
      const alMover = (e: Event) => { if (!caja.contains(e.target as Node)) ubicar(); };
      // Los clics de la lista no deben llegar a la pantalla de atrás.
      for (const tipo of ["click", "mousedown", "touchend"]) caja.addEventListener(tipo, (e) => e.stopPropagation());
      buscador.addEventListener("input", (e) => { e.stopPropagation(); pintar(); });
      buscador.addEventListener("change", (e) => e.stopPropagation());
      buscador.addEventListener("keydown", teclas);
      document.addEventListener("pointerdown", fuera, true);
      window.addEventListener("resize", ubicar);
      window.addEventListener("scroll", alMover, true);

      cerrar = (volver = true) => {
        cerrar = null;
        document.removeEventListener("pointerdown", fuera, true);
        window.removeEventListener("resize", ubicar);
        window.removeEventListener("scroll", alMover, true);
        caja.remove();
        if (volver && select.isConnected) select.focus({ preventScroll: true });
      };

      ubicar();
      pintar();
      buscador.focus({ preventScroll: true });
    }

    function alPresionar(e: MouseEvent) {
      if (e.button !== 0 || !sirve(e.target)) return;
      e.preventDefault(); // no abrir la lista del navegador
      abrir(e.target);
    }
    // En celular y tablet se abre al soltar el dedo, solo si no estaba desplazando la pantalla.
    let dedo = { x: 0, y: 0 };
    const alTocar = (e: TouchEvent) => { dedo = { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
    function alSoltar(e: TouchEvent) {
      if (!sirve(e.target)) return;
      const t = e.changedTouches[0];
      if (Math.hypot(t.clientX - dedo.x, t.clientY - dedo.y) > 10) return;
      e.preventDefault();
      abrir(e.target);
    }
    function alTeclear(e: KeyboardEvent) {
      if (!sirve(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const letra = e.key.length === 1 && e.key !== " ";
      if (!letra && !["Enter", " ", "ArrowDown", "ArrowUp"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      abrir(e.target, letra ? e.key : "");
    }

    document.addEventListener("mousedown", alPresionar, true);
    document.addEventListener("touchstart", alTocar, { capture: true, passive: true });
    document.addEventListener("touchend", alSoltar, { capture: true, passive: false });
    document.addEventListener("keydown", alTeclear, true);
    return () => {
      cerrar?.(false);
      document.removeEventListener("mousedown", alPresionar, true);
      document.removeEventListener("touchstart", alTocar, true);
      document.removeEventListener("touchend", alSoltar, true);
      document.removeEventListener("keydown", alTeclear, true);
    };
  }, []);

  return <style>{CSS}</style>;
}
