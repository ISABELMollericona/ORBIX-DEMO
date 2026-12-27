import { ipDePeticion } from "@/lib/auditoria-utils";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { requirePermission } from "@/lib/require-permission";
import { returnToStock } from "@/lib/sale-money";
import { BusySalesError, runMoneyTransaction } from "@/lib/sale-transaction";

// Réplica de la anulación de CHAVIX para notas de venta: solo en el sistema
// (stock, caja y asiento contable). La anulación ante el SIN no está conectada.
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
            siatFactura: { select: { id: true } },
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
        if (invoice.tipoVenta !== "NOTA_VENTA" || invoice.siatFactura) {
          throw new CancelError("La anulación de facturas ante el SIN todavía no está conectada en ORBIX.", 409);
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
    message: "Nota de venta anulada correctamente (solo en el sistema; las notas de venta no se envían a SIAT).",
  });
}
