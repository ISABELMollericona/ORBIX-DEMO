/** Port exacto de App\Helpers\NumeroEnLetras::convertir ("Ciento veinte 50/100"). */
const U = ["", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"];
const D = ["diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve"];
const DM = ["", "", "veinte", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const C = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

function menor1000(n: number): string {
  let r = "";
  const c = Math.floor(n / 100);
  if (c > 0) { r = C[c]; n = n % 100; if (n > 0) r += " "; }
  if (n >= 20) { r += DM[Math.floor(n / 10)]; if (n % 10 > 0) r += " y " + U[n % 10]; }
  else if (n >= 10) r += D[n - 10];
  else if (n > 0) r += U[n];
  return r.trim();
}
function grupos(n: number): string {
  if (n === 0) return "";
  const esc = ["", "mil", "millón", "mil millones", "billón"];
  const g: string[] = [];
  let i = 0;
  while (n > 0 && i < esc.length) {
    const grupo = n % 1000;
    if (grupo !== 0) {
      const p = menor1000(grupo);
      if (i > 0 && esc[i] === "mil") g.push(grupo === 1 ? "mil" : p + " mil");
      else if (i > 0) g.push(p + " " + (grupo > 1 && i === 2 ? "millones" : esc[i]));
      else g.push(p);
    }
    n = Math.floor(n / 1000);
    i++;
  }
  return g.reverse().join(" ");
}
export function numeroEnLetras(numero: number | string): string {
  const [ent, dec = "00"] = (Number(numero) || 0).toFixed(2).split(".");
  const e = parseInt(ent, 10);
  const t = e === 0 ? "cero" : grupos(e);
  return t.charAt(0).toUpperCase() + t.slice(1).trim() + " " + dec.slice(0, 2) + "/100";
}
