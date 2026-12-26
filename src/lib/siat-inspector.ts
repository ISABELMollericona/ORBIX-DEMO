import { decryptSiatCredential, isSiatCredentialEncrypted } from "@/lib/siat-credentials";
import type { Prisma } from "@prisma/client";

// Utilidades compartidas por las APIs del Monitor de Envíos SIAT (/api/siat/inspector/*).

export function summarizeResponse(value: Prisma.JsonValue | null): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  for (const key of ["mensaje", "message", "descripcion", "codigoDescripcion", "error"]) {
    const item = value[key];
    if (typeof item === "string" && item.trim()) return item.trim().slice(0, 300);
  }
  const messages = value.mensajesList;
  if (Array.isArray(messages)) {
    const text = messages
      .map((item) => item && typeof item === "object" && !Array.isArray(item)
        ? [item.descripcion, item.message, item.mensaje].find((entry) => typeof entry === "string")
        : null)
      .filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0)
      .join(" · ");
    return text ? text.slice(0, 300) : null;
  }
  return null;
}

// Equivalente al "estado general" de CHAVIX (error / completada / pendiente).
export function estadoGeneral(estado: string): "error" | "completada" | "pendiente" {
  if (estado === "ERROR" || estado === "RECHAZADA") return "error";
  if (estado === "ENVIADA" || estado === "ACEPTADA" || estado === "VALIDADA") return "completada";
  return "pendiente";
}

// Mensaje de error solo cuando el envío terminó en error/rechazo (como "mensaje_error" de CHAVIX).
export function errorMessage(estado: string, value: Prisma.JsonValue | null): string | null {
  return estado === "ERROR" || estado === "RECHAZADA" ? summarizeResponse(value) : null;
}

const dateFormat = new Intl.DateTimeFormat("es-BO", {
  day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  timeZone: "America/La_Paz",
});
const timeFormat = new Intl.DateTimeFormat("es-BO", {
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  timeZone: "America/La_Paz",
});

// d/m/Y H:i:s
export function formatDateTime(date: Date | null): string | null {
  if (!date) return null;
  return dateFormat.format(date).replace(",", "");
}

// H:i:s
export function formatTime(date: Date | null): string | null {
  return date ? timeFormat.format(date) : null;
}

export function ambienteLabel(ambiente: number) {
  return ambiente === 1 ? "PRODUCCIÓN" : "PILOTO / CERTIFICACIÓN";
}

export function wsdlCompraVenta(ambiente: number) {
  return ambiente === 1
    ? "https://siat.impuestos.gob.bo/v2/ServicioFacturacionCompraVenta?wsdl"
    : "https://pilotosiatservicios.impuestos.gob.bo/v2/ServicioFacturacionCompraVenta?wsdl";
}

// Indenta un XML guardado en una sola línea (como hace CHAVIX con DOMDocument).
export function prettyXml(xml: string): string {
  if (xml.slice(0, 200).includes("\n")) return xml;
  const parts = xml.replace(/>\s*</g, ">\n<").split("\n");
  let depth = 0;
  return parts.map((line) => {
    if (/^<\//.test(line)) depth = Math.max(0, depth - 1);
    const out = "  ".repeat(depth) + line;
    if (/^<[^!?/][^>]*[^/]>$/.test(line) && !/<\/[^>]+>$/.test(line)) depth += 1;
    return out;
  }).join("\n");
}

export function plainCredential(value: string | null | undefined): string {
  if (!value) return "";
  try { return isSiatCredentialEncrypted(value) ? decryptSiatCredential(value) : value; } catch { return ""; }
}

export function maskCredential(value: string | null | undefined): string | null {
  const text = plainCredential(value);
  return text ? `${text.slice(0, 4)}••••` : null;
}
