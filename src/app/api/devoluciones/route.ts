import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

class ReturnError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ReturnError";
  }
}

export async function GET() {
  const access = await requirePermission("devoluciones", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branchIds = branchAccess.branchIds;
  if (!branchIds.length) return NextResponse.json({ invoices: [], returns: [] });

  const [invoices, returns] = await Promise.all([
    prisma.factura.findMany({
      where: {
        sucursalId: { in: branchIds },
        tipoVenta: "NOTA_VENTA",
        estado: "EMITIDA",
      },
      orderBy: { fecha: "desc" },
      take: 100,
      select: {
        id: true,
        fecha: true,
        nombreCliente: true,
        montoTotal: true,
        sucursalId: true,
        detalles: {
          orderBy: { id: "asc" },
          select: {
            id: true,
            idProducto: true,
            idLote: true,
            cantidad: true,
            precioUnitario: true,
            producto: { select: { nombre: true, granel: true } },
            lote: { select: { numeroLote: true, fechaVencimiento: true } },
          },
        },
      },
    }),
    prisma.devolucionVenta.findMany({
      where: { sucursalId: { in: branchIds } },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        idFactura: true,
        idProducto: true,
        idDetalleFactura: true,
        cantidad: true,
        cantidadAprobada: true,
        motivo: true,
        estado: true,
        observacion: true,
        createdAt: true,
        factura: { select: { nombreCliente: true } },
        producto: { select: { nombre: true } },
        detalleFactura: {
          select: { lote: { select: { numeroLote: true } } },
        },
      },
    }),
  ]);
  const activeReturns =
    invoices.length === 0
      ? []
      : await prisma.devolucionVenta.findMany({
          where: {
            idFactura: { in: invoices.map((invoice) => invoice.id) },
            estado: { in: ["PENDIENTE", "AUTORIZADA", "COMPLETADA"] },
          },
          select: {
            idFactura: true,
            idProducto: true,
            idDetalleFactura: true,
            cantidad: true,
          },
        });
  const reservedByDetail = new Map<number, number>();
  const legacyReservedByProduct = new Map<string, number>();
  for (const item of activeReturns) {
    if (item.idDetalleFactura !== null) {
      reservedByDetail.set(
        item.idDetalleFactura,
        (reservedByDetail.get(item.idDetalleFactura) ?? 0) + Number(item.cantidad),
      );
    } else {
      const key = `${item.idFactura}:${item.idProducto}`;
      legacyReservedByProduct.set(
        key,
        (legacyReservedByProduct.get(key) ?? 0) + Number(item.cantidad),
      );
    }
  }
  const legacyRemaining = new Map(legacyReservedByProduct);

  return NextResponse.json({
    invoices: invoices.map((invoice) => ({
      ...invoice,
      montoTotal: Number(invoice.montoTotal),
      detalles: invoice.detalles.map((detail) => {
        const key = `${invoice.id}:${detail.idProducto}`;
        const linkedReserved = reservedByDetail.get(detail.id) ?? 0;
        const availableBeforeLegacy = Math.max(0, Number(detail.cantidad) - linkedReserved);
        const legacyAvailable = legacyRemaining.get(key) ?? 0;
        const legacyAssigned = Math.min(availableBeforeLegacy, legacyAvailable);
        legacyRemaining.set(key, legacyAvailable - legacyAssigned);
        return {
          ...detail,
          cantidad: Number(detail.cantidad),
          precioUnitario: Number(detail.precioUnitario),
          cantidadDisponible: availableBeforeLegacy - legacyAssigned,
        };
      }),
    })),
    returns: returns.map((item) => ({
      ...item,
      cantidad: Number(item.cantidad),
      cantidadAprobada: item.cantidadAprobada === null ? null : Number(item.cantidadAprobada),
      lote: item.detalleFactura?.lote ?? null,
    })),
  });
}

