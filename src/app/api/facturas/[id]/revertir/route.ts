import { NextResponse } from "next/server";
import { ipDePeticion } from "@/lib/auditoria-utils";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { revertirEnImpuestos } from "@/lib/siat/anulacion";
import { BusySalesError, runMoneyTransaction } from "@/lib/sale-transaction";

export const maxDuration = 60;

// Como la reversión de CHAVIX: Impuestos devuelve la vigencia y la venta vuelve a contar (caja,
// crédito y asiento). El stock repuesto al anular no se descuenta otra vez.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await requirePermission("ventas_facturacion", "ANULAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const invoiceId = Number((await params).id);
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const invoice = Number.isSafeInteger(invoiceId)
    ? await prisma.factura.findFirst({
        where: { id: invoiceId, sucursalId: { in: branchAccess.branchIds } },
        select: { estado: true, siatFactura: { select: { estado: true } } },
      })
    : null;
  if (!invoice) return NextResponse.json({ error: "Factura no encontrada" }, { status: 404 });
  if (invoice.estado !== "ANULADA") return NextResponse.json({ error: "Solo se pueden revertir facturas anuladas." }, { status: 409 });

  // Si Impuestos ya la revirtió pero el sistema no alcanzó a guardarlo, solo se completa aquí.
  if (invoice.siatFactura?.estado !== "REVERTIDA") {
    const result = await revertirEnImpuestos(invoiceId, access.userId);
    if (!result.success) return NextResponse.json({ error: result.error }, { status: 409 });
  }

  try {
    await runMoneyTransaction(async (transaction) => {
      const restored = await transaction.factura.updateMany({ where: { id: invoiceId, estado: "ANULADA" }, data: { estado: "EMITIDA" } });
      if (restored.count !== 1) return;
      const sale = await transaction.factura.findUniqueOrThrow({ where: { id: invoiceId }, select: { montoTotal: true, idCajaSesion: true } });
      if (sale.idCajaSesion) {
        await transaction.cajaSesion.update({
          where: { id: sale.idCajaSesion },
          data: { totalVentas: { increment: sale.montoTotal }, cantidadVentas: { increment: 1 } },
        });
      }
      // Una venta solo se anula sin cobros, así que la deuda vuelve completa.
      const receivables = await transaction.cuentasPorCobrar.findMany({ where: { idFactura: invoiceId, estado: "ANULADA" }, select: { id: true, monto: true } });
      for (const account of receivables) {
        await transaction.cuentasPorCobrar.update({ where: { id: account.id }, data: { estado: "PENDIENTE", saldo: account.monto } });
      }
      await transaction.libroDiario.updateMany({
        where: { referencia: { in: [`FACT-${invoiceId}`, `NOTA_VENTA#${invoiceId}`, `NOTA_VENTA_COSTO#${invoiceId}`] } },
        data: { estado: "APROBADO" },
      });
      await transaction.auditoriaSystem.create({
        data: {
          tabla: "facturas",
          accion: "REVERTIR_ANULACION",
          ip: ipDePeticion(request),
          registroId: invoiceId,
          idUsuario: access.userId,
          datosAntes: { estado: "ANULADA" },
          datosDespues: { estado: "EMITIDA" },
        },
      });
    });
  } catch (error) {
    if (error instanceof BusySalesError) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error(`No se pudo completar la reversión de la venta #${invoiceId}.`, error);
    return NextResponse.json({ error: "Impuestos ya revirtió la anulación, pero falta guardarlo aquí. Vuelve a intentarlo." }, { status: 500 });
  }

  return NextResponse.json({ message: "Anulación revertida en Impuestos. La factura vuelve a estar vigente." });
}
