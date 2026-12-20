import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { runLocked } from "@/lib/admin-lock";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

// Contador propio de facturas SIAT (réplica de CHAVIX NumeracionFacturaService):
// una clave por ambiente en `configuraciones`: siat_ultimo_numero_factura_{ambiente} = ÚLTIMO número usado.
const PREFIX = "siat_ultimo_numero_factura_";
const HISTORY_KEY = "siat_numeracion_historial";

type HistoryEntry = { fecha: string; usuario: string; ambiente: number; anterior: number | null; nuevo: number };

async function activeEnvironment(): Promise<number> {
  const config = await prisma.siatConfig.findFirst({ orderBy: { id: "asc" }, select: { codigoAmbiente: true } });
  return config?.codigoAmbiente === 1 ? 1 : 2;
}

// Mayor número F-xxxxxx ya usado por facturas del ambiente (0 si no hay).
// Solo el ambiente activo tiene facturas locales identificables.
async function highestUsed(environment: number, active: number, database: Prisma.TransactionClient = prisma): Promise<number> {
  if (environment !== active) return 0;
  const rows = await database.factura.findMany({ where: { numeroFactura: { startsWith: "F-" } }, select: { numeroFactura: true } });
  let max = 0;
  for (const row of rows) {
    const match = /^F-(\d+)$/.exec(row.numeroFactura ?? "");
    if (match) max = Math.max(max, Number(match[1]));
  }
  return max;
}

async function readHistory(): Promise<HistoryEntry[]> {
  const row = await prisma.configuracion.findUnique({ where: { clave: HISTORY_KEY } });
  try {
    const parsed: unknown = JSON.parse(row?.valor || "[]");
    return Array.isArray(parsed) ? (parsed as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export async function GET() {
  const access = await requirePermission(["configuraciones", "siat"], "VER");
  if ("error" in access) return NextResponse.json({ success: false, message: access.error }, { status: access.status });
  const edit = await requirePermission(["configuraciones", "siat"], "EDITAR");
  const active = await activeEnvironment();
  const rows = await prisma.configuracion.findMany({ where: { clave: { in: [`${PREFIX}1`, `${PREFIX}2`] } } });
  const ambientes = [];
  for (const [ambiente, nombre] of [[2, "Pruebas / Piloto"], [1, "Producción"]] as const) {
    const mayor = await highestUsed(ambiente, active);
    const stored = rows.find((row) => row.clave === `${PREFIX}${ambiente}`)?.valor;
    const ultimo = stored === undefined || stored === "" ? mayor : Number(stored);
    ambientes.push({ ambiente, nombre, activo: ambiente === active, ultimo, proximo: ultimo + 1, mayor_usado: mayor });
  }
  const historial = (await readHistory()).reverse().slice(0, 10);
  return NextResponse.json({ success: true, ambientes, historial, puede_editar: !("error" in edit) });
}

export async function POST(request: Request) {
  const access = await requirePermission(["configuraciones", "siat"], "EDITAR");
  if ("error" in access) return NextResponse.json({ success: false, message: access.error }, { status: access.status });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ success: false, message: "Solicitud inválida." }, { status: 400 }); }
  const data = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const ambiente = data.ambiente;
  const ultimo = data.ultimo;
  const errores: string[] = [];
  if (ambiente !== 1 && ambiente !== 2) errores.push("Ambiente inválido.");
  if (typeof ultimo !== "number" || !Number.isInteger(ultimo)) errores.push("El último número es obligatorio y debe ser un entero.");
  else if (ultimo < 0 || ultimo > 2_000_000_000) errores.push("El último número debe ser un entero entre 0 y 2.000.000.000.");
  const active = await activeEnvironment();
  if (errores.length) return NextResponse.json({ success: false, message: "No se guardó nada.", errores }, { status: 422 });

  const key = `${PREFIX}${ambiente}`;
  const user = await prisma.usuario.findUnique({ where: { id: access.userId }, select: { nombre: true } });
  const conflict = await runLocked("orbix:numeracion-facturas", async (tx) => {
    const used = await highestUsed(ambiente as number, active, tx);
    if ((ultimo as number) < used) return `Ya existen facturas de este ambiente hasta el número ${used}: el último número no puede ser menor (se repetirían números).`;
    const previous = await tx.configuracion.findUnique({ where: { clave: key } });
    await tx.configuracion.upsert({
      where: { clave: key },
      update: { valor: String(ultimo) },
      create: { clave: key, valor: String(ultimo), grupo: "facturacion", tipo: "numero" },
    });
    const historyRow = await tx.configuracion.findUnique({ where: { clave: HISTORY_KEY } });
    let history: HistoryEntry[] = [];
    try { const parsed: unknown = JSON.parse(historyRow?.valor || "[]"); if (Array.isArray(parsed)) history = parsed as HistoryEntry[]; } catch { /* historial corrupto: se reinicia */ }
    history.push({
      fecha: new Date().toLocaleString("sv-SE", { timeZone: "America/La_Paz" }),
      usuario: user?.nombre ?? String(access.userId),
      ambiente: ambiente as number,
      anterior: previous && previous.valor !== "" ? Number(previous.valor) : null,
      nuevo: ultimo as number,
    });
    const value = JSON.stringify(history.slice(-50));
    await tx.configuracion.upsert({
      where: { clave: HISTORY_KEY },
      update: { valor: value },
      create: { clave: HISTORY_KEY, valor: value, grupo: "facturacion", tipo: "texto" },
    });
    return null;
  });
  if (conflict) return NextResponse.json({ success: false, message: "No se guardó nada.", errores: [conflict] }, { status: 422 });
  return NextResponse.json({ success: true, message: `Último número de factura guardado. La próxima factura será la ${(ultimo as number) + 1}.`, ultimo, proximo: (ultimo as number) + 1 });
}
