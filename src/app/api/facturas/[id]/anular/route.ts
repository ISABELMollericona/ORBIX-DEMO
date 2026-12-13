import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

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
    await prisma.$transaction(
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

        for (const line of invoice.detalles) {
          if (!line.producto.controlInventario) continue;

          const stock = await transaction.stock.findFirst({
            where: { idProducto: line.idProducto, sucursalId: invoice.sucursalId },
            select: { id: true, cantidadDisponible: true },
          });
          if (!stock) continue;
          await transaction.stock.update({
            where: { id: stock.id },
            data: {
              cantidadDisponible: { increment: line.cantidad },
              stockTotal: { increment: line.cantidad },
            },
          });

          const lot = line.idLote
            ? await transaction.lote.findUnique({
                where: { id: line.idLote },
                select: { id: true, numeroLote: true, fechaVencimiento: true, estado: true },
              })
            : null;
          const discarded = lot?.estado === "DESCARTADO";
          if (lot && !discarded) {
            const lotStock = await transaction.stockLote.findFirst({
              where: { idLote: lot.id },
              orderBy: { id: "asc" },
              select: { id: true },
            });
            if (lotStock) {
              await transaction.stockLote.update({
                where: { id: lotStock.id },
                data: { cantidad: { increment: line.cantidad } },
              });
            } else {
              await transaction.stockLote.create({ data: { idLote: lot.id, cantidad: line.cantidad } });
            }
          }

          const previous = new Prisma.Decimal(stock.cantidadDisponible);
          await transaction.movimientoInventario.create({
            data: {
              tipo: "INGRESO",
              subtipo: "ANULACION_VENTA",
              motivo: reasons[reasonCode],
              tipoDocumento: "NOTA_VENTA",
              idProducto: line.idProducto,
              idLote: lot?.id ?? null,
              numeroLote: lot?.numeroLote ?? null,
              fechaVencimientoLote: lot?.fechaVencimiento ?? null,
              cantidad: line.cantidad,
              stockAnterior: previous,
              stockPosterior: previous.plus(line.cantidad),
              documentoReferencia: `Anulación venta #${invoiceId}`,
              idUsuario: access.userId,
              sucursalId: invoice.sucursalId,
            },
          });

          // El lote se descartó después de la venta: lo que vuelve se da de baja
          // enseguida, para no dejar existencia que no se puede vender.
          if (lot && discarded) {
            await transaction.stock.update({
              where: { id: stock.id },
              data: {
                cantidadDisponible: { decrement: line.cantidad },
                stockTotal: { decrement: line.cantidad },
              },
            });
            await transaction.movimientoInventario.create({
              data: {
                tipo: "SALIDA",
                subtipo: "DESCARTE",
                motivo: "descarte",
                observacion: `Lote descartado: unidades de la venta anulada #${invoiceId}`,
                idProducto: line.idProducto,
                idLote: lot.id,
                numeroLote: lot.numeroLote,
                fechaVencimientoLote: lot.fechaVencimiento,
                cantidad: line.cantidad,
                stockAnterior: previous.plus(line.cantidad),
                stockPosterior: previous,
                idUsuario: access.userId,
                sucursalId: invoice.sucursalId,
              },
            });
          }
        }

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
            registroId: invoiceId,
            idUsuario: access.userId,
            datosAntes: { estado: invoice.estado },
            datosDespues: { estado: "ANULADA", codigoMotivo: reasonCode, motivo: reasons[reasonCode] },
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    if (error instanceof CancelError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error(`No se pudo anular la venta #${invoiceId}.`, error);
    return NextResponse.json({ error: "No se pudo anular la venta. No se aplicó ningún cambio." }, { status: 500 });
  }

  return NextResponse.json({
    message: "Nota de venta anulada correctamente (solo en el sistema; las notas de venta no se envían a SIAT).",
  });
}
