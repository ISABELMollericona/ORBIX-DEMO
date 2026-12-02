import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

type PettyCashInput =
  | { action: "APERTURA"; branchId: number; name: string; amount: number; concept: string }
  | { action: "REPOSICION" | "EGRESO"; fundId: number; amount: number; concept: string; receipt: string | null }
  | { action: "CERRAR"; fundId: number };

class PettyCashError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "PettyCashError";
  }
}

function validAmount(value: unknown): value is number {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= 1_000_000 &&
    Math.round(value * 100) / 100 === value;
}

function parsePettyCashInput(value: unknown): PettyCashInput | null {
  if (!value || typeof value !== "object" || !("action" in value)) return null;
  if (value.action === "APERTURA" &&
      "branchId" in value && typeof value.branchId === "number" && Number.isSafeInteger(value.branchId) && value.branchId > 0 &&
      "name" in value && typeof value.name === "string" && value.name.trim().length >= 2 && value.name.trim().length <= 80 &&
      "amount" in value && validAmount(value.amount) &&
      "concept" in value && typeof value.concept === "string" && value.concept.trim().length >= 3 && value.concept.trim().length <= 250) {
    return {
      action: "APERTURA",
      branchId: value.branchId,
      name: value.name,
      amount: value.amount,
      concept: value.concept,
    };
  }
  if (value.action === "CERRAR" && "fundId" in value &&
      typeof value.fundId === "number" && Number.isSafeInteger(value.fundId) && value.fundId > 0) {
    return { action: "CERRAR", fundId: value.fundId };
  }
  if ((value.action === "REPOSICION" || value.action === "EGRESO") &&
      "fundId" in value && typeof value.fundId === "number" && Number.isSafeInteger(value.fundId) && value.fundId > 0 &&
      "amount" in value && validAmount(value.amount) &&
      "concept" in value && typeof value.concept === "string" && value.concept.trim().length >= 3 && value.concept.trim().length <= 250 &&
      (!("receipt" in value) || value.receipt === undefined || (typeof value.receipt === "string" && value.receipt.trim().length <= 100))) {
    return {
      action: value.action,
      fundId: value.fundId,
      amount: value.amount,
      concept: value.concept,
      receipt: "receipt" in value && typeof value.receipt === "string" ? value.receipt : null,
    };
  }
  return null;
}

