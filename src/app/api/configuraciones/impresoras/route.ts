import { isIP } from "node:net";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { runLocked } from "@/lib/admin-lock";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const profilePrefix = "printer-profile:";
const defaultKey = "printer-default-id";
const printersLock = "orbix:impresoras";
const profileIdPattern = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const connectionTypes = ["usb", "network", "serial"] as const;
type ConnectionType = (typeof connectionTypes)[number];

type PrinterProfile = {
  id: string;
  name: string;
  type: ConnectionType;
  path: string | null;
  host: string | null;
  port: number | null;
  widthMm: 58 | 80;
  horizontalOffsetMm: number;
  cutPaper: boolean;
  openCashDrawer: boolean;
  isDefault: boolean;
};

class PrinterConfigError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isConnectionType(value: unknown): value is ConnectionType {
  return typeof value === "string" && connectionTypes.some((type) => type === value);
}

function isProfileId(value: unknown): value is string {
  return typeof value === "string" && profileIdPattern.test(value);
}

function parseStoredProfile(value: string, id: string, defaultId: string | null): PrinterProfile {
  const parsed: unknown = JSON.parse(value);
  if (
    !isRecord(parsed) ||
    typeof parsed.name !== "string" ||
    !isConnectionType(parsed.type) ||
    (parsed.path !== undefined && parsed.path !== null && typeof parsed.path !== "string") ||
    (parsed.host !== undefined && parsed.host !== null && typeof parsed.host !== "string") ||
    (parsed.port !== undefined && parsed.port !== null && typeof parsed.port !== "number") ||
    (parsed.widthMm !== 58 && parsed.widthMm !== 80) ||
    (parsed.horizontalOffsetMm !== undefined &&
      (typeof parsed.horizontalOffsetMm !== "number" ||
        !Number.isFinite(parsed.horizontalOffsetMm) ||
        parsed.horizontalOffsetMm < -4 ||
        parsed.horizontalOffsetMm > 4 ||
        !Number.isInteger(parsed.horizontalOffsetMm * 2)))
  ) {
    throw new Error(`Perfil de impresora inválido en configuración: ${id}`);
  }
  return {
    id,
    name: parsed.name,
    type: parsed.type,
    path: typeof parsed.path === "string" ? parsed.path : null,
    host: typeof parsed.host === "string" ? parsed.host : null,
    port: typeof parsed.port === "number" ? parsed.port : null,
    widthMm: parsed.widthMm,
    horizontalOffsetMm: typeof parsed.horizontalOffsetMm === "number" ? parsed.horizontalOffsetMm : 0,
    // Valores por defecto de CHAVIX: cortar papel sí, abrir cajón no.
    cutPaper: parsed.cutPaper !== false,
    openCashDrawer: parsed.openCashDrawer === true,
    isDefault: id === defaultId,
  };
}

