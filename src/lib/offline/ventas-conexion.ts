"use client";

// Mantiene al día la copia para vender sin internet mientras el punto de venta está abierto.
import { useEffect, useState, useSyncExternalStore } from "react";
import { cambioEvento } from "./cola";
import { conexionEvento, estadoConexion, iniciarSinConexion } from "./sincronizar";
import { actualizarCatalogo, catalogoEvento, leerCatalogo } from "./ventas-catalogo";

function subscribe(change: () => void) {
  window.addEventListener(conexionEvento, change);
  return () => window.removeEventListener(conexionEvento, change);
}

export function useCopiaVentas() {
  const conectado = useSyncExternalStore(subscribe, () => estadoConexion().conectado, () => true);
  const [hora, setHora] = useState("");

  useEffect(() => {
    iniciarSinConexion();
    const showTime = async () => {
      const copy = await leerCatalogo();
      setHora(copy ? new Date(copy.actualizado).toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit", hour12: false }) : "");
    };
    let connected = estadoConexion().conectado;
    const onConnection = () => {
      const now = estadoConexion().conectado;
      if (now && !connected) void actualizarCatalogo();
      connected = now;
    };
    let timer = 0;
    // Al enviarse un pendiente cambia el stock del servidor.
    const onQueue = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void actualizarCatalogo(), 3_000);
    };
    const onCopy = () => void showTime();
    window.addEventListener(conexionEvento, onConnection);
    window.addEventListener(cambioEvento, onQueue);
    window.addEventListener(catalogoEvento, onCopy);
    void showTime();
    void actualizarCatalogo();
    const interval = window.setInterval(() => void actualizarCatalogo(), 5 * 60_000);
    return () => {
      window.removeEventListener(conexionEvento, onConnection);
      window.removeEventListener(cambioEvento, onQueue);
      window.removeEventListener(catalogoEvento, onCopy);
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, []);

  return { conectado, hora };
}
