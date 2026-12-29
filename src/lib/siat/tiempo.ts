/** Hora de Bolivia (UTC-4 fijo, sin horario de verano). El SIN trabaja con esta hora. */
const OFFSET_MS = -4 * 3600_000;
const p = (n: number, l = 2) => String(n).padStart(l, "0");

export function aLaPaz(d: Date = new Date()): Date {
  return new Date(d.getTime() + OFFSET_MS); // usar getters UTC sobre el resultado
}
/** YYYY-MM-DDTHH:mm:ss.SSS en hora de La Paz (formato fechaEmision / fechaEnvio del SIN). */
export function fechaSiat(d: Date = new Date()): string {
  const x = aLaPaz(d);
  return `${x.getUTCFullYear()}-${p(x.getUTCMonth() + 1)}-${p(x.getUTCDate())}T${p(x.getUTCHours())}:${p(x.getUTCMinutes())}:${p(x.getUTCSeconds())}.${p(x.getUTCMilliseconds(), 3)}`;
}
/** YYYYMMDDHHmmssSSS en hora de La Paz (campo de fecha del CUF, 17 dígitos). */
export function fechaCuf(d: Date = new Date()): string {
  const x = aLaPaz(d);
  return `${x.getUTCFullYear()}${p(x.getUTCMonth() + 1)}${p(x.getUTCDate())}${p(x.getUTCHours())}${p(x.getUTCMinutes())}${p(x.getUTCSeconds())}${p(x.getUTCMilliseconds(), 3)}`;
}
/** Convierte un string de fecha del SIN (hora local Bolivia, sin zona) a Date UTC real. */
export function parseFechaSiat(s: string | null | undefined): Date | null {
  if (!s) return null;
  const t = String(s).trim();
  if (/[zZ]|[+-]\d\d:?\d\d$/.test(t)) return new Date(t);
  const d = new Date(t.replace(" ", "T") + "Z");
  return isNaN(d.getTime()) ? null : new Date(d.getTime() - OFFSET_MS);
}
