"use client";

import { useEffect } from "react";

// En el .exe y en la APK la pantalla no debe desplazarse entera (el título se metía bajo la barra
// superior): se mide cuánto sobra y se achican las tablas, que son las únicas que se desplazan.
// Si la pantalla no tiene tabla, o ni así entra, se desplaza como siempre.

const MINIMO = 150;
const MARCA = "data-alto-ajustado";
const TITULO = "data-titulo-fijo";
const FIJO = "data-alto-fijo";
// Paneles de alto fijo de las pantallas de trabajo: h-[calc(100vh-210px)] y parecidos.
const ALTO_FIJO = /(?:^|\s)(?:[a-z0-9]+:)?h-\[calc\(100d?vh-(\d+)px\)\]/;

// Todo va dentro de «screen» para que la impresión y el PDF salgan completos, igual que antes.
// El «top: -1px» tapa la línea por la que se asomaban las filas encima del encabezado fijo.
const ESTILOS = `@media screen {
  [${MARCA}][${MARCA}] { max-height: var(--alto-ajustado) !important; min-height: var(--alto-ajustado) !important; overflow-y: auto !important; }
  [${MARCA}] > table > thead { position: sticky; top: -1px; z-index: 5; }
  [${FIJO}][${FIJO}] { height: var(--alto-ajustado) !important; min-height: 0 !important; }
  [${TITULO}][${TITULO}] { position: sticky; top: var(--titulo-arriba); z-index: 15; background: var(--titulo-fondo); box-shadow: 0 0 0 8px var(--titulo-fondo); }
  main table > thead.sticky { top: -1px; }
}`;

