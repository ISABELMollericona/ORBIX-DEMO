import { ipDePeticion } from "@/lib/auditoria-utils";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { runLocked } from "@/lib/admin-lock";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function editableState(invoiceState: string, siatState: string | null): boolean {
  if (invoiceState === "ANULADA" || invoiceState === "EMITIDA") return false;
  return siatState === null || ["PENDIENTE", "RECHAZADA", "ERROR", "ERROR_CONEXION", "SOAP_ERROR", "OBSERVADA"].includes(siatState);
}

export async function GET(request: Request) {
  const access = await requirePermission("siat", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const params = new URL(request.url).searchParams;
  const search = params.get("buscar")?.trim() ?? "";
  const onlyEditable = params.get("soloEditables") === "1";
  if (search.length > 100) return NextResponse.json({ error: "La búsqueda no puede superar 100 caracteres." }, { status: 400 });

  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branchIds = branchAccess.branchIds;
  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  if (!branchIds.length) {
    return NextResponse.json({ branches, invoices: [], lastNumber: null, nextNumber: null });
  }

  // El último número se calcula en la base: traer todos los comprobantes era lo más lento.
  const lastNumberQuery = prisma.$queryRaw<Array<{ last: bigint | null }>>`
    SELECT max(substring("numero_factura" from 3)::bigint) AS last
    FROM "facturas"
    WHERE "sucursal_id" IN (${Prisma.join(branchIds)}) AND "numero_factura" ~ '^F-[0-9]{1,10}$'`;

  const rowsQuery = prisma.factura.findMany({
    where: {
      sucursalId: { in: branchIds },
      ...(search
        ? {
            OR: [
              { numeroFactura: { contains: search, mode: "insensitive" } },
              { nombreCliente: { contains: search, mode: "insensitive" } },
              { nitCi: { contains: search, mode: "insensitive" } },
              ...(Number.isSafeInteger(Number(search)) && Number(search) > 0 ? [{ id: Number(search) }] : []),
            ],
          }
        : {}),
    },
    orderBy: [{ id: "desc" }],
    take: 100,
    select: {
      id: true,
      numeroFactura: true,
      fecha: true,
      estado: true,
      montoTotal: true,
      nombreCliente: true,
      nitCi: true,
      sucursalId: true,
      sucursal: { select: { nombre: true } },
      siatFactura: { select: { estado: true } },
    },
  });
  const [rows, [used]] = await Promise.all([rowsQuery, lastNumberQuery]);

  const invoices = rows
    .map((row) => {
      const siatState = row.siatFactura?.estado ?? null;
      const editable = editableState(row.estado, siatState);
      return {
        id: row.id,
        number: row.numeroFactura,
        date: row.fecha,
        state: row.estado,
        siatState,
        amount: Number(row.montoTotal),
        customer: row.nombreCliente,
        nitCi: row.nitCi,
        branchId: row.sucursalId,
        branch: row.sucursal?.nombre ?? "Sucursal",
        editable,
      };
    })
    .filter((row) => !onlyEditable || row.editable);

  const lastNumber = used.last === null ? null : Number(used.last);
  return NextResponse.json({ branches, invoices, lastNumber, nextNumber: lastNumber === null ? 1 : lastNumber + 1 });
}

export async function POST(request: Request) {
  const access = await requirePermission("siat", "EDITAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud JSON inválida." }, { status: 400 });
  }
  if (
    !isRecord(body) ||
    !["UNO", "CONSECUTIVO"].includes(typeof body.mode === "string" ? body.mode : "") ||
    !Array.isArray(body.invoiceIds) ||
    body.invoiceIds.length < 1 ||
    body.invoiceIds.length > 200 ||
    body.invoiceIds.some((id) => typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) ||
    typeof body.startNumber !== "number" ||
    !Number.isSafeInteger(body.startNumber) ||
    body.startNumber < 1 ||
    body.startNumber > 2_000_000_000 ||
    typeof body.reason !== "string" ||
    body.reason.trim().length < 3 ||
    body.reason.trim().length > 200 ||
    (body.preview !== true && body.confirmation !== "RENUMERAR")
  ) {
    return NextResponse.json({ error: "Completa el modo, facturas, número inicial y motivo. Confirma escribiendo RENUMERAR." }, { status: 400 });
  }

  const invoiceIds = [...new Set(body.invoiceIds as number[])];
  if (body.mode === "UNO" && invoiceIds.length !== 1) {
    return NextResponse.json({ error: "El modo individual admite una sola factura." }, { status: 400 });
  }
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branchIds = branchAccess.branchIds;

  try {
    // Misma clave que el contador: dos cambios a la vez no pueden tomar el mismo número.
    const result = await runLocked("orbix:numeracion-facturas", async (transaction) => {
      const rows = await transaction.factura.findMany({
        where: { id: { in: invoiceIds }, sucursalId: { in: branchIds } },
        orderBy: { id: "asc" },
        select: { id: true, numeroFactura: true, estado: true, sucursalId: true, siatFactura: { select: { estado: true } } },
      });
      if (rows.length !== invoiceIds.length) {
        throw new NumberingError("Una o más facturas no existen o no pertenecen a tus sucursales.", 403);
      }

      const changes = rows.map((row, index) => {
        const siatState = row.siatFactura?.estado ?? null;
        if (!editableState(row.estado, siatState)) {
          throw new NumberingError(`La factura #${row.id} ya fue procesada por el SIN y no puede renumerarse.`, 409);
        }
        return {
          id: row.id,
          before: row.numeroFactura,
          after: `F-${String((body.startNumber as number) + index).padStart(6, "0")}`,
        };
      });

      const proposedNumbers = changes.map((change) => change.after);
      const occupied = await transaction.factura.findMany({
        where: { numeroFactura: { in: proposedNumbers }, id: { notIn: invoiceIds } },
        select: { id: true, numeroFactura: true },
      });
      if (occupied.length) {
        throw new NumberingError("Uno o más números propuestos ya están asignados a otras facturas.", 409);
      }

      if (body.preview !== true) {
        for (const change of changes) {
          await transaction.factura.update({
            where: { id: change.id },
            data: { numeroFactura: change.after },
          });
        }
        await transaction.auditoriaSystem.create({
          data: {
            tabla: "facturas",
            accion: "RENUMERAR",
            ip: ipDePeticion(request),
            idUsuario: access.userId,
            datosAntes: { changes: changes.map((change) => ({ id: change.id, numero: change.before })) },
            datosDespues: { changes: changes.map((change) => ({ id: change.id, numero: change.after })), motivo: (body.reason as string).trim() },
          },
        });
      }
      return changes;
    });
    return NextResponse.json({ ok: true, preview: body.preview === true, changes: result });
  } catch (error) {
    if (error instanceof NumberingError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}

class NumberingError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
