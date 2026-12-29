/** Cliente SOAP del SIN (port de SiatService, CufdService, VerificarNitService, SiatSincronizacionService, etc.). */
import { ambienteActivo, codigoSistema, modalidad, siatParams } from "./config";
import { llamar, solicitudXml as S, textoMensajes, type Respuesta, type CampoSoap, prepararArchivo, sha256 } from "./soap";
import { fechaSiat } from "./tiempo";

export type Ident = { nit: string | number; cuis?: string; codigoSucursal?: number; codigoPuntoVenta?: number; cufd?: string };

// ─── FacturacionCodigos ───
export async function verificarComunicacion(servicio: "codigos" | "compra_venta" | "operaciones" = "codigos") {
  const r = await llamar(servicio, "verificarComunicacion", "");
  // El SIN responde {RespuestaComunicacion:{transaccion,...}}; sin desenvolverlo `ok` era siempre false
  const ret = r.RespuestaComunicacion ?? r.return ?? r;
  return { ok: ret?.transaccion === true, mensajes: textoMensajes(ret), raw: r };
}

export async function solicitarCuis(i: { nit: string | number; codigoSucursal?: number; codigoPuntoVenta?: number; codigoModalidad?: number; codigoAmbiente?: number }) {
  const campos: CampoSoap[] = [
    ["codigoAmbiente", i.codigoAmbiente ?? ambienteActivo()], ["codigoModalidad", i.codigoModalidad ?? modalidad()],
    ["codigoPuntoVenta", i.codigoPuntoVenta ?? 0], ["codigoSistema", codigoSistema()],
    ["codigoSucursal", i.codigoSucursal ?? 0], ["nit", i.nit],
  ];
  const r = await llamar("codigos", "cuis", S("SolicitudCuis", campos));
  return r.RespuestaCuis as Respuesta;
}

export async function solicitarCufd(i: Ident & { codigoModalidad?: number; codigoAmbiente?: number }) {
  const campos: CampoSoap[] = [
    ["codigoAmbiente", i.codigoAmbiente ?? ambienteActivo()], ["codigoModalidad", i.codigoModalidad ?? modalidad()],
    ["codigoPuntoVenta", i.codigoPuntoVenta ?? 0], ["codigoSistema", codigoSistema()],
    ["codigoSucursal", i.codigoSucursal ?? 0], ["cuis", i.cuis], ["nit", i.nit],
  ];
  const r = await llamar("codigos", "cufd", S("SolicitudCufd", campos));
  return r.RespuestaCufd as Respuesta;
}

export async function verificarNit(i: { nit: string | number; cuis: string; codigoSucursal?: number; nitParaVerificacion: string | number }) {
  const r = await llamar("codigos", "verificarNit", S("SolicitudVerificarNit", [
    ["codigoAmbiente", ambienteActivo()], ["codigoModalidad", modalidad()], ["codigoSistema", codigoSistema()],
    ["codigoSucursal", i.codigoSucursal ?? 0], ["cuis", i.cuis], ["nit", i.nit], ["nitParaVerificacion", i.nitParaVerificacion],
  ]));
  return r.RespuestaVerificarNit as Respuesta;
}

// ─── FacturacionSincronizacion ───
export async function sincronizar(metodo: string, i: Ident): Promise<Respuesta> {
  const r = await llamar("sincronizacion", metodo, S("SolicitudSincronizacion", [
    ["codigoAmbiente", ambienteActivo()], ["codigoPuntoVenta", i.codigoPuntoVenta ?? 0], ["codigoSistema", codigoSistema()],
    ["codigoSucursal", i.codigoSucursal ?? 0], ["cuis", i.cuis], ["nit", i.nit],
  ]), { timeoutMs: siatParams.timeoutLargoMs() });
  return (Object.values(r)[0] ?? {}) as Respuesta;
}

// ─── FacturacionOperaciones ───
export async function registrarEventoSignificativo(i: Ident & { cufdEvento: string; codigoMotivoEvento: number; descripcion: string; inicio: Date | string; fin: Date | string }) {
  const f = (d: Date | string) => (typeof d === "string" ? d : fechaSiat(d).slice(0, 19));
  const r = await llamar("operaciones", "registroEventoSignificativo", S("SolicitudEventoSignificativo", [
    ["codigoAmbiente", ambienteActivo()], ["codigoMotivoEvento", i.codigoMotivoEvento], ["codigoPuntoVenta", i.codigoPuntoVenta ?? 0],
    ["codigoSistema", codigoSistema()], ["codigoSucursal", i.codigoSucursal ?? 0], ["cufd", i.cufd], ["cufdEvento", i.cufdEvento],
    ["cuis", i.cuis], ["descripcion", i.descripcion], ["fechaHoraFinEvento", f(i.fin)], ["fechaHoraInicioEvento", f(i.inicio)], ["nit", i.nit],
  ]));
  return r.RespuestaListaEventos as Respuesta ?? (Object.values(r)[0] as Respuesta);
}

export async function cierreOperacionesSistema(i: Ident) {
  const r = await llamar("operaciones", "cierreOperacionesSistema", S("SolicitudOperaciones", [
    ["codigoAmbiente", ambienteActivo()], ["codigoModalidad", modalidad()], ["codigoPuntoVenta", i.codigoPuntoVenta ?? 0],
    ["codigoSistema", codigoSistema()], ["codigoSucursal", i.codigoSucursal ?? 0], ["cuis", i.cuis], ["nit", i.nit],
  ]));
  return (r.RespuestaCierreSistemas ?? Object.values(r)[0]) as Respuesta;
}

