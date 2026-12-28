import { ipDePeticion } from "@/lib/auditoria-utils";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

type BankType = "DEPOSITO" | "RETIRO";
type ParsedBankRow = {
  fecha: Date;
  referencia: string | null;
  concepto: string;
  monto: number;
  tipo: BankType;
  hashImportacion: string;
};

class ReconciliationError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ReconciliationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function parseDate(value: string | null): Date | null {
  if (!value) return null;
  let year: number;
  let month: number;
  let day: number;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const local = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (local) {
    day = Number(local[1]);
    month = Number(local[2]);
    year = Number(local[3]);
  } else {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (quoted) throw new ReconciliationError("El archivo CSV contiene comillas sin cerrar.", 400);
  if (field.length || row.length) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  }
  return rows;
}

function normalizeHeader(value: string): string {
  return value.trim().toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function parseCsvRows(csv: string, branchId: number, account: string): ParsedBankRow[] {
  const rows = parseCsv(csv.replace(/^\uFEFF/, ""));
  if (rows.length < 2 || rows.length > 5_001) {
    throw new ReconciliationError("El CSV debe contener encabezados y entre 1 y 5.000 movimientos.", 400);
  }
  const headers = rows[0].map(normalizeHeader);
  if (
    !headers[0].includes("transaccion") ||
    !(headers[1].includes("descripcion") || headers[1].includes("concepto")) ||
    !(headers[2].includes("monto") || headers[2].includes("importe")) ||
    !(headers[3].includes("tipo") || headers[3].includes("movimiento")) ||
    !(headers[4].includes("fecha"))
  ) {
    throw new ReconciliationError("Usa las columnas en este orden: Transacción, Descripción, Monto, Tipo, Fecha.", 400);
  }

  const rowsWithinFile = new Set<string>();
  return rows.slice(1).map((cells, index) => {
    if (cells.length !== 5) throw new ReconciliationError(`La fila ${index + 2} debe tener exactamente cinco columnas.`, 400);
    const [referenceValue, conceptValue, amountValue, typeValue, dateValue] = cells.map((cell) => cell.trim());
    const concept = conceptValue.slice(0, 250);
    const amountText = amountValue.replace(/^(BOB|BS\.?)\s*/i, "");
    const amount = Number(amountText);
    const normalizedType = normalizeHeader(typeValue).toUpperCase();
    const type: BankType | null =
      normalizedType === "DEPOSITO" || normalizedType === "INGRESO" ? "DEPOSITO" :
        normalizedType === "RETIRO" || normalizedType === "EGRESO" ? "RETIRO" : null;
    const date = parseDate(dateValue);
    if (!concept || concept.length < 3 || !/^\d{1,9}(?:\.\d{1,2})?$/.test(amountText) ||
        !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000 || !type || !date ||
        referenceValue.length > 100) {
      throw new ReconciliationError(`La fila ${index + 2} tiene una fecha, monto, tipo o descripción inválidos.`, 400);
    }
    const reference = referenceValue || null;
    const canonical = JSON.stringify([
      branchId, account, date.toISOString().slice(0, 10), reference, concept, amount.toFixed(2), type,
    ]);
    const hashImportacion = createHash("sha256").update(canonical).digest("hex");
    if (rowsWithinFile.has(hashImportacion)) return null;
    rowsWithinFile.add(hashImportacion);
    return { fecha: date, referencia: reference, concepto: concept, monto: amount, tipo: type, hashImportacion };
  }).filter((row): row is ParsedBankRow => row !== null);
}

function parseIsoQuery(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

export async function GET(request: Request) {
  const access = await requirePermission("finanzas", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const search = new URL(request.url).searchParams;
  const fromValue = search.get("desde");
  const toValue = search.get("hasta");
  const from = fromValue ? parseIsoQuery(fromValue) : null;
  const to = toValue ? parseIsoQuery(toValue) : null;
  if ((fromValue && !from) || (toValue && !to) || (from && to && to < from) ||
      (from && to && to.getTime() - from.getTime() > 366 * 24 * 60 * 60 * 1000)) {
    return NextResponse.json({ error: "El rango de fechas no es válido (máximo 367 días)." }, { status: 400 });
  }
  const branchParam = search.get("sucursalId");
  if (branchParam && (!/^\d+$/.test(branchParam) || Number(branchParam) <= 0)) {
    return NextResponse.json({ error: "La sucursal solicitada no es válida." }, { status: 400 });
  }
  const typeParam = search.get("tipo");
  if (typeParam && typeParam !== "DEPOSITO" && typeParam !== "RETIRO") {
    return NextResponse.json({ error: "El tipo de movimiento no es válido." }, { status: 400 });
  }
  const statusParam = search.get("estado");
  if (statusParam && !["PENDIENTE", "CONCILIADA", "VARIACION_PENDIENTE"].includes(statusParam)) {
    return NextResponse.json({ error: "El estado de conciliación no es válido." }, { status: 400 });
  }

  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  const branchIds = branchParam
    ? branches.filter((branch) => branch.id === Number(branchParam)).map((branch) => branch.id)
    : branches.map((branch) => branch.id);
  if (branchParam && branchIds.length === 0) {
    return NextResponse.json({ error: "No tienes acceso a la sucursal solicitada." }, { status: 403 });
  }
  if (!branchIds.length) {
    return NextResponse.json({ branches, movements: [], documents: { invoices: [], purchases: [] }, summary: { total: 0, pending: 0, reconciled: 0, variances: 0, deposits: 0, withdrawals: 0 } });
  }

  const until = to ? new Date(to.getTime() + 24 * 60 * 60 * 1000) : undefined;
  const where: Prisma.MovimientoBancarioWhereInput = {
    sucursalId: { in: branchIds },
    ...(from || until ? { fecha: { ...(from ? { gte: from } : {}), ...(until ? { lt: until } : {}) } } : {}),
    ...(typeParam ? { tipo: typeParam } : {}),
    ...(statusParam ? { estadoConciliacion: statusParam } : {}),
  };
  // Facturas y compras llevan hora: su día es el de Bolivia (UTC-4), no el de UTC.
  const bolivia = (date: Date) => new Date(date.getTime() + 4 * 60 * 60 * 1000);
  const [movements, groups, invoiceCandidates, purchaseCandidates] = await Promise.all([
    prisma.movimientoBancario.findMany({
      where,
      orderBy: [{ fecha: "desc" }, { id: "desc" }],
      take: search.get("exportar") === "1" ? 10_000 : 200,
      select: {
        id: true, fecha: true, referencia: true, concepto: true, monto: true, tipo: true,
        conciliado: true, estadoConciliacion: true, diferencia: true, observacion: true,
        numeroCuenta: true, sucursalId: true, createdAt: true,
        factura: { select: { id: true, numeroFactura: true, nombreCliente: true, montoTotal: true } },
        compra: { select: { id: true, nroFactura: true, razonSocial: true, totalPagar: true } },
      },
    }),
    prisma.movimientoBancario.groupBy({
      by: ["estadoConciliacion", "tipo"],
      where: { ...where, estadoConciliacion: undefined },
      _count: { _all: true },
      _sum: { monto: true },
    }),
    branchIds.length && from && until
      ? prisma.factura.findMany({
          where: { sucursalId: { in: branchIds }, fecha: { gte: bolivia(from), lt: bolivia(until) }, estado: { not: "ANULADA" } },
          orderBy: { fecha: "desc" },
          take: 500,
          select: { id: true, sucursalId: true, numeroFactura: true, nombreCliente: true, montoTotal: true, fecha: true },
        })
      : Promise.resolve([]),
    branchIds.length && from && until
      ? prisma.compra.findMany({
          where: { sucursalId: { in: branchIds }, createdAt: { gte: bolivia(from), lt: bolivia(until) }, estado: "ACTIVA" },
          orderBy: { createdAt: "desc" },
          take: 500,
          select: { id: true, sucursalId: true, nroFactura: true, razonSocial: true, totalPagar: true, createdAt: true },
        })
      : Promise.resolve([]),
  ]);
  const summary = groups.reduce((result, group) => {
    result.total += group._count._all;
    if (group.estadoConciliacion === "PENDIENTE") result.pending += group._count._all;
    if (group.estadoConciliacion === "CONCILIADA") result.reconciled += group._count._all;
    if (group.estadoConciliacion === "VARIACION_PENDIENTE") result.variances += group._count._all;
    const amount = Number(group._sum.monto ?? 0);
    if (group.tipo === "DEPOSITO") result.deposits += amount;
    else result.withdrawals += amount;
    return result;
  }, { total: 0, pending: 0, reconciled: 0, variances: 0, deposits: 0, withdrawals: 0 });

  return NextResponse.json({
    branches,
    movements: movements.map((movement) => ({
      ...movement,
      sucursal: branches.find((branch) => branch.id === movement.sucursalId)?.nombre ?? "Sucursal",
      monto: Number(movement.monto),
      diferencia: movement.diferencia === null ? null : Number(movement.diferencia),
      factura: movement.factura ? { ...movement.factura, montoTotal: Number(movement.factura.montoTotal) } : null,
      compra: movement.compra ? { ...movement.compra, totalPagar: Number(movement.compra.totalPagar) } : null,
    })),
    documents: {
      invoices: invoiceCandidates.map((invoice) => ({ ...invoice, montoTotal: Number(invoice.montoTotal) })),
      purchases: purchaseCandidates.map((purchase) => ({ ...purchase, totalPagar: Number(purchase.totalPagar) })),
    },
    summary,
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Como el ReconciliadorBancarioService de CHAVIX: primero monto exacto a ±3 días; si no,
// monto a ±5 % y ±5 días (queda como variación). Depósitos con facturas y retiros con compras.
// A diferencia de CHAVIX solo toca movimientos pendientes y documentos sin vincular.
// Los documentos se traen una sola vez y se emparejan en memoria.
type Candidate = { id: number; sucursalId: number; cents: number; time: number; used: boolean };

function findMatch(movement: { sucursalId: number; cents: number; day: number }, candidates: Candidate[]) {
  for (const { days, margin } of [{ days: 3, margin: 0 }, { days: 5, margin: 5 }]) {
    const found = candidates.find((document) =>
      !document.used && document.sucursalId === movement.sucursalId &&
      document.cents * 100 >= movement.cents * (100 - margin) && document.cents * 100 <= movement.cents * (100 + margin) &&
      document.time >= movement.day - days * DAY_MS && document.time < movement.day + (days + 1) * DAY_MS);
    if (found) return found;
  }
  return null;
}

async function matchPeriod(transaction: Prisma.TransactionClient, userId: number, branchIds: number[], from: Date, until: Date) {
  // Dos conciliaciones a la vez hacen fila.
  await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('conciliacion-bancaria'))`;
  const movements = await transaction.movimientoBancario.findMany({
    where: { sucursalId: { in: branchIds }, fecha: { gte: from, lt: until }, estadoConciliacion: "PENDIENTE", idFactura: null, idCompra: null },
    orderBy: [{ fecha: "asc" }, { id: "asc" }],
    take: 500,
    select: { id: true, tipo: true, monto: true, fecha: true, sucursalId: true },
  });
  const summary = { total: movements.length, reconciled: 0, variances: 0, pending: 0 };
  if (!movements.length) return summary;

  const dates = { gte: new Date(from.getTime() - 6 * DAY_MS), lt: new Date(until.getTime() + 7 * DAY_MS) };
  const [invoiceRows, purchaseRows] = await Promise.all([
    transaction.factura.findMany({
      where: { sucursalId: { in: branchIds }, estado: { not: "ANULADA" }, fecha: dates, movimientoBancario: { is: null } },
      orderBy: { id: "asc" },
      select: { id: true, sucursalId: true, montoTotal: true, fecha: true },
    }),
    transaction.compra.findMany({
      where: { sucursalId: { in: branchIds }, estado: "ACTIVA", createdAt: dates, movimientoBancario: { is: null } },
      orderBy: { id: "asc" },
      select: { id: true, sucursalId: true, totalPagar: true, createdAt: true },
    }),
  ]);
  const toCandidate = (id: number, sucursalId: number | null, amount: Prisma.Decimal, date: Date): Candidate =>
    ({ id, sucursalId: sucursalId!, cents: Math.round(Number(amount) * 100), time: date.getTime(), used: false });
  const invoices = invoiceRows.map((row) => toCandidate(row.id, row.sucursalId, row.montoTotal, row.fecha));
  const purchases = purchaseRows.map((row) => toCandidate(row.id, row.sucursalId, row.totalPagar, row.createdAt));

  const links: Prisma.Sql[] = [];
  const exactIds = new Set<number>();
  for (const movement of movements) {
    const cents = Math.round(Number(movement.monto) * 100);
    const day = Date.parse(`${movement.fecha.toISOString().slice(0, 10)}T00:00:00-04:00`);
    const deposit = movement.tipo === "DEPOSITO";
    const document = findMatch({ sucursalId: movement.sucursalId!, cents, day }, deposit ? invoices : purchases);
    if (!document) continue;
    document.used = true;
    const difference = ((cents - document.cents) / 100).toFixed(2);
    const exact = cents === document.cents;
    if (exact) exactIds.add(movement.id);
    links.push(Prisma.sql`(${movement.id}::int, ${deposit ? document.id : null}::int, ${deposit ? null : document.id}::int, ${exact}::boolean, ${difference}::numeric)`);
  }

  // Todos los vínculos se guardan de una sola vez.
  const updated = links.length
    ? await transaction.$queryRaw<{ id: number }[]>`
        UPDATE movimientos_bancarios AS m SET
          id_factura = v.factura,
          id_compra = v.compra,
          conciliado = v.exacto,
          estado_conciliacion = CASE WHEN v.exacto THEN 'CONCILIADA' ELSE 'VARIACION_PENDIENTE' END,
          diferencia = v.diferencia,
          observacion = CASE WHEN v.exacto THEN m.observacion ELSE concat_ws(chr(10), m.observacion, 'Diferencia de monto: ' || to_char(v.diferencia, 'FM999999990.00')) END,
          id_usuario = ${userId}
        FROM (VALUES ${Prisma.join(links)}) AS v(id, factura, compra, exacto, diferencia)
        WHERE m.id = v.id AND m.estado_conciliacion = 'PENDIENTE' AND m.id_factura IS NULL AND m.id_compra IS NULL
        RETURNING m.id`
    : [];
  summary.reconciled = updated.filter((row) => exactIds.has(row.id)).length;
  summary.variances = updated.length - summary.reconciled;
  summary.pending = movements.length - links.length;
  return summary;
}

async function reconcilePeriod(userId: number, branchIds: number[], from: Date, until: Date, ip: string | null) {
  const run = () => prisma.$transaction(
    (transaction) => matchPeriod(transaction, userId, branchIds, from, until),
    { maxWait: 15_000, timeout: 60_000 },
  );
  // Si alguien vinculó a mano el mismo documento mientras tanto, se empareja de nuevo.
  const summary = await run().catch((error: unknown) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2010", "P2034"].includes(error.code)) return run();
    throw error;
  });
  await prisma.auditoriaSystem.create({
    data: { tabla: "movimientos_bancarios", accion: "RECONCILIAR", ip, idUsuario: userId, datosDespues: { desde: from.toISOString().slice(0, 10), ...summary } },
  });
  return summary;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud JSON inválida." }, { status: 400 });
  }
  if (!isRecord(body) || typeof body.action !== "string") {
    return NextResponse.json({ error: "La acción solicitada no es válida." }, { status: 400 });
  }
  const action = body.action;
  if (action !== "IMPORTAR" && action !== "RECONCILIAR" && action !== "VINCULAR" && action !== "ACEPTAR_VARIACION" && action !== "DESVINCULAR") {
    return NextResponse.json({ error: "La acción solicitada no es válida." }, { status: 400 });
  }
  const access = await requirePermission("finanzas", action === "IMPORTAR" ? "CREAR" : "EDITAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  if (action === "RECONCILIAR") {
    const from = parseIsoQuery(typeof body.from === "string" ? body.from : null);
    const to = parseIsoQuery(typeof body.to === "string" ? body.to : null);
    if (!from || !to || to < from || to.getTime() - from.getTime() > 366 * DAY_MS) {
      return NextResponse.json({ error: "Indica Fecha Inicio y Fecha Fin válidas (máximo 367 días)." }, { status: 400 });
    }
    const branchIds = typeof body.branchId === "number"
      ? branchAccess.branchIds.filter((id) => id === body.branchId)
      : branchAccess.branchIds;
    if (!branchIds.length) return NextResponse.json({ error: "No tienes acceso a esta sucursal." }, { status: 403 });
    const summary = await reconcilePeriod(access.userId, branchIds, from, new Date(to.getTime() + DAY_MS), ipDePeticion(request));
    return NextResponse.json({ summary });
  }

  if (action === "IMPORTAR") {
    if (
      typeof body.branchId !== "number" || !Number.isSafeInteger(body.branchId) || body.branchId <= 0 ||
      typeof body.account !== "string" || body.account.trim().length < 2 || body.account.trim().length > 100 ||
      typeof body.csv !== "string" || body.csv.length > 2_000_000
    ) {
      return NextResponse.json({ error: "Sucursal, cuenta y un CSV de hasta 2 MB son obligatorios." }, { status: 400 });
    }
    const branchId = body.branchId;
    const accountNumber = body.account.trim();
    let rows: ParsedBankRow[];
    try {
      rows = parseCsvRows(body.csv, branchId, accountNumber);
    } catch (error) {
      if (error instanceof ReconciliationError) return NextResponse.json({ error: error.message }, { status: error.status });
      throw error;
    }
    try {
      const imported = await prisma.$transaction(async (transaction) => {
        const [user, branch] = await Promise.all([
          transaction.usuario.findFirst({ where: { id: access.userId, estado: "ACTIVO" }, select: { id: true } }),
          transaction.sucursal.findFirst({
            where: { id: branchId, estado: 1 },
            select: { id: true },
          }),
        ]);
        if (!user) throw new ReconciliationError("El usuario ya no está activo.", 401);
        if (!branchAccess.branchIds.includes(branchId) || !branch) {
          throw new ReconciliationError("No tienes acceso a esta sucursal.", 403);
        }
        const result = await transaction.movimientoBancario.createMany({
          data: rows.map((row) => ({
            ...row,
            monto: new Prisma.Decimal(row.monto.toFixed(2)),
            numeroCuenta: accountNumber,
            sucursalId: branchId,
            idUsuario: user.id,
          })),
          skipDuplicates: true,
        });
        await transaction.auditoriaSystem.create({
          data: {
            tabla: "movimientos_bancarios",
            accion: "IMPORTAR_CSV", ip: ipDePeticion(request),
            idUsuario: user.id,
            datosDespues: {
              sucursalId: branchId,
              cuenta: accountNumber,
              filasProcesadas: rows.length,
              filasImportadas: result.count,
            },
          },
        });
        return { imported: result.count, duplicates: rows.length - result.count };
      });
      return NextResponse.json(imported, { status: 201 });
    } catch (error) {
      if (error instanceof ReconciliationError) return NextResponse.json({ error: error.message }, { status: error.status });
      throw error;
    }
  }

  if (
    typeof body.movementId !== "number" || !Number.isSafeInteger(body.movementId) || body.movementId <= 0 ||
    (action === "VINCULAR" && (
      (body.documentType !== "FACTURA" && body.documentType !== "COMPRA") ||
      typeof body.documentId !== "number" || !Number.isSafeInteger(body.documentId) || body.documentId <= 0 ||
      (body.note !== undefined && (typeof body.note !== "string" || body.note.trim().length > 500))
    )) ||
    ((action === "ACEPTAR_VARIACION" || action === "DESVINCULAR") &&
      (typeof body.note !== "string" || body.note.trim().length < 3 || body.note.trim().length > 500))
  ) {
    return NextResponse.json({ error: "Completa un movimiento y documento válidos." }, { status: 400 });
  }
  try {
    const result = await prisma.$transaction(async (transaction) => {
      const movement = await transaction.movimientoBancario.findFirst({
        where: { id: body.movementId as number },
        select: {
          id: true, tipo: true, monto: true, fecha: true, sucursalId: true,
          estadoConciliacion: true, conciliado: true, idFactura: true, idCompra: true,
          diferencia: true, observacion: true,
        },
      });
      if (!movement || movement.sucursalId === null) throw new ReconciliationError("El movimiento no existe o no tiene sucursal asignada.", 404);
      if (!branchAccess.branchIds.includes(movement.sucursalId)) {
        throw new ReconciliationError("No tienes acceso a esta sucursal.", 403);
      }

      if (action === "VINCULAR") {
        if (movement.estadoConciliacion !== "PENDIENTE" || movement.idFactura || movement.idCompra) {
          throw new ReconciliationError("El movimiento ya está conciliado o tiene una variación pendiente.", 409);
        }
        let documentAmount: Prisma.Decimal;
        let documentBefore: Prisma.InputJsonObject;
        if (body.documentType === "FACTURA") {
          if (movement.tipo !== "DEPOSITO") throw new ReconciliationError("Los depósitos se vinculan con facturas.", 400);
          const invoice = await transaction.factura.findFirst({
            where: { id: body.documentId as number, sucursalId: movement.sucursalId, estado: { not: "ANULADA" } },
            select: { id: true, numeroFactura: true, montoTotal: true, fecha: true },
          });
          if (!invoice) throw new ReconciliationError("La factura no existe, está anulada o pertenece a otra sucursal.", 404);
          const alreadyLinked = await transaction.movimientoBancario.findFirst({ where: { idFactura: invoice.id }, select: { id: true } });
          if (alreadyLinked) throw new ReconciliationError("La factura ya está vinculada a otro movimiento bancario.", 409);
          documentAmount = invoice.montoTotal;
          documentBefore = { tipo: "FACTURA", id: invoice.id, numero: invoice.numeroFactura };
        } else {
          if (movement.tipo !== "RETIRO") throw new ReconciliationError("Los retiros se vinculan con compras.", 400);
          const purchase = await transaction.compra.findFirst({
            where: { id: body.documentId as number, sucursalId: movement.sucursalId, estado: "ACTIVA" },
            select: { id: true, nroFactura: true, totalPagar: true, createdAt: true },
          });
          if (!purchase) throw new ReconciliationError("La compra no existe, está inactiva o pertenece a otra sucursal.", 404);
          const alreadyLinked = await transaction.movimientoBancario.findFirst({ where: { idCompra: purchase.id }, select: { id: true } });
          if (alreadyLinked) throw new ReconciliationError("La compra ya está vinculada a otro movimiento bancario.", 409);
          documentAmount = purchase.totalPagar;
          documentBefore = { tipo: "COMPRA", id: purchase.id, numero: purchase.nroFactura };
        }

        const difference = new Prisma.Decimal(movement.monto).minus(documentAmount);
        if (!difference.isZero() && (typeof body.note !== "string" || body.note.trim().length < 3)) {
          throw new ReconciliationError("El monto no coincide; explica la variación para guardar el vínculo pendiente.", 400);
        }
        const updated = await transaction.movimientoBancario.updateMany({
          where: { id: movement.id, estadoConciliacion: "PENDIENTE", conciliado: false, idFactura: null, idCompra: null },
          data: {
            idFactura: body.documentType === "FACTURA" ? body.documentId as number : null,
            idCompra: body.documentType === "COMPRA" ? body.documentId as number : null,
            conciliado: difference.isZero(),
            estadoConciliacion: difference.isZero() ? "CONCILIADA" : "VARIACION_PENDIENTE",
            diferencia: difference,
            observacion: [movement.observacion, typeof body.note === "string" ? body.note.trim() : ""].filter(Boolean).join("\n") || null,
            idUsuario: access.userId,
          },
        });
        if (updated.count !== 1) throw new ReconciliationError("El movimiento cambió. Actualiza la página e inténtalo otra vez.", 409);
        await transaction.auditoriaSystem.create({
          data: {
            tabla: "movimientos_bancarios",
            accion: difference.isZero() ? "CONCILIAR" : "REGISTRAR_VARIACION", ip: ipDePeticion(request),
            registroId: movement.id,
            idUsuario: access.userId,
            datosAntes: { estado: movement.estadoConciliacion, documentoFacturaId: movement.idFactura, documentoCompraId: movement.idCompra },
            datosDespues: { estado: difference.isZero() ? "CONCILIADA" : "VARIACION_PENDIENTE", documento: documentBefore, diferencia: difference.toFixed(2), observacion: typeof body.note === "string" ? body.note : null },
          },
        });
        return { movementId: movement.id, state: difference.isZero() ? "CONCILIADA" : "VARIACION_PENDIENTE", difference: Number(difference) };
      }

      if (action === "ACEPTAR_VARIACION") {
        if (movement.estadoConciliacion !== "VARIACION_PENDIENTE") throw new ReconciliationError("El movimiento no tiene una variación pendiente.", 409);
        const updated = await transaction.movimientoBancario.updateMany({
          where: { id: movement.id, estadoConciliacion: "VARIACION_PENDIENTE" },
          data: { estadoConciliacion: "CONCILIADA", conciliado: true, observacion: `${movement.observacion ?? ""}${movement.observacion ? "\n" : ""}Resolución: ${(body.note as string).trim()}`, idUsuario: access.userId },
        });
        if (updated.count !== 1) throw new ReconciliationError("La variación cambió. Actualiza la página e inténtalo otra vez.", 409);
        await transaction.auditoriaSystem.create({
          data: { tabla: "movimientos_bancarios", accion: "ACEPTAR_VARIACION", ip: ipDePeticion(request), registroId: movement.id, idUsuario: access.userId, datosAntes: { estado: movement.estadoConciliacion, diferencia: movement.diferencia?.toString() ?? null }, datosDespues: { estado: "CONCILIADA", nota: (body.note as string).trim() } },
        });
        return { movementId: movement.id, state: "CONCILIADA" };
      }

      if (movement.estadoConciliacion === "PENDIENTE") throw new ReconciliationError("El movimiento no tiene un vínculo que retirar.", 409);
      const updated = await transaction.movimientoBancario.updateMany({
        where: { id: movement.id, estadoConciliacion: movement.estadoConciliacion },
        data: { idFactura: null, idCompra: null, conciliado: false, estadoConciliacion: "PENDIENTE", diferencia: null, observacion: [movement.observacion, `Vínculo retirado: ${(body.note as string).trim()}`].filter(Boolean).join("\n"), idUsuario: access.userId },
      });
      if (updated.count !== 1) throw new ReconciliationError("El movimiento cambió. Actualiza la página e inténtalo otra vez.", 409);
      await transaction.auditoriaSystem.create({
        data: { tabla: "movimientos_bancarios", accion: "DESVINCULAR", ip: ipDePeticion(request), registroId: movement.id, idUsuario: access.userId, datosAntes: { estado: movement.estadoConciliacion, documentoFacturaId: movement.idFactura, documentoCompraId: movement.idCompra }, datosDespues: { estado: "PENDIENTE", nota: (body.note as string).trim() } },
      });
      return { movementId: movement.id, state: "PENDIENTE" };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json({ result });
  } catch (error) {
    if (error instanceof ReconciliationError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "Ese documento ya se vinculó a otro movimiento bancario." }, { status: 409 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return NextResponse.json({ error: "La conciliación cambió mientras se procesaba. Actualiza e inténtalo de nuevo." }, { status: 409 });
    }
    throw error;
  }
}
