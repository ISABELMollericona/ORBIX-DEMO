import { ipDePeticion } from "@/lib/auditoria-utils";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { createAutomaticJournalEntry, decimalAmount, splitVat } from "@/lib/accounting";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { creditNoteReturns, paidShareCents, returnableByLine, returnToStock } from "@/lib/sale-money";
import { BusySalesError, runMoneyTransaction } from "@/lib/sale-transaction";

// Réplica de la nota de crédito de CHAVIX en el sistema (nota, devolución de stock y asiento).
// El envío, la anulación y la reversión ante el SIN no están conectados.
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const cents = (value: unknown) => Math.round(Number(value ?? 0) * 100);

class NoteError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "NoteError";
  }
}

type Client = Prisma.TransactionClient | typeof prisma;

// Líneas de la venta agrupadas por producto (como CHAVIX) y lo ya devuelto de cada una.
async function loadSale(client: Client, id: number, branchIds: number[]) {
  const invoice = await client.factura.findFirst({
    where: { id, sucursalId: { in: branchIds } },
    include: {
      siatFactura: { select: { cuf: true } },
      notasCredito: { where: { estado: { not: "ANULADA" } }, select: { detalles: { where: { seccion: "DEVOLUCION" }, select: { idProducto: true, cantidad: true } } } },
      devoluciones: { where: { estado: "COMPLETADA", idNotaCredito: null }, select: { idProducto: true, cantidad: true, cantidadAprobada: true } },
      detalles: {
        orderBy: { id: "asc" },
        include: {
          lote: { select: { id: true, numeroLote: true, fechaVencimiento: true } },
          producto: {
            select: {
              nombre: true,
              controlInventario: true,
              presentacion: true,
              marca: { select: { nombre: true } },
              stock: { where: { sucursalId: { in: branchIds } }, select: { sucursalId: true, cantidadDisponible: true } },
            },
          },
        },
      },
    },
  });
  if (!invoice) return null;

  const returned = new Map<number, number>();
  const add = (productId: number, quantity: unknown) => returned.set(productId, (returned.get(productId) ?? 0) + Number(quantity));
  for (const note of invoice.notasCredito) for (const line of note.detalles) if (line.idProducto !== null) add(line.idProducto, line.cantidad);
  for (const item of invoice.devoluciones) add(item.idProducto, item.cantidadAprobada ?? item.cantidad);

  const items = new Map<number, { productId: number; nombre: string; marca: string; unidad: string; cantidad: number; precio: number; descuento: number; subtotal: number; vencimiento: Date | null; existencia: number; devuelto: number }>();
  for (const line of invoice.detalles) {
    const current = items.get(line.idProducto);
    const gross = Number(line.cantidad) * Number(line.precioUnitario);
    items.set(line.idProducto, {
      productId: line.idProducto,
      nombre: line.producto.nombre,
      marca: line.producto.marca?.nombre ?? "",
      unidad: line.producto.presentacion ?? "",
      precio: Number(line.precioUnitario),
      vencimiento: current?.vencimiento ?? line.lote?.fechaVencimiento ?? null,
      existencia: line.producto.stock.filter((stock) => stock.sucursalId === invoice.sucursalId).reduce((sum, stock) => sum + Number(stock.cantidadDisponible), 0),
      devuelto: returned.get(line.idProducto) ?? 0,
      cantidad: (current?.cantidad ?? 0) + Number(line.cantidad),
      descuento: (current?.descuento ?? 0) + Math.max(0, gross - Number(line.subtotal)),
      subtotal: (current?.subtotal ?? 0) + Number(line.subtotal),
    });
  }
  return { invoice, items: [...items.values()] };
}

