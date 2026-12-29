/**
 * Configuración SIAT de ORBIX. Las credenciales salen SOLO de lo que el dueño escribe en
 * Configuraciones → SIAT (cifrado en la base). No se leen variables de entorno con secretos.
 * La llena cargarCredenciales() (./credenciales-bd).
 */
export class SiatConfigError extends Error {}

export const NAMESPACE = "https://siat.impuestos.gob.bo/";
export type Servicio = "codigos" | "sincronizacion" | "operaciones" | "compra_venta" | "ajuste";

export type Credenciales = {
  ambiente: 1 | 2;
  token: string;
  codigoSistema: string;
  nit: string;
  modalidad: number;
  urls: Partial<Record<Servicio | "qr", string>>;
  hostsProduccion: string[];
  cafc: Record<number, string>;
  productoSin: number;
};

let actual: Credenciales = { ambiente: 2, token: "", codigoSistema: "", nit: "", modalidad: 2, urls: {}, hostsProduccion: [], cafc: {}, productoSin: 0 };
export const fijarCredenciales = (v: Credenciales) => { actual = v; };

export const ambienteActivo = () => actual.ambiente;
export const modalidad = () => actual.modalidad;
export const token = () => actual.token;
export const codigoSistema = () => actual.codigoSistema;

const HOSTS_PILOTO = new Set(["pilotosiatservicios.impuestos.gob.bo", "pilotosiat.impuestos.gob.bo"]);
const RUTAS: Record<Servicio, string> = {
  codigos: "FacturacionCodigos",
  sincronizacion: "FacturacionSincronizacion",
  operaciones: "FacturacionOperaciones",
  compra_venta: "ServicioFacturacionCompraVenta",
  ajuste: "ServicioFacturacionDocumentoAjuste",
};

/** «Impuestos de mentira» para pruebas: solo se acepta una dirección de esta misma computadora. */
const simulador = () => {
  const s = process.env.ORBIX_SIAT_SIMULADOR ?? "";
  return /^http:\/\/127\.0\.0\.1:\d+$/.test(s) ? s : "";
};

/** El token solo viaja a direcciones oficiales de Impuestos del ambiente activo. */
export function endpoint(servicio: Servicio): string {
  if (simulador()) return `${simulador()}/${RUTAS[servicio]}`;
  const guardada = (actual.urls[servicio] ?? "").trim().replace(/\?wsdl$/i, "");
  const url = guardada || (actual.ambiente === 2 ? `https://pilotosiatservicios.impuestos.gob.bo/v2/${RUTAS[servicio]}` : "");
  if (!url) throw new SiatConfigError("Falta la dirección de Producción de Impuestos. Complétala en Configuraciones → SIAT.");
  let destino: URL;
  try { destino = new URL(url); } catch { throw new SiatConfigError("La dirección de Impuestos guardada no es válida."); }
  const host = destino.hostname.toLowerCase();
  const permitido = actual.ambiente === 2 ? HOSTS_PILOTO.has(host) : actual.hostsProduccion.includes(host) && host.endsWith(".gob.bo");
  if (destino.protocol !== "https:" || !permitido) throw new SiatConfigError("La dirección guardada no es de Impuestos para este ambiente. Revísala en Configuraciones → SIAT.");
  return url;
}

export const urlQr = () =>
  actual.urls.qr || (actual.ambiente === 1 ? "https://siat.impuestos.gob.bo/consulta/QR" : "https://pilotosiat.impuestos.gob.bo/consulta/QR");

/** Parámetros fijos (equivalentes a config/siat.php de CHAVIX). */
export const siatParams = {
  tipoEmision: () => 1,
  tipoFactura: () => 1,
  codigoEmision: () => 1,
  codigoEmisionPaquete: () => 2,
  codigoEmisionMasiva: () => 3,
  codigoProductoSin: () => actual.productoSin,
  unidadMedida: () => 58,
  leyenda: () => "Ley N° 453: El proveedor debe brindar atención sin discriminación, con respeto, calidez y cordialidad a los usuarios y consumidores.",
  hashSobreGzip: () => true,
  omitirEvento: () => false,
  cafc: (sector: number) => actual.cafc[sector] ?? "",
  timeoutMs: () => 20_000,
  timeoutLargoMs: () => 60_000,
};
