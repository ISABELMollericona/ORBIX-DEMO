import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { cashOnHandCents } from "@/lib/sale-money";
import { BusySalesError, runMoneyTransaction } from "@/lib/sale-transaction";
import { fechaDelEnvio, sinDuplicar } from "@/lib/offline/servidor";
import { cajaCerradaMessage, fechaEnCaja } from "@/app/api/_offline/fechas";

async function registrar(request: Request) {
  const access = await requirePermission("caja", "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { userId } = access;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (
    !body ||
    typeof body !== "object" ||
    !("tipo" in body) ||
    !("concepto" in body) ||
    !("monto" in body)
  ) {
    return NextResponse.json({ error: "Completa tipo, concepto y monto." }, { status: 400 });
  }

  const { tipo, concepto, monto } = body;
  if (
    (tipo !== "INGRESO" && tipo !== "EGRESO") ||
    typeof concepto !== "string" ||
    concepto.trim().length < 2 ||
    concepto.trim().length > 120 ||
    typeof monto !== "number" ||
    !Number.isFinite(monto) ||
    monto <= 0 ||
    monto > 1_000_000 ||
    Math.round(monto * 100) / 100 !== monto
  ) {
    return NextResponse.json({ error: "Tipo, concepto o monto inválidos." }, { status: 400 });
  }

  const result = await runMoneyTransaction(
    async (transaction) => {
      const [user, cashier] = await Promise.all([
        transaction.usuario.findFirst({
          where: { id: userId, estado: "ACTIVO" },
          select: { id: true },
        }),
        transaction.cajaSesion.findFirst({
          where: { idUsuario: userId, estado: "ABIERTA" },
          orderBy: { fechaApertura: "desc" },
          select: { id: true, sucursalId: true, montoApertura: true, bancoQrApertura: true, fechaApertura: true },
        }),
      ]);
      if (!user) return { error: "Usuario inactivo.", status: 401 } as const;
      if (!cashier) return { error: "Abre una caja antes de registrar movimientos.", status: 409 } as const;
      const createdAt = fechaEnCaja(fechaDelEnvio(request), cashier.fechaApertura);
      if (createdAt === null) return { error: cajaCerradaMessage, status: 409 } as const;

      if (tipo === "EGRESO") {
        const available = await cashOnHandCents(transaction, userId, cashier);
        if (Math.round(monto * 100) > available) {
          return {
            error: `No hay suficiente efectivo en caja. Disponible: Bs ${(Math.max(0, available) / 100).toFixed(2)}.`,
            status: 409,
          } as const;
        }
      }

      const amount = new Prisma.Decimal(monto.toFixed(2));
      const movement = await transaction.cobroIngreso.create({
        data: {
          tipo,
          concepto: concepto.trim(),
          monto: amount,
          metodoPago: "EFECTIVO",
          idUsuario: userId,
          sucursalId: cashier.sucursalId,
          createdAt,
        },
        select: { id: true, tipo: true, concepto: true, monto: true, createdAt: true },
      });

      return {
        movement: { ...movement, monto: Number(movement.monto) },
      } as const;
    },
  ).catch((error: unknown) => {
    if (error instanceof BusySalesError) return { error: error.message, status: 409 } as const;
    throw error;
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result, { status: 201 });
}

export const POST = sinDuplicar(registrar);
