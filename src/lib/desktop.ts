// Puente con la aplicación de escritorio (desktop/preload.cjs). En el navegador no existe.
export type PaperFormat = "letter" | "thermal";
type Result = { ok: boolean; error?: string | null; cancelado?: boolean; ruta?: string };
type PrintOptions = { formato: PaperFormat; landscape?: boolean; deviceName?: string };

export type DesktopApi = {
  minimize: () => void;
  maximize: () => void;
  close: () => void;
  listPrinters: () => Promise<{ name: string; isDefault: boolean }[]>;
  discoverNetworkPrinters: () => Promise<{ name: string; host: string; port: number }[]>;
  printSilent: (html: string, options: PrintOptions) => Promise<Result>;
  printCurrent: (options: PrintOptions) => Promise<Result>;
  printHtmlNetwork: (html: string, options: { host: string; port: number; widthMm: number; cutPaper?: boolean; openCashDrawer?: boolean }) => Promise<Result>;
  savePdf: (html: string, options: PrintOptions, name: string) => Promise<Result>;
  shareWhatsappPage: (data: { nombre: string; telefono: string; mensaje: string; formato: PaperFormat }) => Promise<Result>;
};

export function desktopApi(): DesktopApi | null {
  if (typeof window === "undefined") return null;
  return (window as Window & { electronAPI?: DesktopApi }).electronAPI ?? null;
}

const printerKey = (format: PaperFormat) => (format === "thermal" ? "orbix-impresora-ticket" : "orbix-impresora-carta");

export function savedPrinter(format: PaperFormat) {
  return localStorage.getItem(printerKey(format)) ?? "";
}

export function savePrinterChoice(format: PaperFormat, name: string) {
  localStorage.setItem(printerKey(format), name);
}

/** La impresora de tickets elegida en Configuraciones, guardada en este equipo (como en CHAVIX). */
export type TicketPrinter = {
  type: "usb" | "network";
  /** Nombre de la impresora USB en esta computadora. */
  path: string;
  host: string;
  port: number;
  widthMm: 58 | 80;
  offsetMm: number;
  cutPaper: boolean;
  openCashDrawer: boolean;
};

const ticketPrinterKey = "orbix-ticket-config";

export function saveTicketPrinter(config: TicketPrinter) {
  localStorage.setItem(ticketPrinterKey, JSON.stringify(config));
}

export function savedTicketPrinter(): TicketPrinter | null {
  try {
    return JSON.parse(localStorage.getItem(ticketPrinterKey) ?? "null") as TicketPrinter | null;
  } catch {
    return null;
  }
}

/** Manda a la impresora de red solo el ticket en pantalla, con los estilos de la página. */
function printNetworkTicket(api: DesktopApi, ticket: HTMLElement, config: TicketPrinter) {
  const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'), (node) => node.outerHTML).join("");
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8">${styles}</head><body style="background:#fff"><div style="transform:translateX(${config.offsetMm}mm)">${ticket.outerHTML}</div></body></html>`;
  const { host, port, widthMm, cutPaper, openCashDrawer } = config;
  return api.printHtmlNetwork(html, { host, port, widthMm, cutPaper, openCashDrawer });
}

export function desktopNotice(text: string, milliseconds = 3500) {
  document.getElementById("orbix-desktop-notice")?.remove();
  const notice = document.createElement("div");
  notice.id = "orbix-desktop-notice";
  notice.setAttribute("role", "status");
  notice.textContent = text;
  notice.style.cssText =
    "position:fixed;right:16px;bottom:16px;z-index:9999;max-width:420px;padding:10px 14px;border-radius:8px;background:#0f172a;color:#fff;font:600 13px 'Segoe UI',Arial,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.3)";
  document.body.appendChild(notice);
  window.setTimeout(() => notice.remove(), milliseconds);
}

/** Imprime lo que hay en pantalla: directo en el escritorio, con el cuadro del navegador si no. */
export async function printPage(format: PaperFormat = "letter", landscape = false) {
  const api = desktopApi();
  if (!api) {
    window.print();
    return;
  }
  desktopNotice("Enviando a la impresora…");
  const config = format === "thermal" ? savedTicketPrinter() : null;
  const ticket = format === "thermal" ? document.querySelector<HTMLElement>(".sale-ticket") : null;
  let result: Result;
  if (config?.type === "network" && ticket) {
    result = await printNetworkTicket(api, ticket, config);
  } else {
    if (ticket && config?.offsetMm) ticket.style.transform = `translateX(${config.offsetMm}mm)`;
    result = await api.printCurrent({ formato: format, landscape, deviceName: savedPrinter(format) });
    if (ticket) ticket.style.transform = "";
  }
  if (result.ok) {
    desktopNotice("Enviado a la impresora");
    return;
  }
  desktopNotice(`No se pudo imprimir directo: ${result.error ?? "error desconocido"}`, 6000);
  window.print();
}

export async function shareWhatsappDocument(data: { nombre: string; telefono: string; mensaje: string; formato?: PaperFormat }) {
  const api = desktopApi();
  if (!api) return false;
  desktopNotice("Preparando el PDF para WhatsApp. No muevas el mouse…", 8000);
  const result = await api.shareWhatsappPage({ ...data, formato: data.formato ?? "letter" });
  desktopNotice(result.ok ? "PDF adjuntado en WhatsApp: revisa y envía" : result.error ?? "No se pudo enviar por WhatsApp", 8000);
  return true;
}