// ─── Facturación compra-venta / documentos de ajuste ───
export type Base = Ident & { codigoDocumentoSector: number; codigoEmision: number; tipoFacturaDocumento: number; codigoModalidad?: number };
const base = (b: Base, omitirPv0 = false): CampoSoap[] => [
  ["codigoAmbiente", ambienteActivo()], ["codigoDocumentoSector", b.codigoDocumentoSector], ["codigoEmision", b.codigoEmision],
  ["codigoModalidad", b.codigoModalidad ?? modalidad()], ["codigoPuntoVenta", omitirPv0 && !(b.codigoPuntoVenta! > 0) ? undefined : b.codigoPuntoVenta ?? 0],
  ["codigoSistema", codigoSistema()], ["codigoSucursal", b.codigoSucursal ?? 0], ["cufd", b.cufd], ["cuis", b.cuis], ["nit", b.nit],
  ["tipoFacturaDocumento", b.tipoFacturaDocumento],
];
const esAjuste = (s: number) => s === 24 || s === 47;
const svc = (s: number) => (esAjuste(s) ? "ajuste" : "compra_venta") as "ajuste" | "compra_venta";

export async function recepcionFactura(b: Base, xml: string) {
  const a = prepararArchivo(xml);
  const campos: CampoSoap[] = [...base(b), ["archivo", a.archivoB64], ["fechaEnvio", fechaSiat()], ["hashArchivo", a.hash]];
  const aj = esAjuste(b.codigoDocumentoSector);
  const r = await llamar(svc(b.codigoDocumentoSector), aj ? "recepcionDocumentoAjuste" : "recepcionFactura",
    S(aj ? "SolicitudServicioRecepcionDocumentoAjuste" : "SolicitudServicioRecepcionFactura", campos));
  return { respuesta: (r.RespuestaServicioFacturacion ?? r) as Respuesta, hash: a.hash, bytes: a.gz.length };
}

export async function verificacionEstado(b: Base, cuf: string) {
  const aj = esAjuste(b.codigoDocumentoSector);
  const r = await llamar(svc(b.codigoDocumentoSector), aj ? "verificacionEstadoDocumentoAjuste" : "verificacionEstadoFactura",
    S(aj ? "SolicitudServicioVerificacionEstadoDocumentoAjuste" : "SolicitudServicioVerificacionEstadoFactura", [...base(b), ["cuf", cuf]]));
  return (r.RespuestaServicioFacturacion ?? r) as Respuesta;
}

export async function anulacion(b: Base, cuf: string, codigoMotivo: number) {
  const aj = esAjuste(b.codigoDocumentoSector);
  const r = await llamar(svc(b.codigoDocumentoSector), aj ? "anulacionDocumentoAjuste" : "anulacionFactura",
    S(aj ? "SolicitudServicioAnulacionDocumentoAjuste" : "SolicitudServicioAnulacionFactura", [...base(b, true), ["codigoMotivo", codigoMotivo], ["cuf", cuf]]));
  return (r.RespuestaServicioFacturacion ?? r) as Respuesta;
}

export async function reversionAnulacion(b: Base, cuf: string) {
  const aj = esAjuste(b.codigoDocumentoSector);
  const r = await llamar(svc(b.codigoDocumentoSector), aj ? "reversionAnulacionDocumentoAjuste" : "reversionAnulacionFactura",
    S(aj ? "SolicitudServicioReversionAnulacionDocumentoAjuste" : "SolicitudServicioReversionAnulacionFactura", [...base(b, true), ["cuf", cuf]]));
  return (r.RespuestaServicioFacturacion ?? r) as Respuesta;
}

/** recepcionPaqueteFactura (codigoEmision=2, tar.gz de XMLs) o recepcionMasivaFactura (codigoEmision=3). */
export async function recepcionPaquete(b: Base, tarGz: Buffer, p: { cantidadFacturas: number; codigoEvento?: string | number | null; cafc?: string | null; masiva?: boolean }) {
  const hash = sha256(tarGz); // el SIN exige el SHA-256 del archivo comprimido que realmente se envía
  const archivo = tarGz.toString("base64");
  const campos: CampoSoap[] = [...base(b), ["archivo", archivo], ["fechaEnvio", fechaSiat()], ["hashArchivo", hash]];
  if (p.masiva) {
    campos.push(["cantidadFacturas", p.cantidadFacturas]);
    const r = await llamar("compra_venta", "recepcionMasivaFactura", S("SolicitudServicioRecepcionMasiva", campos), { timeoutMs: siatParams.timeoutLargoMs() });
    return { respuesta: (r.RespuestaServicioFacturacion ?? r) as Respuesta, hash };
  }
  campos.push(["cafc", p.cafc ?? undefined], ["cantidadFacturas", p.cantidadFacturas],
    ["codigoEvento", siatParams.omitirEvento() ? "" : p.codigoEvento ?? ""]);
  const r = await llamar("compra_venta", "recepcionPaqueteFactura", S("SolicitudServicioRecepcionPaquete", campos), { timeoutMs: siatParams.timeoutLargoMs() });
  return { respuesta: (r.RespuestaServicioFacturacion ?? r) as Respuesta, hash };
}

export async function validacionRecepcion(b: Base, codigoRecepcion: string, masiva = false) {
  const r = await llamar("compra_venta", masiva ? "validacionRecepcionMasivaFactura" : "validacionRecepcionPaqueteFactura",
    S(masiva ? "SolicitudServicioValidacionRecepcionMasiva" : "SolicitudServicioValidacionRecepcionPaquete", [...base(b), ["codigoRecepcion", codigoRecepcion]]),
    { timeoutMs: siatParams.timeoutLargoMs() });
  return (r.RespuestaServicioFacturacion ?? r) as Respuesta;
}
