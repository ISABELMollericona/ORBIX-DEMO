/** Port de App\Services\SIAT\ReglasClienteSiat: bloque de identificación del comprador. */
export const TIPO_DOC = { CI: 1, CEX: 2, PAS: 3, OD: 4, NIT: 5 } as const;
const VALIDOS = [1, 2, 3, 4, 5];
const MAP: Record<string, number> = {
  CI: 1, "C.I.": 1, CARNET: 1, CEDULA: 1, "CÉDULA": 1, CEX: 2, "CI EXT": 2, EXTRANJERO: 2,
  PAS: 3, PASAPORTE: 3, OD: 4, OTRO: 4, NIT: 5,
};
export const CODIGOS_ESPECIALES_SIN: Record<string, string | null> = {
  "99001": null, "99002": "Control Tributario", "99003": "Ventas Menores del Día",
};
export const EMISION = { EN_LINEA: 1, FUERA_LINEA: 2, MASIVA: 3 } as const;
export const EXCEPCION_POR_DEFECTO = 0;

export type BloqueCliente = {
  codigoTipoDocumentoIdentidad: number; numeroDocumento: string; complemento: string | null;
  codigoCliente: string; nombreRazonSocial: string; codigoExcepcion: number | null; motivo: string;
};

export const esCodigoEspecialSin = (n?: string | null) => Object.hasOwn(CODIGOS_ESPECIALES_SIN, String(n ?? "").trim());
const soloDigitos = (s: string) => /^\d+$/.test(s);

export function mapearTipoDocumento(tipo?: string | number | null): number {
  const t = String(tipo ?? "").trim();
  if (t === "") return TIPO_DOC.NIT;
  if (soloDigitos(t)) return VALIDOS.includes(Number(t)) ? Number(t) : TIPO_DOC.NIT;
  return MAP[t.toUpperCase()] ?? TIPO_DOC.NIT;
}

const consumidorFinal = (motivo: string): BloqueCliente => ({
  codigoTipoDocumentoIdentidad: TIPO_DOC.CI, numeroDocumento: "1", complemento: null, codigoCliente: "1",
  nombreRazonSocial: "CONSUMIDOR FINAL", codigoExcepcion: EXCEPCION_POR_DEFECTO, motivo,
});

export function resolverCliente(p: {
  tipoDocumento?: string | number | null; numeroDocumento?: string | null; complemento?: string | null;
  nombreRazonSocial?: string | null; codigoEmision: number; codigoExcepcionDeclarado?: number | null; esConsumidorFinal?: boolean;
}): BloqueCliente {
  const numeroDoc = String(p.numeroDocumento ?? "").trim();
  const nombre = String(p.nombreRazonSocial ?? "").trim();
  if (p.esConsumidorFinal) return consumidorFinal("consumidor_final");
  if (String(p.tipoDocumento ?? "").trim() === "") throw new Error("El tipo de documento del cliente es obligatorio para SIAT.");
  if (numeroDoc === "") throw new Error("El número de documento del cliente es obligatorio para SIAT.");
  const tipoDoc = mapearTipoDocumento(p.tipoDocumento);
  if ((tipoDoc === TIPO_DOC.CI || tipoDoc === TIPO_DOC.NIT) && !soloDigitos(numeroDoc)) return consumidorFinal("documento_no_numerico");

  if (esCodigoEspecialSin(numeroDoc)) {
    const rs = CODIGOS_ESPECIALES_SIN[numeroDoc];
    return {
      codigoTipoDocumentoIdentidad: TIPO_DOC.NIT, numeroDocumento: numeroDoc, complemento: null, codigoCliente: numeroDoc,
      nombreRazonSocial: rs ?? (nombre !== "" ? nombre : "CONSUMIDOR FINAL"), codigoExcepcion: 1, motivo: "codigo_especial_sin_" + numeroDoc,
    };
  }
  const esNit = tipoDoc === TIPO_DOC.NIT;
  let complemento: string | null = null;
  if (tipoDoc === TIPO_DOC.CI) { const c = String(p.complemento ?? "").trim(); complemento = c !== "" ? c : null; }

  let codigoExcepcion: number, motivo: string;
  if (!esNit) {
    codigoExcepcion = EXCEPCION_POR_DEFECTO;
    motivo = p.codigoExcepcionDeclarado != null ? "excepcion_descartada_documento_no_nit" : "sin_excepcion";
  } else if (p.codigoEmision === EMISION.FUERA_LINEA) { codigoExcepcion = 1; motivo = "fuera_de_linea_nit"; }
  else if (Number(p.codigoExcepcionDeclarado) === 1) { codigoExcepcion = 1; motivo = "excepcion_declarada_por_comprador"; }
  else { codigoExcepcion = EXCEPCION_POR_DEFECTO; motivo = "nit_validado_por_sin"; }

  return {
    codigoTipoDocumentoIdentidad: tipoDoc, numeroDocumento: numeroDoc, complemento, codigoCliente: numeroDoc,
    nombreRazonSocial: nombre !== "" ? nombre : "CONSUMIDOR FINAL", codigoExcepcion, motivo,
  };
}

