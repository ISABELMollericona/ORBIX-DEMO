import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { dayEnd, dayStart } from "@/lib/analysis-scope";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { sinDuplicar } from "@/lib/offline/servidor";

const entryTypes = ["DIARIO", "APERTURA", "AJUSTE", "CIERRE"];
const pageSize = 100;
const boliviaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" });

const fail = (error: string | undefined, status = 400) => NextResponse.json({ error }, { status });
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const entrySelect = {
  id: true, numero: true, fecha: true, glosa: true, tipoAsiento: true, referencia: true, estado: true,
  detalles: {
    where: { activo: true },
    orderBy: { id: "asc" },
    select: {
      debe: true, haber: true, glosa: true, idCuenta: true,
      cuenta: { select: { codigo: true, nombre: true } },
    },
  },
} satisfies Prisma.LibroDiarioSelect;

function toEntry(entry: Prisma.LibroDiarioGetPayload<{ select: typeof entrySelect }>) {
  const lines = entry.detalles.map((line) => ({
    idCuenta: line.idCuenta,
    cuenta: `${line.cuenta.codigo} - ${line.cuenta.nombre}`,
    glosa: line.glosa ?? "",
    debe: Number(line.debe),
    haber: Number(line.haber),
  }));
  return {
    id: entry.id,
    numero: entry.numero,
    fecha: boliviaDay.format(entry.fecha),
    glosa: entry.glosa ?? "",
    tipoAsiento: entry.tipoAsiento ?? "DIARIO",
    referencia: entry.referencia ?? "",
    estado: entry.estado,
    totalDebe: lines.reduce((total, line) => total + line.debe, 0),
    totalHaber: lines.reduce((total, line) => total + line.haber, 0),
    detalles: lines,
  };
}

// Para listar: en «Todas (consolidado)» se ven los asientos de todas las sucursales.
async function viewBranch(userId: number) {
  const access = await getBranchAccess(userId);
  return access?.consolidated ? { in: access.branchIds } : access?.selectedBranchId ?? 1;
}

async function currentBranch(userId: number) {
  return (await getBranchAccess(userId))?.selectedBranchId ?? 1;
}

