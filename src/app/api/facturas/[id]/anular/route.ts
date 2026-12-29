import { ipDePeticion } from "@/lib/auditoria-utils";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { anularEnImpuestos } from "@/lib/siat/anulacion";
import { requirePermission } from "@/lib/require-permission";
import { returnToStock } from "@/lib/sale-money";
import { BusySalesError, runMoneyTransaction } from "@/lib/sale-transaction";

// Réplica de la anulación de CHAVIX: si la venta tiene factura aceptada, primero se anula
// ante Impuestos; después se deshace en el sistema (stock, caja y asiento contable).
const reasons: Record<number, string> = {
  1: "Factura mal emitida",
  3: "Datos de emisión incorrectos",
  4: "Factura devuelta",
};

class CancelError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "CancelError";
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requirePermission("ventas_facturacion", "ANULAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const invoiceId = Number((await params).id);
  if (!Number.isSafeInteger(invoiceId) || invoiceId <= 0) {
    return NextResponse.json({ error: "El comprobante solicitado no es válido." }, { status: 400 });
  }

  let body: { codigoMotivo?: unknown } | null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  const reasonCode = Number(body?.codigoMotivo);
  if (!Object.hasOwn(reasons, reasonCode)) {
    return NextResponse.json({ error: "Debe seleccionar un motivo de anulación." }, { status: 400 });
  }

  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  // Con factura: se revisa que la venta se pueda anular ANTES de avisar a Impuestos.
  const fiscal = await prisma.factura.findFirst({
    where: { id: invoiceId, sucursalId: { in: branchAccess.branchIds }, siatFactura: { isNot: null } },
    select: {
      estado: true,
      siatFactura: { select: { estado: true } },
      devoluciones: { where: { estado: { in: ["PENDIENTE", "AUTORIZADA", "COMPLETADA"] } }, select: { id: true }, take: 1 },
      notasCredito: { where: { estado: { not: "ANULADA" } }, select: { id: true }, take: 1 },
    },
  });
  const estadoFiscal = fiscal?.siatFactura?.estado ?? "";
  if (fiscal && !fiscal.estado.startsWith("ANULADA")) {
    if (fiscal.devoluciones.length || fiscal.notasCredito.length) {
      return NextResponse.json({ error: "La venta tiene devoluciones o notas registradas; no se puede anular." }, { status: 409 });
    }
    const cobros = await prisma.cuentasPorCobrar.findMany({ where: { idFactura: invoiceId }, select: { montoPagado: true } });
    if (cobros.some((c) => c.montoPagado.gt(0))) {
      return NextResponse.json({ error: "La venta a crédito ya tiene cobros registrados; no se puede anular." }, { status: 409 });
    }
    if (estadoFiscal === "REVERTIDA") {
      return NextResponse.json({ error: "El documento fue revertido, no se puede anular nuevamente." }, { status: 409 });
    }
    if (estadoFiscal === "PENDIENTE" || estadoFiscal === "ENVIANDO") {
      return NextResponse.json({ error: "Esta factura todavía no llegó a Impuestos. Envíala desde el Panel SIAT y después anúlala." }, { status: 409 });
    }
    if (["VALIDADA", "ENVIADA", "OBSERVADA"].includes(estadoFiscal)) {
      const result = await anularEnImpuestos(invoiceId, reasonCode, access.userId);
      if (!result.success) return NextResponse.json({ error: result.error }, { status: 409 });
    }
  }

  try {
    await runMoneyTransaction(
      async (transaction) => {
        const invoice = await transaction.factura.findFirst({
          where: { id: invoiceId, sucursalId: { in: branchAccess.branchIds } },
          select: {
            estado: true,
            tipoVenta: true,
            montoTotal: true,
            idCajaSesion: true,
            sucursalId: true,
            siatFactura: { select: { estado: true } },
            devoluciones: {
              where: { estado: { in: ["PENDIENTE", "AUTORIZADA", "COMPLETADA"] } },
              select: { id: true },
              take: 1,
            },
            notasCredito: { where: { estado: { not: "ANULADA" } }, select: { id: true }, take: 1 },
            detalles: {
              select: {
                idProducto: true,
                idLote: true,
                cantidad: true,
                producto: { select: { controlInventario: true } },
              },
            },
          },
        });
        if (!invoice) throw new CancelError("Factura no encontrada", 404);
        if (invoice.estado.startsWith("ANULADA")) throw new CancelError("Esta factura ya fue anulada", 422);
        if (invoice.siatFactura && ["VALIDADA", "ENVIADA", "OBSERVADA", "PENDIENTE", "ENVIANDO", "REVERTIDA"].includes(invoice.siatFactura.estado)) {
          throw new CancelError("La factura cambió mientras se anulaba. Vuelve a intentarlo.", 409);
        }
        if (invoice.devoluciones.length || invoice.notasCredito.length) {
          throw new CancelError("La venta tiene devoluciones o notas registradas; no se puede anular.", 409);
        }

        const receivables = await transaction.cuentasPorCobrar.findMany({
          where: { idFactura: invoiceId },
          select: { montoPagado: true },
        });
        if (receivables.some((account) => account.montoPagado.gt(0))) {
          throw new CancelError("La venta a crédito ya tiene cobros registrados; no se puede anular.", 409);
        }

        // Condicionado al estado leído: dos anulaciones simultáneas no devuelven el stock dos veces.
        const cancelled = await transaction.factura.updateMany({
          where: { id: invoiceId, estado: invoice.estado },
          data: { estado: "ANULADA" },
        });
        if (cancelled.count !== 1) throw new CancelError("Esta factura ya fue anulada", 422);

        // Lo de un lote descartado después de la venta entra y se da de baja enseguida,
        // para no dejar existencia que no se puede vender.
        await returnToStock(
          transaction,
          invoice.sucursalId,
          invoice.detalles.filter((line) => line.producto.controlInventario),
          {
            tipo: "INGRESO",
            subtipo: "ANULACION_VENTA",
            motivo: reasons[reasonCode],
            tipoDocumento: "NOTA_VENTA",
            documentoReferencia: `Anulación venta #${invoiceId}`,
            idUsuario: access.userId,
          },
          `Lote descartado: unidades de la venta anulada #${invoiceId}`,
        );

        if (invoice.idCajaSesion) {
          await transaction.cajaSesion.update({
            where: { id: invoice.idCajaSesion },
            data: { totalVentas: { decrement: invoice.montoTotal } },
          });
          await transaction.cajaSesion.updateMany({
            where: { id: invoice.idCajaSesion, cantidadVentas: { gt: 0 } },
            data: { cantidadVentas: { decrement: 1 } },
          });
        }

        await transaction.cuentasPorCobrar.updateMany({
          where: { idFactura: invoiceId },
          data: { estado: "ANULADA", saldo: new Prisma.Decimal(0) },
        });
        await transaction.libroDiario.updateMany({
          where: { referencia: { in: [`FACT-${invoiceId}`, `NOTA_VENTA#${invoiceId}`, `NOTA_VENTA_COSTO#${invoiceId}`] } },
          data: { estado: "ANULADO" },
        });
        await transaction.auditoriaSystem.create({
          data: {
            tabla: "facturas",
            accion: "ANULAR_VENTA",
            ip: ipDePeticion(request),
            registroId: invoiceId,
            idUsuario: access.userId,
            datosAntes: { estado: invoice.estado },
            datosDespues: { estado: "ANULADA", codigoMotivo: reasonCode, motivo: reasons[reasonCode] },
          },
        });
      },
    );
  } catch (error) {
    if (error instanceof CancelError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof BusySalesError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error(`No se pudo anular la venta #${invoiceId}.`, error);
    return NextResponse.json({ error: "No se pudo anular la venta. No se aplicó ningún cambio." }, { status: 500 });
  }

  return NextResponse.json({
    message: estadoFiscal === "ANULADA" || ["VALIDADA", "ENVIADA", "OBSERVADA"].includes(estadoFiscal)
      ? "Factura anulada en Impuestos y en el sistema."
      : "Venta anulada correctamente (solo en el sistema; no estaba aceptada por Impuestos).",
  });
}