export type ClienteFactura = { nombre?: string | null; nit_ci?: string | null; tipo_documento?: string | null; complemento?: string | null } | null;

export function bloqueDesdeFactura(cliente: ClienteFactura, codigoExcepcion: number | null | undefined, codigoEmision: number): BloqueCliente {
  const nombre = String(cliente?.nombre ?? "").trim();
  const doc = String(cliente?.nit_ci ?? "").trim();
  const esCF = cliente != null && (nombre.toUpperCase() === "CONSUMIDOR FINAL" || doc === "1");
  return resolverCliente({
    tipoDocumento: cliente?.tipo_documento, numeroDocumento: cliente?.nit_ci, complemento: cliente?.complemento,
    nombreRazonSocial: cliente?.nombre, codigoEmision, codigoExcepcionDeclarado: codigoExcepcion ?? null, esConsumidorFinal: esCF,
  });
}

export function validarBloque(b: Pick<BloqueCliente, "codigoTipoDocumentoIdentidad" | "numeroDocumento" | "complemento" | "codigoExcepcion">, codigoEmision: number): string[] {
  const e: string[] = [];
  const tipo = b.codigoTipoDocumentoIdentidad, doc = b.numeroDocumento.trim(), exc = b.codigoExcepcion;
  if (!VALIDOS.includes(tipo)) e.push(`codigoTipoDocumentoIdentidad '${tipo}' no pertenece al catálogo del SIN`);
  if (doc === "") e.push("numeroDocumento vacío");
  if ((tipo === TIPO_DOC.CI || tipo === TIPO_DOC.NIT) && doc !== "" && !soloDigitos(doc)) e.push("numeroDocumento debe ser numérico cuando el tipo de documento es CI o NIT");
  if (b.complemento && b.complemento.trim() !== "" && tipo !== TIPO_DOC.CI) e.push("1011: el complemento solo puede enviarse cuando el tipo de documento es Carnet de Identidad");
  if (exc != null && ![0, 1].includes(Number(exc))) e.push(`codigoExcepcion '${exc}' fuera de los valores admitidos (0 o 1)`);
  if (Number(exc) === 1 && tipo !== TIPO_DOC.NIT) e.push("codigoExcepcion=1 solo aplica cuando el tipo de documento es NIT");
  if (codigoEmision === EMISION.FUERA_LINEA && tipo === TIPO_DOC.NIT && Number(exc) !== 1) e.push("emisión fuera de línea con tipo documento NIT exige codigoExcepcion=1");
  if (esCodigoEspecialSin(doc)) {
    if (tipo !== TIPO_DOC.NIT) e.push(`el código reservado ${doc} debe enviarse con tipo de documento NIT`);
    if (Number(exc) !== 1) e.push(`el código reservado ${doc} debe enviarse con codigoExcepcion=1`);
  }
  return e;
}