export function AjustarAlto() {
  useEffect(() => {
    const ajustadas = new Set<HTMLElement>();
    let espera = 0;

    // En táctil se desplaza <main>; con ratón, la página.
    const pagina = (main: HTMLElement) =>
      /auto|scroll/.test(getComputedStyle(main).overflowY) ? main : (document.scrollingElement as HTMLElement);

    const soltar = () => {
      for (const el of ajustadas) {
        el.removeAttribute(MARCA);
        el.removeAttribute(FIJO);
        el.removeAttribute(TITULO);
        el.style.removeProperty("--titulo-arriba");
        el.style.removeProperty("--titulo-fondo");
        el.style.removeProperty("--alto-ajustado");
      }
      ajustadas.clear();
    };

    // Contenedores que envuelven una tabla y pueden desplazarse por dentro (nunca los de una ventana emergente).
    const cajas = (main: HTMLElement) => {
      const lista = new Set<HTMLElement>();
      for (const tabla of main.querySelectorAll("table")) {
        let caja: HTMLElement | null = null;
        let flotante = false;
        for (let el = tabla.parentElement; el && el !== main; el = el.parentElement) {
          const estilo = getComputedStyle(el);
          if (estilo.position === "fixed") flotante = true;
          if (!caja && /auto|scroll/.test(estilo.overflowY + estilo.overflowX)) caja = el;
        }
        if (caja && !flotante && caja.offsetHeight > 0) lista.add(caja);
      }
      return [...lista];
    };

    // Donde no todo puede entrar (formulario bajo la tabla, paneles), el título se queda quieto y
    // solo se mueve lo de abajo: así no se mete bajo la barra superior.
    const fijarTitulo = (main: HTMLElement, contenedor: HTMLElement) => {
      const enMain = contenedor === main;
      // En tablet los buscadores ya se quedan arriba solos: no se le pone el título encima.
      if (enMain && main.querySelector(".orbix-sticky-search")) return;
      let raiz: Element = main;
      while (raiz.children.length === 1) raiz = raiz.children[0];
      const titulo = [...raiz.children]
        .filter((el): el is HTMLElement => el instanceof HTMLElement && el.tagName !== "STYLE")
        .slice(0, 2)
        .find((el) => el.offsetHeight > 10 && el.offsetHeight <= 180 && (el.matches("h1") || el.querySelector("h1, h2")));
      if (!titulo) return;
      let fondo = "#fff";
      for (let el: HTMLElement | null = titulo.parentElement; el; el = el.parentElement) {
        const color = getComputedStyle(el).backgroundColor;
        if (color !== "transparent" && color !== "rgba(0, 0, 0, 0)") {
          fondo = color;
          break;
        }
      }
      const barra = enMain ? 0 : (document.querySelector<HTMLElement>(".orbix-app-header")?.offsetHeight ?? 0);
      titulo.style.setProperty("--titulo-arriba", `${barra + 8}px`);
      titulo.style.setProperty("--titulo-fondo", fondo);
      titulo.setAttribute(TITULO, "");
      ajustadas.add(titulo);
    };

    const ajustar = () => {
      const main = document.querySelector<HTMLElement>("main");
      if (!main) return;
      const posiciones = [...ajustadas].map((el) => [el, el.scrollTop, el.scrollLeft] as const);
      soltar();
      // En el celular las tablas son fichas: se desliza la pantalla, como siempre.
      if (window.matchMedia("(pointer: coarse) and (max-width: 767.98px), (pointer: coarse) and (max-height: 500px)").matches) return;

      const contenedor = pagina(main);
      const sobra = () => contenedor.scrollHeight - contenedor.clientHeight;
      // Primero los paneles de alto fijo, por si el descuento que traen se quedó corto.
      for (const el of main.querySelectorAll<HTMLElement>('[class*="h-[calc(100"]')) {
        const descuento = el.className.match(ALTO_FIJO)?.[1];
        const falta = sobra();
        if (falta <= 1 || !descuento) continue;
        // Solo si la clase está mandando en este ancho (las «xl:» no aplican en pantallas angostas).
        const esperado = Math.max(window.innerHeight - Number(descuento), parseFloat(getComputedStyle(el).minHeight) || 0);
        if (Math.abs(el.offsetHeight - esperado) > 2) continue;
        // El alto se lee antes de marcarlo: con la marca y sin valor, el panel crece a todo su contenido.
        const alto = Math.max(420, el.offsetHeight - falta);
        el.style.setProperty("--alto-ajustado", `${alto}px`);
        el.setAttribute(FIJO, "");
        ajustadas.add(el);
      }

      const altas = sobra() > 1 ? cajas(main).filter((el) => el.offsetHeight > MINIMO) : [];
      if (altas.length) {
        const altos = altas.map((el) => el.offsetHeight);
        const limitar = (tope: number) =>
          altas.forEach((el, i) => {
            if (altos[i] > tope) {
              el.setAttribute(MARCA, "");
              el.style.setProperty("--alto-ajustado", `${tope}px`);
              ajustadas.add(el);
            } else {
              el.removeAttribute(MARCA);
              ajustadas.delete(el);
            }
          });

        // El tope más alto con el que la pantalla entra; las tablas más bajas que él no se tocan.
        limitar(MINIMO);
        if (sobra() <= 1) {
          let cabe = MINIMO;
          let noCabe = Math.max(...altos);
          while (noCabe - cabe > 2) {
            const medio = Math.floor((cabe + noCabe) / 2);
            limitar(medio);
            if (sobra() <= 1) cabe = medio;
            else noCabe = medio;
          }
          limitar(cabe);
        } else {
          // Ni con la tabla al mínimo entra (hay formulario arriba): que la tabla larga no alargue más la pantalla.
          limitar(Math.max(MINIMO, Math.round(contenedor.clientHeight * 0.6)));
        }
      }

      if (sobra() > 1) fijarTitulo(main, contenedor);

      for (const [el, arriba, izquierda] of posiciones) {
        el.scrollTop = arriba;
        el.scrollLeft = izquierda;
      }
    };

    const programar = () => {
      window.clearTimeout(espera);
      espera = window.setTimeout(ajustar, 120);
    };

    const cambios = new MutationObserver(programar);
    cambios.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", programar);
    // Abrir un «Más filtros» (<details>) no agrega elementos, pero cambia el alto.
    document.addEventListener("toggle", programar, true);
    programar();

    return () => {
      window.clearTimeout(espera);
      cambios.disconnect();
      window.removeEventListener("resize", programar);
      document.removeEventListener("toggle", programar, true);
      soltar();
    };
  }, []);

  return <style>{ESTILOS}</style>;
}