export async function POST(request: Request) {
  const access = await requirePermission("devoluciones", "CREAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (
    !body ||
    typeof body !== "object" ||
    !("invoiceId" in body) ||
    typeof body.invoiceId !== "number" ||
    !Number.isSafeInteger(body.invoiceId) ||
    body.invoiceId <= 0 ||
    !("detailId" in body) ||
    typeof body.detailId !== "number" ||
    !Number.isSafeInteger(body.detailId) ||
    body.detailId <= 0 ||
    !("quantity" in body) ||
    typeof body.quantity !== "number" ||
    !Number.isFinite(body.quantity) ||
    body.quantity <= 0 ||
    body.quantity > 1_000
  ) {
    return NextResponse.json({ error: "Comprobante, producto o cantidad inválidos." }, { status: 400 });
  }
  const reason =
    "reason" in body && typeof body.reason === "string"
      ? body.reason.trim().slice(0, 250) || null
      : null;

  try {
    const returnRequest = await prisma.$transaction(
      async (transaction) => {
        const invoice = await transaction.factura.findFirst({
          where: {
            id: body.invoiceId as number,
            tipoVenta: "NOTA_VENTA",
            estado: "EMITIDA",
          },
          select: {
            id: true,
            sucursalId: true,
            detalles: {
              where: { id: body.detailId as number },
              select: {
                id: true,
                idProducto: true,
                cantidad: true,
                producto: { select: { granel: true } },
              },
            },
          },
        });
        if (!invoice || !invoice.sucursalId) {
          throw new ReturnError("Solo se aceptan devoluciones de notas de venta vigentes.", 404);
        }
        if (!branchAccess.branchIds.includes(invoice.sucursalId)) {
          throw new ReturnError("No tienes acceso a esta sucursal.", 403);
        }

        const line = invoice.detalles[0];
        if (!line) throw new ReturnError("El producto no pertenece a esta venta.", 400);
        if (!line.producto.granel && !Number.isInteger(body.quantity as number)) {
          throw new ReturnError("Este producto se devuelve en unidades enteras.", 400);
        }

        const [invoiceLines, productReturns, lineReturns, legacyReturns] = await Promise.all([
          transaction.detalleFactura.findMany({
            where: { idFactura: invoice.id, idProducto: line.idProducto },
            orderBy: { id: "asc" },
            select: { id: true, cantidad: true },
          }),
          transaction.devolucionVenta.aggregate({
            where: {
              idFactura: invoice.id,
              idProducto: line.idProducto,
              estado: { in: ["PENDIENTE", "AUTORIZADA", "COMPLETADA"] },
            },
            _sum: { cantidad: true },
          }),
          transaction.devolucionVenta.aggregate({
            where: {
              idDetalleFactura: line.id,
              estado: { in: ["PENDIENTE", "AUTORIZADA", "COMPLETADA"] },
            },
            _sum: { cantidad: true },
          }),
          transaction.devolucionVenta.aggregate({
            where: {
              idFactura: invoice.id,
              idProducto: line.idProducto,
              idDetalleFactura: null,
              estado: { in: ["PENDIENTE", "AUTORIZADA", "COMPLETADA"] },
            },
            _sum: { cantidad: true },
          }),
        ]);
        let legacyRemaining = Number(legacyReturns._sum?.cantidad ?? 0);
        let legacyForLine = 0;
        for (const invoiceLine of invoiceLines) {
          const reserved = Math.min(Number(invoiceLine.cantidad), legacyRemaining);
          if (invoiceLine.id === line.id) legacyForLine = reserved;
          legacyRemaining -= reserved;
        }

        const alreadyRequested = Number(productReturns._sum?.cantidad ?? 0);
        const soldTotal = invoiceLines.reduce((sum, invoiceLine) => sum + Number(invoiceLine.cantidad), 0);
        if (alreadyRequested + (body.quantity as number) > soldTotal) {
          throw new ReturnError("La cantidad solicitada supera las unidades todavía disponibles para devolución.", 409);
        }
        const lineReserved =
          Number(lineReturns._sum?.cantidad ?? 0) + legacyForLine;
        if (lineReserved + (body.quantity as number) > Number(line.cantidad)) {
          throw new ReturnError("La cantidad solicitada supera las unidades disponibles de este lote.", 409);
        }

        return transaction.devolucionVenta.create({
          data: {
            idFactura: invoice.id,
            idProducto: line.idProducto,
            idDetalleFactura: line.id,
            cantidad: Number((body.quantity as number).toFixed(3)),
            motivo: reason,
            estado: "PENDIENTE",
            idUsuarioRegistra: access.userId,
            sucursalId: invoice.sucursalId,
            fechaDevolucion: new Date(),
          },
          select: { id: true, idFactura: true, cantidad: true, estado: true },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return NextResponse.json({ returnRequest }, { status: 201 });
  } catch (error) {
    if (error instanceof ReturnError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}

export async function PATCH(request: Request) {
  const access = await requirePermission("devoluciones", "AUTORIZAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (
    !body ||
    typeof body !== "object" ||
    !("id" in body) ||
    typeof body.id !== "number" ||
    !Number.isSafeInteger(body.id) ||
    body.id <= 0 ||
    !("action" in body) ||
    (body.action !== "APROBAR" && body.action !== "RECHAZAR") ||
    (body.action === "RECHAZAR" &&
      (!("observation" in body) || typeof body.observation !== "string" || body.observation.trim().length < 2))
  ) {
    return NextResponse.json({ error: "Solicitud o decisión inválidas." }, { status: 400 });
  }
  const rejectionObservation =
    body.action === "RECHAZAR" &&
    "observation" in body &&
    typeof body.observation === "string"
      ? body.observation.trim().slice(0, 250)
      : null;

  try {
    const result = await prisma.$transaction(
      async (transaction) => {
        const requestReturn = await transaction.devolucionVenta.findFirst({
          where: { id: body.id as number, estado: "PENDIENTE" },
          include: {
            factura: {
              select: {
                id: true,
                sucursalId: true,
                estado: true,
                tipoVenta: true,
                metodoPago: true,
              },
            },
            producto: { select: { id: true, nombre: true, controlInventario: true, granel: true } },
            detalleFactura: {
              select: {
                id: true,
                idFactura: true,
                idProducto: true,
                idLote: true,
                cantidad: true,
                precioUnitario: true,
                lote: {
                  select: {
                    id: true,
                    idProducto: true,
                    sucursalId: true,
                    numeroLote: true,
                    fechaVencimiento: true,
                    estado: true,
                  },
                },
              },
            },
          },
        });
        if (!requestReturn) throw new ReturnError("La solicitud ya fue procesada o no existe.", 409);
        const branchId = requestReturn.sucursalId;
        if (!branchId) throw new ReturnError("La devolución no tiene sucursal asociada.", 409);
        if (!branchAccess.branchIds.includes(branchId)) {
          throw new ReturnError("No tienes acceso a esta sucursal.", 403);
        }
        if (body.action === "RECHAZAR") {
          const updated = await transaction.devolucionVenta.updateMany({
            where: { id: requestReturn.id, estado: "PENDIENTE" },
            data: {
              estado: "RECHAZADA",
              idUsuarioAutoriza: access.userId,
              fechaAutorizacion: new Date(),
              observacion: rejectionObservation,
            },
          });
          if (updated.count !== 1) throw new ReturnError("La solicitud ya fue procesada.", 409);
          return { state: "RECHAZADA" };
        }

        if (
          requestReturn.factura.estado !== "EMITIDA" ||
          requestReturn.factura.tipoVenta !== "NOTA_VENTA"
        ) {
          throw new ReturnError("Solo se pueden aprobar devoluciones de notas de venta vigentes.", 409);
        }
        const cashier =
          requestReturn.factura.metodoPago === "EFECTIVO"
            ? await transaction.cajaSesion.findFirst({
                where: { idUsuario: access.userId, sucursalId: branchId, estado: "ABIERTA" },
                orderBy: { fechaApertura: "desc" },
                select: { id: true },
              })
            : null;
        if (requestReturn.factura.metodoPago === "EFECTIVO" && !cashier) {
          throw new ReturnError("Abre una caja en esta sucursal para registrar el reembolso en efectivo.", 409);
        }

        const saleLine =
          requestReturn.detalleFactura ??
          (await transaction.detalleFactura.findFirst({
            where: { idFactura: requestReturn.idFactura, idProducto: requestReturn.idProducto },
            orderBy: { id: "asc" },
            select: {
              id: true,
              idFactura: true,
              idProducto: true,
              idLote: true,
              cantidad: true,
              precioUnitario: true,
              lote: {
                select: {
                  id: true,
                  idProducto: true,
                  sucursalId: true,
                  numeroLote: true,
                  fechaVencimiento: true,
                  estado: true,
                },
              },
            },
          }));
        if (
          !saleLine ||
          saleLine.idFactura !== requestReturn.idFactura ||
          saleLine.idProducto !== requestReturn.idProducto
        ) {
          throw new ReturnError("El producto no pertenece a la venta original.", 409);
        }

        const [saleLines, productReturns, lineReturns, legacyReturns] = await Promise.all([
          transaction.detalleFactura.findMany({
            where: { idFactura: requestReturn.idFactura, idProducto: requestReturn.idProducto },
            orderBy: { id: "asc" },
            select: { id: true, cantidad: true },
          }),
          transaction.devolucionVenta.aggregate({
            where: {
              idFactura: requestReturn.idFactura,
              idProducto: requestReturn.idProducto,
              id: { not: requestReturn.id },
              estado: { in: ["PENDIENTE", "AUTORIZADA", "COMPLETADA"] },
            },
            _sum: { cantidad: true },
          }),
          transaction.devolucionVenta.aggregate({
            where: {
              idDetalleFactura: saleLine.id,
              id: { not: requestReturn.id },
              estado: { in: ["PENDIENTE", "AUTORIZADA", "COMPLETADA"] },
            },
            _sum: { cantidad: true },
          }),
          transaction.devolucionVenta.aggregate({
            where: {
              idFactura: requestReturn.idFactura,
              idProducto: requestReturn.idProducto,
              idDetalleFactura: null,
              id: { not: requestReturn.id },
              estado: { in: ["PENDIENTE", "AUTORIZADA", "COMPLETADA"] },
            },
            _sum: { cantidad: true },
          }),
        ]);
        const returnQuantity = new Prisma.Decimal(requestReturn.cantidad);
        const returnQuantityNumber = Number(returnQuantity);
        const soldTotal = saleLines.reduce((sum, line) => sum + Number(line.cantidad), 0);
        if (Number(productReturns._sum?.cantidad ?? 0) + returnQuantityNumber > soldTotal) {
          throw new ReturnError("La cantidad aprobada supera las unidades disponibles de la venta.", 409);
        }
        let legacyRemaining = Number(legacyReturns._sum?.cantidad ?? 0);
        let legacyForLine = 0;
        for (const line of saleLines) {
          const reserved = Math.min(Number(line.cantidad), legacyRemaining);
          if (line.id === saleLine.id) legacyForLine = reserved;
          legacyRemaining -= reserved;
        }
        if (
          Number(lineReturns._sum?.cantidad ?? 0) + legacyForLine + returnQuantityNumber >
          Number(saleLine.cantidad)
        ) {
          throw new ReturnError("La cantidad aprobada supera las unidades disponibles del lote original.", 409);
        }

        const refundCents =
          Math.round(
            Math.round(Number(saleLine.precioUnitario) * 100) *
            Number(returnQuantity),
          );
        if (!Number.isSafeInteger(refundCents) || refundCents <= 0) {
          throw new ReturnError("El monto del reembolso no es válido.", 409);
        }
        const refund = new Prisma.Decimal((refundCents / 100).toFixed(2));
        if (requestReturn.producto.controlInventario) {
          const lot = saleLine.idLote
            ? await transaction.lote.findFirst({
                where: {
                  id: saleLine.idLote,
                  idProducto: requestReturn.idProducto,
                  sucursalId: branchId,
                },
                select: {
                  id: true,
                  numeroLote: true,
                  fechaVencimiento: true,
                  estado: true,
                },
              })
            : null;
          if (saleLine.idLote && !lot) {
            throw new ReturnError("No se encontró el lote original de la venta en esta sucursal.", 409);
          }
          if (lot?.estado === "DESCARTADO") {
            throw new ReturnError("No se puede reponer la devolución en un lote descartado.", 409);
          }

          const stock = await transaction.stock.findFirst({
            where: { idProducto: requestReturn.idProducto, sucursalId: branchId },
            select: { id: true, cantidadDisponible: true, stockTotal: true },
          });
          const previous = new Prisma.Decimal(stock?.cantidadDisponible ?? 0);
          if (stock) {
            await transaction.stock.update({
              where: { id: stock.id },
              data: {
                cantidadDisponible: { increment: returnQuantity },
                stockTotal: { increment: returnQuantity },
              },
            });
          } else {
            await transaction.stock.create({
              data: {
                idProducto: requestReturn.idProducto,
                sucursalId: branchId,
                cantidadDisponible: returnQuantity,
                stockTotal: returnQuantity,
              },
            });
          }
          if (lot) {
            const lotStock = await transaction.stockLote.findFirst({
              where: { idLote: lot.id },
              orderBy: { id: "asc" },
              select: { id: true },
            });
            if (lotStock) {
              await transaction.stockLote.update({
                where: { id: lotStock.id },
                data: { cantidad: { increment: returnQuantity } },
              });
            } else {
              await transaction.stockLote.create({
                data: { idLote: lot.id, cantidad: returnQuantity },
              });
            }
          }
          await transaction.movimientoInventario.create({
            data: {
              tipo: "INGRESO",
              subtipo: "DEVOLUCION_VENTA",
              motivo: "Devolución aprobada",
              tipoDocumento: "DEVOLUCION",
              idProducto: requestReturn.idProducto,
              idLote: lot?.id ?? null,
              numeroLote: lot?.numeroLote ?? null,
              fechaVencimientoLote: lot?.fechaVencimiento ?? null,
              cantidad: returnQuantity,
              stockAnterior: previous,
              stockPosterior: previous.plus(returnQuantity),
              documentoReferencia: `DEVOLUCION #${requestReturn.id}`,
              idUsuario: access.userId,
              sucursalId: branchId,
            },
          });
        }

        await transaction.cobroIngreso.create({
          data: {
            concepto: `Reembolso por devolución #${requestReturn.id}`,
            monto: refund,
            tipo: "EGRESO",
            metodoPago: requestReturn.factura.metodoPago,
            referencia: `VENTA #${requestReturn.idFactura}`,
            idUsuario: access.userId,
            sucursalId: branchId,
          },
        });
        if (cashier) {
          const updatedCashier = await transaction.cajaSesion.updateMany({
            where: { id: cashier.id, estado: "ABIERTA" },
            data: { totalEgresos: { increment: refund } },
          });
          if (updatedCashier.count !== 1) {
            throw new ReturnError("La caja se cerró durante el proceso; vuelve a intentarlo.", 409);
          }
        }
        const updated = await transaction.devolucionVenta.updateMany({
          where: { id: requestReturn.id, estado: "PENDIENTE" },
          data: {
            estado: "COMPLETADA",
            cantidadAprobada: returnQuantityNumber,
            idUsuarioAutoriza: access.userId,
            fechaAutorizacion: new Date(),
            fechaCompletacion: new Date(),
            observacion: `Reembolso registrado por ${refund.toFixed(2)} BOB.`,
          },
        });
        if (updated.count !== 1) throw new ReturnError("La solicitud ya fue procesada.", 409);
        return { state: "COMPLETADA", refund: Number(refund) };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ReturnError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
