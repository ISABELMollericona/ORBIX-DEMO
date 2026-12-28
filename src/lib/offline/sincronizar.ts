// Envía los pendientes cuando vuelve la conexión y avisa a la pantalla si hay conexión o no.
import { cambioEvento, guardarEnvio, listarEnvios, recordarUsuario, usuarioActual } from "./cola";
import { operaciones } from "./operaciones";
import { operacionesVentas } from "./operaciones-ventas";
import type { Envio, Operacion } from "./tipos";

export type EstadoConexion = { conectado: boolean; necesitaSesion: boolean; enviando: boolean };

export const conexionEvento = "orbix-conexion";
let estado: EstadoConexion = { conectado: true, necesitaSesion: false, enviando: false };
export const estadoConexion = () => estado;

function cambiar(parte: Partial<EstadoConexion>) {
  const next = { ...estado, ...parte };
  if (next.conectado === estado.conectado && next.necesitaSesion === estado.necesitaSesion && next.enviando === estado.enviando) return;
  estado = next;
  window.dispatchEvent(new Event(conexionEvento));
}

let original: typeof window.fetch;

export async function comprobarConexion() {
  try {
    const response = await original("/api/salud", { cache: "no-store", signal: AbortSignal.timeout(8_000) });
    const result = (await response.json()) as { ok?: boolean; userId?: number | null };
    if (!response.ok || !result.ok) throw new Error();
    if (result.userId) recordarUsuario(result.userId);
    cambiar({ conectado: true, necesitaSesion: !result.userId });
    return true;
  } catch {
    cambiar({ conectado: false });
    return false;
  }
}

/** ¿La respuesta dice que no se llegó a la base? (500 puede ser otra cosa: se comprueba). */
async function sinServicio(response: Response) {
  if ([502, 503, 504].includes(response.status)) return true;
  return response.status === 500 && !(await comprobarConexion());
}

let running = false;

export async function sincronizar() {
  if (running) return;
  running = true;
  try {
    const send = async () => {
      const pendientes = async () => (await listarEnvios()).filter((envio) => envio.estado === "pendiente" && envio.usuarioId === usuarioActual());
      // Siempre se comprueba: así se sabe cuándo volvió la conexión.
      if (!(await comprobarConexion()) || estado.necesitaSesion) return;
      const queue = await pendientes();
      if (queue.length === 0) return;
      cambiar({ enviando: true });
      for (const envio of queue) {
        let response: Response;
        try {
          response = await original(envio.url, { method: envio.metodo, headers: envio.headers, body: envio.body });
        } catch {
          cambiar({ conectado: false });
          return;
        }
        if (response.status === 401) return cambiar({ necesitaSesion: true });
        if (await sinServicio(response)) return cambiar({ conectado: false });
        const text = await response.text();
        if (response.ok) {
          await guardarEnvio({ ...envio, estado: "enviado", error: undefined, respuesta: text });
          continue;
        }
        let result: { error?: string; code?: string } = {};
        try { result = JSON.parse(text) as typeof result; } catch { /* la respuesta no era JSON */ }
        if (result.code === "EN_CURSO") return;
        await guardarEnvio({ ...envio, estado: "error", error: result.error || `El servidor no lo aceptó (${response.status}).` });
      }
    };
    // Una sola pestaña envía a la vez.
    if (navigator.locks) await navigator.locks.request("orbix-envio", send);
    else await send();
  } finally {
    running = false;
    cambiar({ enviando: false });
  }
}

const todas = (): Operacion[] => [...operacionesVentas, ...operaciones];

function parse(body: string) {
  try {
    const value = JSON.parse(body) as unknown;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const newId = () => window.crypto.randomUUID?.() ?? [Date.now(), Math.random(), Math.random()].map((part) => part.toString(36).replace(".", "")).join("-");

async function encolar(operacion: Operacion, body: Record<string, unknown>, envio: Envio) {
  const extra = (await operacion.respuesta?.(body)) ?? {};
  await guardarEnvio(envio);
  return new Response(JSON.stringify({ ...extra, offline: true }), { status: 202, headers: { "Content-Type": "application/json" } });
}

function interceptar() {
  window.fetch = async (input, init) => {
    const method = init?.method?.toUpperCase() ?? "GET";
    if (method === "GET" || typeof input !== "string" || !input.startsWith("/api/") || typeof init?.body !== "string") {
      return original(input, init);
    }
    const path = input.split("?")[0];
    const body = parse(init.body);
    const operacion = body && todas().find((item) => item.metodo === method && item.ruta.test(path) && (item.aplica?.(body) ?? true));
    const usuarioId = usuarioActual();
    if (!operacion || !body || !usuarioId) return original(input, init);

    const headers = new Headers(init.headers);
    const id = headers.get("x-orbix-envio") ?? (typeof body.requestId === "string" ? body.requestId : newId());
    headers.set("x-orbix-envio", id);
    headers.set("x-orbix-usuario", String(usuarioId));
    const creado = new Date().toISOString();
    const envio: Envio = {
      id, usuarioId, creado, metodo: method, url: input, body: init.body, titulo: operacion.titulo(body), estado: "pendiente",
      headers: { ...Object.fromEntries(headers), "x-orbix-ocurrido": creado },
    };

    if (!estado.conectado || !navigator.onLine) return encolar(operacion, body, envio);
    let response: Response;
    try {
      response = await original(input, { ...init, headers });
    } catch (error) {
      if (init.signal?.aborted) throw error;
      cambiar({ conectado: false });
      return encolar(operacion, body, envio);
    }
    if (await sinServicio(response)) {
      cambiar({ conectado: false });
      return encolar(operacion, body, envio);
    }
    return response;
  };
}

let started = false;

/** Se llama una vez al cargar la aplicación. */
export function iniciarSinConexion() {
  if (started || typeof window === "undefined") return;
  started = true;
  original = window.fetch.bind(window);
  interceptar();
  window.addEventListener("online", () => void sincronizar());
  window.addEventListener("offline", () => cambiar({ conectado: false }));
  window.addEventListener("focus", () => void sincronizar());
  window.addEventListener(cambioEvento, () => { if (estado.conectado) void sincronizar(); });
  window.setInterval(() => void sincronizar(), 15_000);
  void sincronizar();
}
