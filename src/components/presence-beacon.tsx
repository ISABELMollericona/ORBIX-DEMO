"use client";

import { useEffect } from "react";

// Avisa al servidor en qué pantalla está la persona. No envía nada de lo que escribe.
const checkMilliseconds = 5_000;
const beatMilliseconds = 30_000;

let screen = "";
let lastInteraction = 0;
let lastAction: { text: string; at: number } | null = null;

const ignoredSaves = /^\/api\/(presencia|auth|column-resize|sucursales\/context)(\/|$)/;

// Se envuelve una sola vez al cargar, antes de cualquier otro cambio de fetch.
if (typeof window !== "undefined") {
  lastInteraction = Date.now();
  const original = window.fetch;
  window.fetch = async (input, init) => {
    const response = await original(input, init);
    const method = init?.method?.toUpperCase() ?? "GET";
    if (response.ok && method !== "GET" && typeof input === "string" && input.startsWith("/api/") && !ignoredSaves.test(input)) {
      lastAction = { text: `Guardó cambios en ${screen}`, at: Date.now() };
    }
    return response;
  };
}

/** Título de la ventana abierta encima de la pantalla, si hay una. */
function openDialogTitle() {
  const titles = document.querySelectorAll('[role="dialog"] :is(h1, h2, h3), dialog[open] :is(h1, h2, h3)');
  for (const title of titles) {
    if (title.getClientRects().length > 0) return title.textContent?.trim() ?? null;
  }
  return null;
}

export function PresenceBeacon({ pantalla }: { pantalla: string }) {
  useEffect(() => {
    screen = pantalla;
    let sent = "";
    let sentAt = 0;

    function beat() {
      const now = Date.now();
      const detalle = openDialogTitle();
      const idle = now - lastInteraction;
      const state = `${detalle}|${lastAction?.at}|${idle > 5 * 60_000}`;
      if (state === sent && now - sentAt < beatMilliseconds) return;
      sent = state;
      sentAt = now;
      void fetch("/api/presencia", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pantalla,
          detalle,
          inactivoHace: Math.round(idle / 1000),
          accion: lastAction?.text,
          accionHace: lastAction ? Math.round((now - lastAction.at) / 1000) : undefined,
        }),
      }).catch(() => {
        // Sin conexión: se reintenta en el siguiente latido.
        sent = "";
      });
    }

    const touch = () => { lastInteraction = Date.now(); };
    const events = ["pointerdown", "pointermove", "keydown", "wheel"] as const;
    for (const event of events) window.addEventListener(event, touch, { capture: true, passive: true });
    const first = setTimeout(beat, 1_000);
    const timer = setInterval(beat, checkMilliseconds);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      for (const event of events) window.removeEventListener(event, touch, { capture: true });
    };
  }, [pantalla]);

  return null;
}