export async function GET(request: Request) {
  const access = await requirePermission("ventas_notacredito_debito", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branchIds = branchAccess.branchIds;
  const params = new URL(request.url).searchParams;

  if (params.has("factura")) {
    const sale = await loadSale(prisma, Number(params.get("factura")) || 0, branchIds);
    if (!sale) return NextResponse.json({ error: "Factura no encontrada." }, { status: 404 });
    return NextResponse.json({
      sale: {
        id: sale.invoice.id,
        facturaNo: sale.invoice.numeroFactura ?? String(sale.invoice.id),
        fecha: sale.invoice.fecha,
        nit: sale.invoice.nitCi,
        nombre: sale.invoice.nombreCliente,
        // factura.total ya viene neto: el importe es lo pagado más el descuento general.
        importe: (cents(sale.invoice.montoTotal) + cents(sale.invoice.descuento)) / 100,
        descuento: Number(sale.invoice.descuento),
        total: Number(sale.invoice.montoTotal),
        items: sale.items,
      },
    });
  }

  if (params.has("nota")) {
    const note = await prisma.notaCreditoDebito.findFirst({
      where: { id: Number(params.get("nota")) || 0, sucursalId: { in: branchIds } },
      include: { detalles: { orderBy: { id: "asc" } } },
    });
    if (!note) return NextResponse.json({ error: "Nota no encontrada." }, { status: 404 });
    const products = await prisma.producto.findMany({
      where: { id: { in: note.detalles.flatMap((line) => line.idProducto ?? []) } },
      select: { id: true, presentacion: true, marca: { select: { nombre: true } } },
    });
    const byId = new Map(products.map((product) => [product.id, product]));
    return NextResponse.json({
      note: {
        ...note,
        detalles: note.detalles.map((line) => {
          const product = byId.get(line.idProducto ?? 0);
          return { ...line, marca: product?.marca?.nombre ?? "", unidad: product?.presentacion ?? "" };
        }),
      },
    });
  }

  const from = params.get("desde") ?? "";
  const to = params.get("hasta") ?? "";
  const field = params.get("campo") ?? "";
  const search = (params.get("buscar") ?? "").trim().slice(0, 100);
  const range = {
    ...(dayPattern.test(from) ? { gte: new Date(`${from}T00:00:00-04:00`) } : {}),
    ...(dayPattern.test(to) ? { lte: new Date(`${to}T23:59:59.999-04:00`) } : {}),
  };
  const contains = { contains: search, mode: "insensitive" as const };
  const rate = await prisma.configuracion.findFirst({ where: { clave: "siat_tipo_cambio" }, select: { valor: true } });
  const exchangeRate = Number(rate?.valor) > 0 ? Number(rate?.valor) : 6.96;

  if (params.get("panel") === "venta") {
    const sales = await prisma.factura.findMany({
      where: {
        sucursalId: { in: branchIds },
        estado: "EMITIDA",
        fecha: range,
        ...(!search
          ? {}
          : field === "nro_factura"
            ? { numeroFactura: contains }
            : field === "nit"
              ? { nitCi: contains }
              : field === "nombre"
                ? { nombreCliente: contains }
                : { OR: [{ numeroFactura: contains }, { nitCi: contains }, { nombreCliente: contains }] }),
      },
      orderBy: [{ fecha: "desc" }, { id: "desc" }],
      take: 200,
      select: { id: true, numeroFactura: true, fecha: true, nitCi: true, nombreCliente: true, montoTotal: true },
    });
    return NextResponse.json({
      exchangeRate,
      rows: sales.map((sale) => ({
        id: sale.id,
        facturaNo: sale.numeroFactura ?? String(sale.id),
        fechaFactura: sale.fecha,
        nit: sale.nitCi,
        nombre: sale.nombreCliente,
        total: Number(sale.montoTotal),
      })),
    });
  }

  const notes = await prisma.notaCreditoDebito.findMany({
    where: {
      sucursalId: { in: branchIds },
      fechaNota: range,
      ...(!search
        ? {}
        : field === "nro_nota"
          ? { nroNota: contains }
          : field === "nro_factura"
            ? { facturaNo: contains }
            : field === "nit"
              ? { nitCiCex: contains }
              : field === "nombre"
                ? { nombreRazonSocial: contains }
                : { OR: [{ nroNota: contains }, { facturaNo: contains }, { nitCiCex: contains }, { nombreRazonSocial: contains }] }),
    },
    orderBy: [{ fechaNota: "desc" }, { id: "desc" }],
    take: 200,
  });
  return NextResponse.json({
    exchangeRate,
    rows: notes.map((note) => ({
      id: note.id,
      nroNota: note.nroNota,
      fechaEmision: note.fechaNota ?? note.createdAt,
      facturaNo: note.facturaNo,
      fechaFactura: note.fechaFactura,
      nit: note.nitCiCex,
      nombre: note.nombreRazonSocial,
    })),
  });
}

export async function POST(request: Request) {
  const access = await requirePermission("ventas_notacredito_debito", "CREAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });

  const text = (key: string, limit: number) => (typeof body[key] === "string" ? (body[key] as string).trim().slice(0, limit) : "");
  const nit = text("nit", 40);
  const name = text("nombre", 150);
  const noteDate = text("fechaNota", 10);
  const gloss = text("glosa", 500);
  const discount = Number(body.descuento ?? 0);
  const requested = new Map<number, number>();
  for (const item of Array.isArray(body.items) ? (body.items as { productId?: unknown; cantidad?: unknown }[]) : []) {
    const quantity = Math.round(Number(item.cantidad) * 100) / 100;
    if (Number.isSafeInteger(item.productId) && quantity > 0) requested.set(item.productId as number, quantity);
  }

  if (!nit) return NextResponse.json({ error: "Por favor ingrese NIT/CI/CEX" }, { status: 400 });
  if (!name) return NextResponse.json({ error: "Por favor ingrese Nombre/Razón Social" }, { status: 400 });
  if (!Number.isSafeInteger(body.idFactura)) return NextResponse.json({ error: "Cargue una factura para generar la nota." }, { status: 400 });
  if (!dayPattern.test(noteDate)) return NextResponse.json({ error: "Por favor ingrese Fecha de Nota" }, { status: 400 });
  if (!requested.size) return NextResponse.json({ error: "Debe especificar al menos una cantidad en los artículos de devolución." }, { status: 400 });
  if (!Number.isFinite(discount) || discount < 0) return NextResponse.json({ error: "El descuento no es válido." }, { status: 400 });

  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  try {
    const saved = await runMoneyTransaction(
      async (transaction) => {
        const sale = await loadSale(transaction, body.idFactura as number, branchAccess.branchIds);
        if (!sale) throw new NoteError("Factura no encontrada.", 404);
        const { invoice, items } = sale;
        if (invoice.estado !== "EMITIDA") throw new NoteError("La factura está anulada.", 409);

        const lines = [...requested].map(([productId, quantity]) => {
          const item = items.find((candidate) => candidate.productId === productId);
          if (!item) throw new NoteError("Un producto no se encontró en la factura original.", 400);
          if (quantity + item.devuelto > item.cantidad + 0.001) {
            throw new NoteError(`La cantidad devuelta (${quantity}) de "${item.nombre}" más lo ya devuelto en notas anteriores (${item.devuelto}) excede la cantidad original vendida (${item.cantidad}).`, 400);
          }
          return { item, quantity, subtotalCents: Math.round((cents(item.subtotal) * quantity) / item.cantidad) };
        });
        const amountCents = lines.reduce((sum, line) => sum + line.subtotalCents, 0);
        // Nunca se devuelve más de lo pagado: se respeta el descuento general de la venta.
        const paidCents = paidShareCents(
          invoice,
          items.map((item) => ({ idProducto: item.productId, cantidad: item.devuelto })),
          lines.map((line) => ({ idProducto: line.item.productId, cantidad: line.quantity })),
        );
        const totalCents = Math.max(0, Math.min(paidCents, amountCents - cents(discount)));
        const discountCents = amountCents - totalCents;

        const previous = await transaction.notaCreditoDebito.findMany({ select: { nroNota: true } });
        const number = String(previous.reduce((max, note) => Math.max(max, Number(note.nroNota) || 0), 0) + 1);

        // Cuánto queda por devolver en cada línea (lote), leído antes de guardar esta nota.
        const returnedBefore = await transaction.devolucionVenta.findMany({
          where: { idFactura: invoice.id, estado: "COMPLETADA", idNotaCredito: null },
          select: { idDetalleFactura: true, idProducto: true, cantidad: true, cantidadAprobada: true },
        });
        const available = returnableByLine(invoice.detalles, [
          ...returnedBefore.map((item) => ({ ...item, cantidad: item.cantidadAprobada ?? item.cantidad })),
          ...(await creditNoteReturns(transaction, [invoice.id])),
        ]);

        const note = await transaction.notaCreditoDebito.create({
          data: {
            tipo: "CREDITO",
            nroNota: number,
            nitCiCex: nit,
            nombreRazonSocial: name,
            fechaFactura: invoice.fecha,
            facturaNo: invoice.numeroFactura ?? String(invoice.id),
            fechaNota: new Date(`${noteDate}T12:00:00-04:00`),
            notaNo: number,
            glosaObservacion: gloss || null,
            importeFactura: decimalAmount(cents(invoice.montoTotal) + cents(invoice.descuento)),
            descuentoGeneral: invoice.descuento,
            totalFactura: invoice.montoTotal,
            importeDevolucion: decimalAmount(amountCents),
            descuentoDevolucion: decimalAmount(discountCents),
            totalDevolucion: decimalAmount(totalCents),
            estado: "ACTIVA",
            estadoSiat: invoice.siatFactura ? "PENDIENTE_EMISION" : null,
            cufFacturaOriginal: invoice.siatFactura?.cuf,
            idFactura: invoice.id,
            idUsuario: access.userId,
            sucursalId: invoice.sucursalId,
            detalles: {
              create: [
                ...items.map((item) => ({ seccion: "FACTURA", idProducto: item.productId, descripcion: item.nombre, cantidad: item.cantidad, precioUnitario: item.precio, subtotal: item.subtotal })),
                ...lines.map((line) => ({ seccion: "DEVOLUCION", idProducto: line.item.productId, descripcion: line.item.nombre, cantidad: line.quantity, precioUnitario: line.item.precio, subtotal: decimalAmount(line.subtotalCents) })),
              ],
            },
          },
          select: { id: true, nroNota: true },
        });

        const restock: { idProducto: number; idLote: number | null; cantidad: Prisma.Decimal }[] = [];
        for (const line of lines) {
          let pending = line.quantity;
          for (const detail of invoice.detalles) {
            if (pending <= 0) break;
            if (detail.idProducto !== line.item.productId || !detail.producto.controlInventario) continue;
            const free = Math.min(pending, available.get(detail.id) ?? 0);
            if (free <= 0) continue;
            const quantity = new Prisma.Decimal(free.toFixed(2));
            pending = Math.round((pending - quantity.toNumber()) * 100) / 100;
            restock.push({ idProducto: detail.idProducto, idLote: detail.lote?.id ?? null, cantidad: quantity });
          }
        }
        await returnToStock(transaction, invoice.sucursalId, restock, {
          tipo: "INGRESO",
          subtipo: "DEVOLUCION_VENTA",
          motivo: gloss || `Nota de crédito #${number}`,
          tipoDocumento: "NOTA_CREDITO",
          documentoReferencia: `Nota de crédito #${number}`,
          idUsuario: access.userId,
        });

        if (totalCents > 0) {
          // Como en CHAVIX: Devoluciones y Débito Fiscal IVA contra Caja.
          const vat = splitVat(decimalAmount(totalCents));
          await createAutomaticJournalEntry(transaction, {
            date: new Date(),
            description: `Nota Crédito #${number} - ${name}`,
            reference: `NC-${note.id}`,
            branchId: invoice.sucursalId,
            lines: [
              { accountKey: "devoluciones_ventas", debit: vat.base, gloss: `Devolución de venta NC #${number}` },
              { accountKey: "debito_fiscal", debit: vat.vat, gloss: "IVA nota crédito" },
              { accountKey: invoice.metodoPago === "CREDITO" ? "cuentas_por_cobrar" : "ventas_efectivo", credit: decimalAmount(totalCents), gloss: `Devolución en efectivo NC #${number}` },
            ],
          });
        }
        await transaction.auditoriaSystem.create({
          data: {
            tabla: "notas_credito_debito",
            accion: "CREAR_NOTA_CREDITO",
            ip: ipDePeticion(request),
            registroId: note.id,
            idUsuario: access.userId,
            datosDespues: { nroNota: number, idFactura: invoice.id, total: totalCents / 100 },
          },
        });
        return note;
      },
    );
    return NextResponse.json({ note: saved, message: `Nota de crédito #${saved.nroNota} guardada correctamente.` }, { status: 201 });
  } catch (error) {
    if (error instanceof NoteError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof BusySalesError) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error("No se pudo guardar la nota de crédito.", error);
    return NextResponse.json({ error: "No se pudo guardar la nota. No se aplicó ningún cambio." }, { status: 500 });
  }
}
