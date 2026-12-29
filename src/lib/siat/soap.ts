import { cargarCredenciales } from "./credenciales-bd";
import { XMLParser } from "fast-xml-parser";
import { gzipSync, gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { NAMESPACE, endpoint, token, siatParams, type Servicio } from "./config";

export class SoapFault extends Error {
  constructor(msg: string, public faultcode?: string, public detalle?: unknown) { super(msg); }
}
export class SoapTimeout extends Error {}
export class SoapConexionError extends Error {}

export const escXml = (v: unknown) =>
  String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export type CampoSoap = [nombre: string, valor: unknown]; // orden = orden de la secuencia XSD del WSDL

/** Construye <Solicitud> respetando el orden de los campos; omite undefined/null (minOccurs=0). */
export function solicitudXml(nombre: string, campos: CampoSoap[]): string {
  const inner = campos
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `<${k}>${escXml(v)}</${k}>`).join("");
  return `<${nombre}>${inner}</${nombre}>`;
}

export function sobre(operacion: string, cuerpo: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:siat="${NAMESPACE}"><soapenv:Header/><soapenv:Body><siat:${operacion}>${cuerpo}</siat:${operacion}></soapenv:Body></soapenv:Envelope>`;
}

const LISTAS = new Set([
  "mensajesList", "listaCodigos", "listaActividades", "listaLeyendas", "listaProductosServicios", "listaProductos",
  "listaActividadesDocumentoSector", "listaMensajesServicios", "listaCuis", "listaCufd", "listaPuntosVenta",
  "listaEventos", "listaFechasHoras", "transacciones", "listaCodigosRespuestas",
]);
const parser = new XMLParser({
  ignoreAttributes: true, removeNSPrefix: true, parseTagValue: false, trimValues: true,
  isArray: (name) => LISTAS.has(name),
});

/** "true"/"false" → boolean, recursivo. Los demás valores quedan como string (NIT largos, CUFD, etc.). */
function normalizar(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(normalizar);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, normalizar(x)]));
  if (v === "true") return true;
  if (v === "false") return false;
  return v;
}

export type Respuesta = Record<string, any>;

export type OpcionesLlamada = { timeoutMs?: number; apikey?: string };

/** Llama a una operación SOAP del SIN y devuelve el contenido de <Body><opResponse>. */
export async function llamar(servicio: Servicio, operacion: string, solicitud: string, op: OpcionesLlamada = {}): Promise<Respuesta> {
  await cargarCredenciales();
  const url = endpoint(servicio);
  const tk = op.apikey ?? token();
  if (!tk) throw new SoapFault("Falta el token de Impuestos. Escríbelo en Configuraciones → SIAT.");
  const ctrl = new AbortController();
  const ms = op.timeoutMs ?? siatParams.timeoutMs();
  const timer = setTimeout(() => ctrl.abort(), ms);
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/xml;charset=UTF-8", SOAPAction: '""', apikey: `TokenApi ${tk}` },
      body: sobre(operacion, solicitud),
      signal: ctrl.signal,
      cache: "no-store",
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new SoapTimeout(`Timeout (${ms} ms) llamando ${operacion}`);
    throw new SoapConexionError(`No se pudo conectar con SIAT (${operacion}): ${(e as Error).message}`);
  } finally { clearTimeout(timer); }

  const texto = await res.text();
  let doc: any;
  try { doc = parser.parse(texto); } catch { throw new SoapFault(`Respuesta no XML de SIAT (HTTP ${res.status})`, String(res.status), texto.slice(0, 500)); }
  const body = doc?.Envelope?.Body;
  if (!body) throw new SoapFault(`Respuesta SOAP inválida (HTTP ${res.status})`, String(res.status), texto.slice(0, 500));
  if (body.Fault) {
    const f = body.Fault;
    throw new SoapFault(String(f.faultstring ?? "SOAP Fault"), f.faultcode ? String(f.faultcode) : undefined, f.detail);
  }
  const r = body[`${operacion}Response`] ?? Object.values(body)[0] ?? {};
  return normalizar(r) as Respuesta;
}

export const esTimeout = (e: unknown) => e instanceof SoapTimeout || e instanceof SoapConexionError;

/** lista(x): SOAP devuelve un único elemento como objeto; siempre array. */
export const lista = <T = any>(x: unknown): T[] => (x == null ? [] : Array.isArray(x) ? (x as T[]) : [x as T]);

/** Texto del primer mensaje de SIAT (mensajesList.descripcion). */
export function mensajesSiat(r: Respuesta | undefined | null): { codigo: string | null; descripcion: string }[] {
  return lista(r?.mensajesList).map((m: any) => ({ codigo: m?.codigo != null ? String(m.codigo) : null, descripcion: String(m?.descripcion ?? "") }));
}
export function textoMensajes(r: Respuesta | undefined | null): string {
  return mensajesSiat(r).map((m) => (m.codigo ? `[${m.codigo}] ` : "") + m.descripcion).join(" | ");
}

// ───────────── gzip / base64 / hash (zlib de Node) ─────────────
export const gzip = (buf: Buffer | string) => gzipSync(Buffer.isBuffer(buf) ? buf : Buffer.from(buf, "utf8"), { level: 9 });
export const gunzip = (buf: Buffer) => gunzipSync(buf);
export const sha256 = (buf: Buffer | string) => createHash("sha256").update(buf).digest("hex");
export const b64 = (buf: Buffer) => buf.toString("base64");

/** Archivo de recepción: gzip del XML; hash sobre el comprimido (SIAT_HASH_SOBRE_GZIP=true) o sobre el XML. */
export function prepararArchivo(xml: string): { gz: Buffer; archivoB64: string; hash: string } {
  const gz = gzip(xml);
  return { gz, archivoB64: b64(gz), hash: siatParams.hashSobreGzip() ? sha256(gz) : sha256(xml) };
}