export async function GET() {
  const access = await requirePermission("finanzas", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  const funds = branches.length
    ? await prisma.cajaChica.findMany({
        where: { sucursalId: { in: branches.map((branch) => branch.id) } },
        orderBy: [{ estado: "asc" }, { nombre: "asc" }],
        take: 200,
        select: {
          id: true,
          nombre: true,
          sucursalId: true,
          saldoInicial: true,
          saldoActual: true,
          estado: true,
          createdAt: true,
          updatedAt: true,
          movimientos: {
            orderBy: { createdAt: "desc" },
            take: 50,
            select: {
              id: true,
              tipo: true,
              concepto: true,
              comprobante: true,
              monto: true,
              saldoAnterior: true,
              saldoPosterior: true,
              createdAt: true,
              usuario: { select: { nombre: true } },
            },
          },
        },
      })
    : [];

  return NextResponse.json({
    branches,
    funds: funds.map((fund) => ({
      ...fund,
      sucursal: branches.find((branch) => branch.id === fund.sucursalId)?.nombre ?? "Sucursal",
      saldoInicial: Number(fund.saldoInicial),
      saldoActual: Number(fund.saldoActual),
      movimientos: fund.movimientos.map((movement) => ({
        ...movement,
        monto: Number(movement.monto),
        saldoAnterior: Number(movement.saldoAnterior),
        saldoPosterior: Number(movement.saldoPosterior),
      })),
    })),
  });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  const input = parsePettyCashInput(body);
  if (!input) {
    return NextResponse.json({ error: "La operación de caja chica no es válida." }, { status: 400 });
  }

  const access = await requirePermission("finanzas", input.action === "CERRAR" ? "CERRAR" : "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  if (input.action === "APERTURA") {
    try {
      const fund = await prisma.$transaction(async (transaction) => {
        const [user, branch] = await Promise.all([
          transaction.usuario.findFirst({ where: { id: access.userId, estado: "ACTIVO" }, select: { id: true } }),
          transaction.sucursal.findFirst({
            where: { id: input.branchId, estado: 1 },
            select: { id: true, nombre: true, estado: true },
          }),
        ]);
        if (!user) throw new PettyCashError("El usuario ya no está activo.", 401);
        if (!branchAccess.branchIds.includes(input.branchId) || !branch) {
          throw new PettyCashError("No tienes acceso a esta sucursal.", 403);
        }

        const opening = new Prisma.Decimal(input.amount.toFixed(2));
        const created = await transaction.cajaChica.create({
          data: {
            nombre: input.name.trim(),
            sucursalId: input.branchId,
            saldoInicial: opening,
            saldoActual: opening,
            idUsuarioApertura: user.id,
          },
          select: { id: true, nombre: true, sucursalId: true, saldoInicial: true, saldoActual: true, estado: true },
        });
        await transaction.cajaChicaMovimiento.create({
          data: {
            cajaChicaId: created.id,
            tipo: "APERTURA",
            concepto: input.concept.trim(),
            monto: opening,
            saldoAnterior: new Prisma.Decimal(0),
            saldoPosterior: opening,
            idUsuario: user.id,
          },
        });
        await transaction.auditoriaSystem.create({
          data: {
            tabla: "cajas_chicas",
            accion: "APERTURA",
            registroId: created.id,
            idUsuario: user.id,
            datosDespues: {
              nombre: created.nombre,
              sucursalId: created.sucursalId,
              saldoInicial: opening.toFixed(2),
              saldoActual: opening.toFixed(2),
              estado: created.estado,
            },
          },
        });
        return { ...created, sucursal: branch.nombre, saldoInicial: Number(opening), saldoActual: Number(opening), movimientos: [] };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return NextResponse.json({ fund }, { status: 201 });
    } catch (error) {
      if (error instanceof PettyCashError) return NextResponse.json({ error: error.message }, { status: error.status });
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return NextResponse.json({ error: "Ya existe una caja chica con ese nombre en la sucursal." }, { status: 409 });
      }
      throw error;
    }
  }

  const action = input.action;
  try {
    const result = await prisma.$transaction(async (transaction) => {
      const fund = await transaction.cajaChica.findFirst({
        where: { id: input.fundId },
        select: { id: true, nombre: true, sucursalId: true, saldoActual: true, estado: true },
      });
      if (!fund) throw new PettyCashError("La caja chica no existe.", 404);
      const user = await transaction.usuario.findFirst({
        where: { id: access.userId, estado: "ACTIVO" },
        select: { id: true },
      });
      if (!user) throw new PettyCashError("El usuario ya no está activo.", 401);
      if (!branchAccess.branchIds.includes(fund.sucursalId)) {
        throw new PettyCashError("No tienes acceso a esta sucursal.", 403);
      }
      if (fund.estado !== "ACTIVA") throw new PettyCashError("La caja chica está cerrada.", 409);

      const before = new Prisma.Decimal(fund.saldoActual);
      const amount = action === "CERRAR" ? new Prisma.Decimal(0) : new Prisma.Decimal(input.amount.toFixed(2));
      const after = action === "EGRESO" ? before.minus(amount) : action === "REPOSICION" ? before.plus(amount) : before;
      if (action === "EGRESO" && after.isNegative()) throw new PettyCashError("El egreso supera el saldo disponible.", 400);

      const updated = await transaction.cajaChica.updateMany({
        where: { id: fund.id, estado: "ACTIVA", saldoActual: before },
        data: action === "EGRESO"
          ? { saldoActual: { decrement: amount } }
          : action === "REPOSICION"
            ? { saldoActual: { increment: amount } }
            : action === "CERRAR"
              ? { estado: "CERRADA" }
              : {},
      });
      if (updated.count !== 1) throw new PettyCashError("La caja chica cambió. Actualiza la página e inténtalo otra vez.", 409);

      const movement = await transaction.cajaChicaMovimiento.create({
        data: {
          cajaChicaId: fund.id,
          tipo: action,
          concepto: action === "CERRAR" ? "Cierre de caja chica" : input.concept.trim(),
          comprobante: action === "CERRAR" ? null : input.receipt?.trim() || null,
          monto: amount,
          saldoAnterior: before,
          saldoPosterior: after,
          idUsuario: user.id,
        },
        select: { id: true, tipo: true, concepto: true, comprobante: true, monto: true, saldoAnterior: true, saldoPosterior: true, createdAt: true },
      });
      await transaction.auditoriaSystem.create({
        data: {
          tabla: "cajas_chicas",
          accion: action,
          registroId: fund.id,
          idUsuario: user.id,
          datosAntes: { saldoActual: before.toFixed(2), estado: fund.estado },
          datosDespues: { saldoActual: after.toFixed(2), estado: action === "CERRAR" ? "CERRADA" : fund.estado, tipoMovimiento: action, movimientoId: movement.id },
        },
      });
      return {
        fundId: fund.id,
        estado: action === "CERRAR" ? "CERRADA" : fund.estado,
        saldoActual: Number(after),
        movement: { ...movement, monto: Number(movement.monto), saldoAnterior: Number(movement.saldoAnterior), saldoPosterior: Number(movement.saldoPosterior) },
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json({ result });
  } catch (error) {
    if (error instanceof PettyCashError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return NextResponse.json({ error: "La caja chica cambió durante la operación. Actualiza e inténtalo otra vez." }, { status: 409 });
    }
    throw error;
  }
}
