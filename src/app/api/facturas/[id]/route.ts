import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  let access = await requirePermission("facturas", "VER");
  if ("error" in access && access.status === 403) {
    access = await requirePermission("ventas_historial", "VER");
  }
  // El cajero sin permiso de historial igual ve el ticket de lo que él mismo vendió.
  let soloPropias = false;
  if ("error" in access && access.status === 403) {
    access = await requirePermission("ventas", "VER");
    soloPropias = true;
  }
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const { id } = await params;
  const invoiceId = Number(id);
  if (!Number.isSafeInteger(invoiceId) || invoiceId <= 0) {
    return NextResponse.json({ error: "El comprobante solicitado no es válido." }, { status: 400 });
  }

  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branchIds = branchAccess.branchIds;
  if (branchIds.length === 0) {
    return NextResponse.json({ error: "No tienes sucursales asignadas." }, { status: 403 });
  }

  const invoice = await prisma.factura.findFirst({
    where: { id: invoiceId, sucursalId: { in: branchIds }, ...(soloPropias ? { idUsuario: access.userId } : {}) },
    select: {
      id: true,
      numeroFactura: true,
      fecha: true,
      nombreCliente: true,
      nitCi: true,
      tipoDocumento: true,
      total: true,
      descuento: true,
      montoTotal: true,
      montoPago: true,
      cambio: true,
      metodoPago: true,
      montoEfectivo: true,
      montoTarjeta: true,
      montoTransferencia: true,
      montoDeposito: true,
      moneda: true,
      estado: true,
      tipoVenta: true,
      codigoEmisionSiat: true,
      leyenda: true,
      nitInvalido: true,
      sucursalId: true,
      sucursal: { select: { nombre: true } },
      cliente: { select: { correo: true, telefono: true, complemento: true } },
      usuario: { select: { nombre: true, apellidos: true, username: true } },
      siatFactura: {
        select: {
          estado: true,
          cuf: true,
          codigoRecepcion: true,
          codigoControl: true,
          codigoEmision: true,
        },
      },
      detalles: {
        orderBy: { id: "asc" },
        select: {
          id: true,
          cantidad: true,
          precioUnitario: true,
          subtotal: true,
          esBonificacion: true,
          descuentoValor: true,
          producto: { select: { nombre: true, codigo: true, unidadMedida: { select: { nombre: true } } } },
          lote: { select: { numeroLote: true, fechaVencimiento: true } },
        },
      },
    },
  });

  if (!invoice) {
    return NextResponse.json({ error: "No se encontró el comprobante en tus sucursales." }, { status: 404 });
  }

  return NextResponse.json({
    invoice: {
      ...invoice,
      total: Number(invoice.total),
      descuento: Number(invoice.descuento),
      montoTotal: Number(invoice.montoTotal),
      montoPago: Number(invoice.montoPago),
      cambio: Number(invoice.cambio),
      montoEfectivo: invoice.montoEfectivo === null ? null : Number(invoice.montoEfectivo),
      montoTarjeta: invoice.montoTarjeta === null ? null : Number(invoice.montoTarjeta),
      montoTransferencia: invoice.montoTransferencia === null ? null : Number(invoice.montoTransferencia),
      montoDeposito: invoice.montoDeposito === null ? null : Number(invoice.montoDeposito),
      vendedor: [invoice.usuario.nombre, invoice.usuario.apellidos].filter(Boolean).join(" ") || invoice.usuario.username,
      envio: invoice.siatFactura ? "SIAT" : "LOCAL",
      estadoSiat: invoice.siatFactura?.estado ?? null,
      codigoEmision: invoice.siatFactura?.codigoEmision ?? invoice.codigoEmisionSiat,
      detalles: invoice.detalles.map((detail) => ({
        ...detail,
        cantidad: Number(detail.cantidad),
        precioUnitario: Number(detail.precioUnitario),
        subtotal: Number(detail.subtotal),
        descuentoValor: detail.descuentoValor === null ? null : Number(detail.descuentoValor),
      })),
    },
  });
}