export async function GET(request: Request) {
  const defaultWidthOnly = new URL(request.url).searchParams.get("defaultWidth") === "1";
  const access = await requirePermission(defaultWidthOnly ? "cotizaciones" : "configuraciones", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  if (defaultWidthOnly) {
    try {
      const defaultRow = await prisma.configuracion.findUnique({
        where: { clave: defaultKey },
        select: { valor: true },
      });
      if (!defaultRow?.valor) return NextResponse.json({ widthMm: 80, configured: false });
      const profileRow = await prisma.configuracion.findUnique({
        where: { clave: `${profilePrefix}${defaultRow.valor}` },
        select: { valor: true },
      });
      if (!profileRow) {
        console.error("El perfil de impresora predeterminado no existe.", defaultRow.valor);
        return NextResponse.json({ error: "No se pudo cargar el ancho de papel configurado." }, { status: 500 });
      }
      const profile = parseStoredProfile(profileRow.valor, defaultRow.valor, defaultRow.valor);
      return NextResponse.json({
        widthMm: profile.widthMm,
        horizontalOffsetMm: profile.horizontalOffsetMm,
        configured: true,
      });
    } catch (error) {
      console.error("No se pudo cargar el ancho de papel predeterminado.", error);
      return NextResponse.json({ error: "No se pudo cargar el ancho de papel configurado." }, { status: 500 });
    }
  }

  const [rows, defaultRow] = await Promise.all([
    prisma.configuracion.findMany({
      where: { clave: { startsWith: profilePrefix } },
      orderBy: { clave: "asc" },
      select: { clave: true, valor: true },
    }),
    prisma.configuracion.findUnique({ where: { clave: defaultKey }, select: { valor: true } }),
  ]);
  const defaultId = defaultRow?.valor ?? null;
  const printers = rows.map((row) =>
    parseStoredProfile(row.valor, row.clave.slice(profilePrefix.length), defaultId),
  );
  return NextResponse.json({ printers, defaultId });
}

export async function POST(request: Request) {
  const access = await requirePermission("configuraciones", "EDITAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud JSON inválida." }, { status: 400 });
  }
  const printerIdValue = isRecord(body) ? body["printerId"] : undefined;
  if (isRecord(body) && body.action === "DETECT") {
    const agentToken = process.env.ORBIX_PRINTER_AGENT_TOKEN;
    if (!agentToken || agentToken.length < 32) {
      return NextResponse.json({ error: "El agente local no está configurado." }, { status: 503 });
    }
    try {
      const agentResponse = await fetch(`http://127.0.0.1:${process.env.ORBIX_PRINTER_AGENT_PORT || "17841"}/printers`, {
        headers: { Authorization: `Bearer ${agentToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      });
      const agentResult = await agentResponse.json() as { error?: string; printers?: unknown };
      if (!agentResponse.ok) {
        return NextResponse.json({ error: agentResult.error || "No se pudieron detectar las impresoras." }, { status: 502 });
      }
      if (!Array.isArray(agentResult.printers) || !agentResult.printers.every((name) => typeof name === "string")) {
        return NextResponse.json({ error: "El agente devolvió una lista de impresoras inválida." }, { status: 502 });
      }
      return NextResponse.json({ printers: agentResult.printers });
    } catch (error) {
      return NextResponse.json({
        error: error instanceof Error && error.name === "TimeoutError"
          ? "El agente local no respondió a tiempo."
          : "No hay conexión con el agente local.",
      }, { status: 503 });
    }
  }
  if (isRecord(body) && body.action === "TEST") {
    if (typeof printerIdValue !== "string" || !isProfileId(printerIdValue)) {
      return NextResponse.json({ error: "Perfil de impresora inválido." }, { status: 400 });
    }
    const profileRow = await prisma.configuracion.findUnique({
      where: { clave: `${profilePrefix}${printerIdValue.toLowerCase()}` },
      select: { valor: true },
    });
    if (!profileRow) return NextResponse.json({ error: "El perfil no existe." }, { status: 404 });
    const profile = parseStoredProfile(profileRow.valor, printerIdValue.toLowerCase(), null);
    const agentToken = process.env.ORBIX_PRINTER_AGENT_TOKEN;
    if (!agentToken || agentToken.length < 32) {
      return NextResponse.json({ error: "El agente local no está configurado." }, { status: 503 });
    }
    const text = "ORBIX\nPRUEBA DE IMPRESIÓN\n\nPerfil: " + profile.name + "\n" +
      "Conexión: " + profile.type + "\nPapel: " + profile.widthMm + " mm\n";
    let agentBody: Record<string, unknown>;
    if (profile.type === "network") {
      agentBody = { type: "network", host: profile.host, port: profile.port, text };
    } else {
      agentBody = { type: "windows", printer: profile.path, text };
    }
    try {
      const agentResponse = await fetch(`http://127.0.0.1:${process.env.ORBIX_PRINTER_AGENT_PORT || "17841"}/print`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${agentToken}` },
        body: JSON.stringify(agentBody),
        signal: AbortSignal.timeout(8_000),
      });
      const agentResult = await agentResponse.json() as { error?: string };
      if (!agentResponse.ok) return NextResponse.json({ error: agentResult.error || "El agente no pudo imprimir." }, { status: 502 });
      return NextResponse.json({ ok: true });
    } catch (error) {
      return NextResponse.json({
        error: error instanceof Error && error.name === "TimeoutError"
          ? "El agente local no respondió a tiempo."
          : "No hay conexión con el agente local.",
      }, { status: 503 });
    }
  }
  if (!isRecord(body) || (body.action !== "SAVE" && body.action !== "TEST")) {
    return NextResponse.json({ error: "La acción solicitada no es válida." }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const type = isConnectionType(body.type) ? body.type : null;
  const path = typeof body.path === "string" ? body.path.trim() : "";
  const host = typeof body.host === "string" ? body.host.trim() : "";
  const port = body.port === undefined || body.port === null || body.port === "" ? 9100 : Number(body.port);
  const widthMm = body.widthMm === 80 ? 80 : body.widthMm === 58 ? 58 : null;
  const horizontalOffsetMm = body.horizontalOffsetMm === undefined ? 0 : body.horizontalOffsetMm;
  const isDefault = body.isDefault === true;
  const cutPaper = body.cutPaper !== false;
  const openCashDrawer = body.openCashDrawer === true;
  const requestedId = body.id === undefined ? randomUUID() : body.id;

  if (
    !isProfileId(requestedId) ||
    name.length < 2 ||
    name.length > 80 ||
    /[\u0000-\u001f]/.test(name) ||
    !type ||
    widthMm === null ||
    typeof horizontalOffsetMm !== "number" ||
    !Number.isFinite(horizontalOffsetMm) ||
    horizontalOffsetMm < -4 ||
    horizontalOffsetMm > 4 ||
    !Number.isInteger(horizontalOffsetMm * 2) ||
    (body.isDefault !== undefined && typeof body.isDefault !== "boolean") ||
    (type === "network" && (!isIP(host) || !Number.isSafeInteger(port) || port < 1 || port > 65535)) ||
    ((type === "usb" || type === "serial") && (path.length < 1 || path.length > 160 || /[\u0000-\u001f]/.test(path)))
  ) {
    return NextResponse.json({ error: "Revisa nombre, conexión, dirección y ancho de papel de la impresora." }, { status: 400 });
  }

  const id = requestedId.toLowerCase();
  const profileKey = `${profilePrefix}${id}`;
  const storedProfile = {
    name,
    type,
    path: type === "network" ? null : path,
    host: type === "network" ? host : null,
    port: type === "network" ? port : null,
    widthMm,
    horizontalOffsetMm,
    cutPaper,
    openCashDrawer,
  };

  try {
    await runLocked(printersLock, async (transaction) => {
      const profiles = await transaction.configuracion.findMany({
        where: { clave: { startsWith: profilePrefix } },
        select: { clave: true, valor: true },
      });
      if (!profiles.some((profile) => profile.clave === profileKey) && profiles.length >= 50) {
        throw new PrinterConfigError("Se alcanzó el límite de 50 perfiles de impresora.", 409);
      }
      const normalizedName = name.toLocaleLowerCase("es");
      const duplicateName = profiles.some((profile) => {
        if (profile.clave === profileKey) return false;
        const current: unknown = JSON.parse(profile.valor);
        return isRecord(current) && typeof current.name === "string" &&
          current.name.trim().toLocaleLowerCase("es") === normalizedName;
      });
      if (duplicateName) throw new PrinterConfigError("Ya existe una impresora con ese nombre.", 409);

      await transaction.configuracion.upsert({
        where: { clave: profileKey },
        update: { valor: JSON.stringify(storedProfile), grupo: "impresoras", tipo: "json" },
        create: { clave: profileKey, valor: JSON.stringify(storedProfile), grupo: "impresoras", tipo: "json" },
      });
      const currentDefault = await transaction.configuracion.findUnique({
        where: { clave: defaultKey },
        select: { valor: true },
      });
      if (isDefault) {
        await transaction.configuracion.upsert({
          where: { clave: defaultKey },
          update: { valor: id, grupo: "impresoras", tipo: "text" },
          create: { clave: defaultKey, valor: id, grupo: "impresoras", tipo: "text" },
        });
      } else if (currentDefault?.valor === id) {
        await transaction.configuracion.update({ where: { clave: defaultKey }, data: { valor: "" } });
      }
    });
  } catch (error) {
    if (error instanceof PrinterConfigError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }

  return NextResponse.json({ ok: true, id });
}

export async function DELETE(request: Request) {
  const access = await requirePermission("configuraciones", "EDITAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const id = new URL(request.url).searchParams.get("id");
  if (!isProfileId(id)) return NextResponse.json({ error: "El identificador de impresora no es válido." }, { status: 400 });

  const profileKey = `${profilePrefix}${id}`;
  const deleted = await runLocked(printersLock, async (transaction) => {
    const profile = await transaction.configuracion.findUnique({ where: { clave: profileKey }, select: { id: true } });
    if (!profile) return false;
    const currentDefault = await transaction.configuracion.findUnique({
      where: { clave: defaultKey },
      select: { valor: true },
    });
    // Se guarda con otra clave: deja de aparecer pero no se pierde.
    await transaction.configuracion.update({ where: { clave: profileKey }, data: { clave: `inactiva:${profileKey}:${Date.now()}` } });
    if (currentDefault?.valor === id) {
      const replacement = await transaction.configuracion.findFirst({
        where: { clave: { startsWith: profilePrefix } },
        orderBy: { clave: "asc" },
        select: { clave: true },
      });
      if (replacement) {
        await transaction.configuracion.update({ where: { clave: defaultKey }, data: { valor: replacement.clave.slice(profilePrefix.length) } });
      } else {
        await transaction.configuracion.update({ where: { clave: defaultKey }, data: { valor: "" } });
      }
    }
    return true;
  });
  if (!deleted) return NextResponse.json({ error: "La impresora no existe." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