export async function GET(request: Request) {
  const access = await requirePermission("contabilidad_librodiario", "VER");
  if ("error" in access) return fail(access.error, access.status);

  const search = new URL(request.url).searchParams;
  const from = dayStart(search.get("desde"));
  const to = dayEnd(search.get("hasta"));
  const term = text(search.get("buscar"));
  const numero = /^\d{1,9}$/.test(term) ? Number(term) : null;
  const page = Math.min(Math.max(Number(search.get("pagina")) || 1, 1), 10_000);
  const where: Prisma.LibroDiarioWhereInput = {
      sucursalId: await viewBranch(access.userId),
      fecha: { gte: from, lte: to },
      tipoAsiento: search.get("tipo") || undefined,
      estado: search.get("estado") || undefined,
      OR: term
        ? [
            { glosa: { contains: term, mode: "insensitive" } },
            { referencia: { contains: term, mode: "insensitive" } },
            ...(numero === null ? [] : [{ numero }]),
          ]
        : undefined,
  };
  const [entries, total] = await Promise.all([
    prisma.libroDiario.findMany({
      where,
      orderBy: [{ fecha: "desc" }, { numero: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: entrySelect,
    }),
    prisma.libroDiario.count({ where }),
  ]);
  return NextResponse.json({ entries: entries.map(toEntry), total });
}

// Registra o modifica (con id) un asiento en borrador, como libroDiarioGuardar de CHAVIX.
async function registrar(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail("Solicitud inválida.");
  const id = body.id ? Number(body.id) : null;
  const access = await requirePermission("contabilidad_librodiario", id ? "EDITAR" : "CREAR");
  if ("error" in access) return fail(access.error, access.status);

  const fecha = text(body.fecha);
  const glosa = text(body.glosa);
  const tipoAsiento = text(body.tipoAsiento) || "DIARIO";
  const referencia = text(body.referencia);
  const day = new Date(`${fecha}T12:00:00-04:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(day.getTime()) || !glosa) return fail("Fecha y Glosa son obligatorios");
  if (glosa.length > 500 || referencia.length > 120) return fail("La glosa o la referencia son demasiado largas.");
  if (!entryTypes.includes(tipoAsiento)) return fail("Tipo de asiento inválido.");

  const input = Array.isArray(body.detalles) ? (body.detalles as Record<string, unknown>[]) : [];
  if (input.length < 2 || input.length > 100) return fail("El asiento debe tener al menos 2 líneas con montos");
  const lines = input.map((line) => ({
    idCuenta: Number(line?.idCuenta),
    glosa: text(line?.glosa) || null,
    debe: Math.round((Number(line?.debe) || 0) * 100),
    haber: Math.round((Number(line?.haber) || 0) * 100),
  }));
  const invalid = lines.some((line) =>
    !Number.isSafeInteger(line.idCuenta) || line.idCuenta <= 0 ||
    line.debe < 0 || line.haber < 0 || line.debe + line.haber === 0 ||
    line.debe > 100_000_000_000 || line.haber > 100_000_000_000);
  if (invalid) return fail("Revisa las cuentas y los montos de cada línea.");

  const debe = lines.reduce((total, line) => total + line.debe, 0);
  const haber = lines.reduce((total, line) => total + line.haber, 0);
  if (debe !== haber) {
    return fail(`El asiento no cuadra. Debe ($${(debe / 100).toFixed(2)}) ≠ Haber ($${(haber / 100).toFixed(2)})`, 422);
  }

  const accountIds = Array.from(new Set(lines.map((line) => line.idCuenta)));
  const [accounts, branchId] = await Promise.all([
    prisma.planCuenta.count({ where: { id: { in: accountIds }, estado: "ACTIVO", esDetalle: true } }),
    currentBranch(access.userId),
  ]);
  if (accounts !== accountIds.length) return fail("Una o más cuentas no existen, están inactivas o no admiten movimientos.");

  const data = { fecha: day, glosa, tipoAsiento, referencia: referencia || null, estado: "BORRADOR" };
  const detail = lines.map((line) => ({
    idCuenta: line.idCuenta,
    glosa: line.glosa,
    debe: new Prisma.Decimal((line.debe / 100).toFixed(2)),
    haber: new Prisma.Decimal((line.haber / 100).toFixed(2)),
  }));

  if (!id) {
    const entry = await prisma.libroDiario.create({
      data: { ...data, sucursalId: branchId, detalles: { create: detail } },
      select: entrySelect,
    });
    return NextResponse.json({ entry: toEntry(entry), message: "Asiento registrado correctamente" }, { status: 201 });
  }

  const current = await prisma.libroDiario.findFirst({ where: { id, sucursalId: branchId }, select: { estado: true } });
  if (!current) return fail("Asiento no encontrado", 404);
  if (current.estado === "APROBADO") return fail("No se puede modificar un asiento aprobado", 422);
  if (current.estado !== "BORRADOR") return fail("No se puede modificar un asiento anulado", 422);
  // El primer paso bloquea el asiento y solo sigue si todavía es borrador.
  const entry = await prisma.$transaction(async (transaction) => {
    const { count } = await transaction.libroDiario.updateMany({ where: { id, estado: "BORRADOR" }, data });
    if (count !== 1) return null;
    await transaction.detalleLibroDiario.updateMany({ where: { idAsiento: id, activo: true }, data: { activo: false } });
    await transaction.detalleLibroDiario.createMany({ data: detail.map((line) => ({ ...line, idAsiento: id })) });
    return transaction.libroDiario.findUniqueOrThrow({ where: { id }, select: entrySelect });
  }, { maxWait: 10_000, timeout: 30_000 });
  if (!entry) return fail("El asiento cambió mientras lo editabas. Vuelve a abrirlo.", 409);
  return NextResponse.json({ entry: toEntry(entry), message: "Asiento actualizado correctamente" });
}

// Aprobar o anular.
export async function PATCH(request: Request) {
  const body = (await request.json().catch(() => null)) as { id?: unknown; accion?: unknown } | null;
  const id = Number(body?.id);
  const accion = body?.accion;
  if (!Number.isSafeInteger(id) || id <= 0 || (accion !== "aprobar" && accion !== "anular")) return fail("Solicitud inválida.");
  const access = await requirePermission("contabilidad_librodiario", accion === "aprobar" ? "APROBAR" : "ANULAR");
  if ("error" in access) return fail(access.error, access.status);

  const entry = await prisma.libroDiario.findFirst({
    where: { id, sucursalId: await currentBranch(access.userId) },
    select: { estado: true },
  });
  if (!entry) return fail("Asiento no encontrado", 404);
  if (accion === "aprobar") {
    if (entry.estado === "APROBADO") return fail("El asiento ya está aprobado", 422);
    if (entry.estado === "ANULADO") return fail("No se puede aprobar un asiento anulado", 422);
  }
  // Aprobar solo si sigue como se leyó: así un asiento anulado no vuelve a «aprobado».
  const { count } = await prisma.libroDiario.updateMany({
    where: { id, estado: accion === "aprobar" ? entry.estado : undefined },
    data: { estado: accion === "aprobar" ? "APROBADO" : "ANULADO" },
  });
  if (count !== 1) return fail("El asiento cambió mientras lo aprobabas. Vuelve a abrirlo.", 409);
  return NextResponse.json({ message: accion === "aprobar" ? "Asiento aprobado correctamente" : "Asiento anulado correctamente" });
}

export const POST = sinDuplicar(registrar);
