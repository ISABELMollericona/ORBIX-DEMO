"use client";

// Arranca el modo sin internet y deja guardadas las pantallas principales después de iniciar sesión.
import { useEffect } from "react";
import { usuarioActual } from "@/lib/offline/cola";
import { comprobarConexion, iniciarSinConexion, sincronizar } from "@/lib/offline/sincronizar";
import { actualizarCatalogo } from "@/lib/offline/ventas-catalogo";

// Al cargar el módulo, antes de que cualquier pantalla use fetch.
if (typeof window !== "undefined") {
  iniciarSinConexion();
  if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch((error) => console.error("No se pudo activar el modo sin internet.", error));
  }
}

// Consultas que cada pantalla hace al abrirse, con la misma dirección exacta.
const consultas: Record<string, string[]> = {
  ventas_facturacion: ["/api/facturas?pagina=1"],
  ventas_cajayarqueo: ["/api/caja"],
  ventas_clientes: ["/api/clientes?includeInactive=1"],
  ventas_cotizacion: ["/api/cotizaciones", "/api/configuraciones/impresoras?defaultWidth=1"],
  ventas_devoluciones: ["/api/devoluciones"],
  compras_proveedores: ["/api/proveedores"],
  compras_registrodecompra: ["/api/compras?branch=", "/api/pedidos"],
  compras_pedidos: ["/api/pedidos?branch="],
  inventario_lotes: ["/api/inventario"],
  inventario_traspasos: ["/api/traspasos"],
  impuestos: ["/api/siat/panel"],
};
const comunes = ["/api/auth/permissions", "/api/sucursales/context", "/api/settings/appearance", "/api/siat/cabecera"];
const repetirCada = 30 * 60_000;

let hecho = "";
let hechoEn = 0;

async function enviar(urls: string[]) {
  const registro = await navigator.serviceWorker.ready;
  registro.active?.postMessage({ type: "precargar", usuario: usuarioActual(), urls });
}

/** `pantallas`: las del menú, con el permiso que pide cada una. */
export function OfflinePrecarga({
  pathname,
  allowedModules,
  sucursal,
  pantallas,
}: {
  pathname: string;
  allowedModules: string[] | null;
  sucursal: number | null;
  pantallas: { href: string; permission: string }[];
}) {
  // Al entrar o cambiar de pantalla se intenta enviar lo pendiente (por ejemplo, tras iniciar sesión).
  useEffect(() => {
    // Al salir se borran las copias: hay que volver a guardarlas al entrar.
    if (pathname === "/login") hecho = "";
    void sincronizar();
  }, [pathname]);

  useEffect(() => {
    if (!allowedModules?.length || pathname === "/login" || pathname === "/setup") return;
    const timer = window.setTimeout(async () => {
      if (!(await comprobarConexion()) || !usuarioActual()) return;
      const actual = `${window.location.pathname}${window.location.search}`;
      const marca = `${usuarioActual()}|${sucursal}|${allowedModules.join()}`;
      const reciente = marca === hecho && Date.now() - hechoEn < repetirCada;
      if (!reciente) {
        hecho = marca;
        hechoEn = Date.now();
        // La copia para vender se baja aunque todavía no haya entrado al punto de venta.
        if (allowedModules.includes("ventas_facturacion")) void actualizarCatalogo();
      }
      if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
      // Si ya está todo guardado, solo se refresca la pantalla en la que está.
      if (reciente) return enviar([actual]);
      const paginas = pantallas
        .filter(({ permission }) => allowedModules.includes(permission))
        .map(({ href }) => href.split("#")[0]);
      const datos = allowedModules.flatMap((permiso) => consultas[permiso] ?? []);
      await enviar([...new Set([actual, ...comunes, "/", ...paginas, ...datos])]);
    }, 2_000);
    return () => window.clearTimeout(timer);
  }, [pathname, allowedModules, sucursal, pantallas]);

  return null;
}
