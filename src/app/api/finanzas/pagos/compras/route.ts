import { NextResponse } from "next/server";
import { fail, financeContext, isDay, money, readBody, text, userNames } from "@/lib/finance";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/privileges";

export async function GET() {
  const context = await financeContext("VER");
  if ("response" in context) return context.response;
  const where = { estado: "REGISTRADO", sucursalId: context.scope };
  const [rows, totals, responsables] = await Promise.all([
    prisma.pagoCompra.findMany({
      where,
      include: { concepto: { select: { nombre: true } } },
      orderBy: [{ fecha: "desc" }, { createdAt: "desc" }],
      take: 20,
    }),
    prisma.pagoCompra.aggregate({ where, _sum: { totalBs: true, totalSus: true } }),
    userNames(),
  ]);
  return NextResponse.json({
    pagos: rows.map((row) => ({
      id: row.id,
      fecha: row.fecha.toISOString().slice(0, 10),
      nroDocumento: row.nroDocumento,
      pagarA: row.pagarA,
      concepto: row.concepto?.nombre ?? null,
      glosa: row.glosa,
      responsable: row.responsable,
      totalBs: Number(row.totalBs),
      totalSus: Number(row.totalSus),
    })),
    totalBs: Number(totals._sum.totalBs ?? 0),
    totalSus: Number(totals._sum.totalSus ?? 0),
    responsables,
  });
}

export async function POST(request: Request) {
  const context = await financeContext("CREAR");
  if ("response" in context) return context.response;
  const body = await readBody(request);
  const fecha = text(body.fecha, 10);
  const pagarA = text(body.pagarA);
  const efectivoBs = money(body.efectivoBs);
  const efectivoSus = money(body.efectivoSus);
  const tarjetaBs = money(body.tarjetaBs);
  const tarjetaSus = money(body.tarjetaSus);
  if (!pagarA) return fail('Ingrese el destinatario en "Pagar a"');
  if (!isDay(fecha)) return fail("Seleccione una fecha");
  if (efectivoBs === null || efectivoSus === null || tarjetaBs === null || tarjetaSus === null) {
    return fail("Ingrese importes válidos");
  }
  const totalBs = Math.round((efectivoBs + tarjetaBs) * 100) / 100;
  if (totalBs <= 0) return fail("El importe total debe ser mayor a cero");
  const idConcepto = Number(body.idConcepto) || null;
  if (idConcepto && !(await prisma.conceptoPago.findUnique({ where: { id: idConcepto }, select: { id: true } }))) {
    return fail("El concepto seleccionado no existe");
  }

  const pago = await prisma.pagoCompra.create({
    data: {
      fecha: new Date(`${fecha}T00:00:00.000Z`),
      nroDocumento: text(body.nroDocumento, 100) || null,
      pagarA,
      idConcepto,
      glosa: text(body.glosa, 2000) || null,
      responsable: text(body.responsable) || null,
      efectivoReferencia: text(body.efectivoReferencia) || null,
      efectivoBs,
      efectivoSus,
      tarjetaReferencia: text(body.tarjetaReferencia) || null,
      tarjetaBs,
      tarjetaSus,
      totalBs,
      totalSus: Math.round((efectivoSus + tarjetaSus) * 100) / 100,
      idUsuario: context.userId,
      sucursalId: context.branchId,
    },
  });
  await recordAudit(request, context.userId, "pagos_compras", "REGISTRAR_PAGO_COMPRA", pago.id, null, {
    total_bs: totalBs, pagar_a: pagarA,
  });
  return NextResponse.json({ id: pago.id }, { status: 201 });
}
