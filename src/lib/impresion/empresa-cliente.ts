"use client";

import type { EmpresaCarta } from "./informe-carta";

let cache: EmpresaCarta | null = null;
let cargadoEn = 0;
let pendiente: Promise<EmpresaCarta | null> | null = null;
const VIGENCIA = 60_000;

/** Datos del negocio sin logo, para cuando todavía no llegaron del servidor o no hay conexión. */
export function empresaBasica(nombre = "ORBIX"): EmpresaCarta {
  return { nombre, razonSocial: nombre, nombreNegocio: "", nit: "", direccion: "", ciudad: "", telefono: "", sucursalNumero: "0", decimales: 2, footer: "", logo: "", fondoCarta: "", incluirLogo: false };
}

/** Pide (como mucho una vez por minuto) los datos del negocio para la cabecera de los documentos en hoja carta. */
export function fetchEmpresaImpresion(): Promise<EmpresaCarta | null> {
  if (cache && Date.now() - cargadoEn < VIGENCIA) return Promise.resolve(cache);
  pendiente ??= fetch("/api/impresion/empresa", { cache: "no-store" })
    .then(async (r) => (r.ok ? ((await r.json()) as { empresa: EmpresaCarta }).empresa : null))
    .then((e) => { if (e) { cache = e; cargadoEn = Date.now(); } return e ?? cache; })
    .catch(() => cache)
    .finally(() => { pendiente = null; });
  return pendiente;
}

/** Los últimos datos del negocio cargados (o los básicos con el nombre dado). Las vistas previas la usan sin esperar. */
export function empresaActual(nombre?: string): EmpresaCarta {
  if (typeof window !== "undefined") void fetchEmpresaImpresion();
  return cache ?? empresaBasica(nombre);
}

if (typeof window !== "undefined") void fetchEmpresaImpresion();
