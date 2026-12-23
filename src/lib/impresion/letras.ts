/** Importe en letras al estilo de la factura boliviana: "Ciento veinte 50/100 Bolivianos". */
const U = ["", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"];
const D = ["diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve"];
const V = ["veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve"];
const DM = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const C = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

function menor1000(n: number): string {
  if (n === 100) return "cien";
  const partes: string[] = [];
  if (n >= 100) { partes.push(C[Math.floor(n / 100)]); n %= 100; }
  if (n >= 30) { partes.push(DM[Math.floor(n / 10)] + (n % 10 ? " y " + U[n % 10] : "")); }
  else if (n >= 20) partes.push(V[n - 20]);
  else if (n >= 10) partes.push(D[n - 10]);
  else if (n > 0) partes.push(U[n]);
  return partes.join(" ");
}

/** Delante de "mil" y "millones", «uno» se acorta: veintiún mil, treinta y un millones. */
const apocopar = (texto: string) => texto.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");

function entero(n: number): string {
  if (n === 0) return "cero";
  const millones = Math.floor(n / 1_000_000), miles = Math.floor((n % 1_000_000) / 1000), resto = n % 1000;
  const partes: string[] = [];
  if (millones) partes.push(millones === 1 ? "un millón" : apocopar(entero(millones)) + " millones");
  if (miles) partes.push(miles === 1 ? "mil" : apocopar(menor1000(miles)) + " mil");
  if (resto) partes.push(menor1000(resto));
  return partes.join(" ");
}

export function numeroEnLetras(numero: number | string, moneda = "Bolivianos"): string {
  const valor = Math.round(Math.abs(Number(numero) || 0) * 100) / 100;
  const [ent, dec = "00"] = valor.toFixed(2).split(".");
  const texto = entero(parseInt(ent, 10));
  return `${texto.charAt(0).toUpperCase()}${texto.slice(1)} ${dec}/100 ${moneda}`;
}
