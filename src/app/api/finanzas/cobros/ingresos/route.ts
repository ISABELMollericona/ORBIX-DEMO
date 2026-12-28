import { NextResponse } from "next/server";
import { fail, financeContext, money, paymentMethods, readBody, text } from "@/lib/finance";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/privileges";
import { fechaDelEnvio, sinDuplicar } from "@/lib/offline/servidor";
import { ventanaDeRepetido } from "@/app/api/_offline/fechas";

export async function GET() {
  const context = await financeContext("VER");
  if ("response" in context) return context.response;
  const where = { estado: "REGISTRADO", sucursalId: context.scope };
  const [rows, total] = await Promise.all([
    prisma.cobroRegistrado.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20 }),
    prisma.cobroRegistrado.aggregate({ where, _sum: { monto: true } }),
  ]);
  return NextResponse.json({
    cobros: rows.map((row) => ({ ...row, monto: Number(row.monto) })),
    total: Number(total._sum.monto ?? 0),
  });
}

async function registrar(request: Request) {
  const context = await financeContext("CREAR");
  if ("response" in context) return context.response!;
  const body = await readBody(request);
  const numeroFactura = text(body.numeroFactura, 50);
  const cliente = text(body.cliente);
  const monto = money(body.monto);
  const medioPago = text(body.medioPago, 20);
  if (!numeroFactura) return fail("Ingrese el número de factura");
  if (!cliente) return fail("Ingrese el nombre del cliente");
  if (!monto) return fail("El monto debe ser mayor a cero");
  if (!paymentMethods.includes(medioPago)) return fail("Seleccione el medio de pago");

  const data = {
    numeroFactura,
    cliente,
    monto,
    medioPago,
    referencia: text(body.referencia) || null,
    observaciones: text(body.observaciones, 2000) || null,
    idUsuario: context.userId,
    sucursalId: context.branchId,
  };
  const createdAt = fechaDelEnvio(request);
  // Un mismo envío repetido (doble clic o reintento) no se guarda dos veces.
  const cobro = await prisma.$transaction(async (transaction) => {
    const key = JSON.stringify(data);
    await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
    const repeated = await transaction.cobroRegistrado.findFirst({
      where: { ...data, estado: "REGISTRADO", createdAt: ventanaDeRepetido(createdAt) },
      select: { id: true },
    });
    return repeated ? null : transaction.cobroRegistrado.create({ data: { ...data, createdAt } });
  }, { maxWait: 10_000, timeout: 30_000 });
  if (!cobro) return fail("Este cobro ya se registró hace un momento. Revisa la lista antes de repetirlo.", 409);
  await recordAudit(request, context.userId, "cobros_ingresos", "REGISTRAR_COBRO", cobro.id, null, {
    monto, medio_pago: medioPago, numero_factura: numeroFactura,
  });
  return NextResponse.json({ id: cobro.id }, { status: 201 });
}

export const POST = sinDuplicar(registrar);
