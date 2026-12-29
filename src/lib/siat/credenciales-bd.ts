/** Lee lo guardado en Configuraciones → SIAT y lo deja listo para las llamadas. */
import { prisma } from "@/lib/prisma";
import { decryptSiatCredential } from "@/lib/siat-credentials";
import { fijarCredenciales, type Credenciales, type Servicio } from "./config";

export function claro(valor: string | null | undefined): string {
  if (!valor) return "";
  try { return decryptSiatCredential(valor).trim(); } catch { return ""; }
}

export const filaSiat = () => prisma.siatConfig.findFirst({ orderBy: { id: "asc" } });

let leido = 0;
export async function cargarCredenciales(forzar = false) {
  if (!forzar && Date.now() - leido < 3_000) return;
  const fila = await filaSiat();
  const ambiente: 1 | 2 = fila?.codigoAmbiente === 1 ? 1 : 2;
  const servicios = ["codigos", "sincronizacion", "operaciones", "compra_venta", "ajuste", "qr"] as const;
  const claves = [
    `siat_cred_token_${ambiente}`, "siat_hosts_autorizados_1", "siat_cafc_1", "siat_cafc_35", "siat_producto_sin_defecto",
    ...servicios.map((s) => `siat_url_${s}_${ambiente}`),
  ];
  const filas = await prisma.configuracion.findMany({ where: { clave: { in: claves } } });
  const v = new Map(filas.map((f) => [f.clave, f.valor]));
  const urls: Credenciales["urls"] = {};
  for (const s of servicios) urls[s as Servicio | "qr"] = v.get(`siat_url_${s}_${ambiente}`) ?? "";
  fijarCredenciales({
    ambiente,
    token: claro(v.get(`siat_cred_token_${ambiente}`)),
    codigoSistema: claro(fila?.codigoSistema),
    nit: (fila?.nit ?? "").trim(),
    modalidad: fila?.codigoModalidad === 1 ? 1 : 2,
    urls,
    hostsProduccion: (v.get("siat_hosts_autorizados_1") ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean),
    cafc: { 1: (v.get("siat_cafc_1") ?? "").trim(), 35: (v.get("siat_cafc_35") ?? "").trim() },
    productoSin: Number(v.get("siat_producto_sin_defecto")) || 0,
  });
  leido = Date.now();
}

/** Lo que falta para poder hablar con Impuestos. Con algo en la lista no se envía nada. */
export async function faltantes(): Promise<string[]> {
  const fila = await filaSiat();
  if (!fila) return ["Datos de la empresa y código de sistema"];
  const token = await prisma.configuracion.findUnique({ where: { clave: `siat_cred_token_${fila.codigoAmbiente === 1 ? 1 : 2}` } });
  const falta: string[] = [];
  if (!fila.nit?.trim()) falta.push("NIT");
  if (!(fila.razonSocial ?? "").trim()) falta.push("Razón social");
  if (!(fila.municipio ?? "").trim()) falta.push("Municipio");
  if (!claro(fila.codigoSistema)) falta.push("Código de sistema");
  if (!claro(token?.valor)) falta.push("Token");
  return falta;
}
