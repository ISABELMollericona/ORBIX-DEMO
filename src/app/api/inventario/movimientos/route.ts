import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { availableStock, brandNames } from "../lookups";
import { getBranchPrices } from "@/lib/branch-prices";
import { discardLot, MovementError, registerIncome, registerOutflow } from "@/lib/inventory-movements";
import { conflictMessage, isTransactionConflict, runInventoryTransaction } from "@/lib/inventory-transaction";
import { prisma } from "@/lib/prisma";
import { BusySalesError, runSaleTransaction } from "@/lib/sale-transaction";
import { requirePermission } from "@/lib/require-permission";
import { fechaDelEnvio, sinDuplicar } from "@/lib/offline/servidor";

const boliviaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" });
const incomeReasons = ["ajuste", "devolucion_proveedor", "donacion", "merma"];
const outflowReasons: Record<string, string> = {
  Venta: "venta",
  "Devolución": "ajuste",
  Ajuste: "ajuste",
  Baja: "descarte",
  Merma: "merma",
  "Producción": "venta",
  "Transformación": "ajuste",
  Vencimiento: "descarte",
};

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const isDay = (value: string | null): value is string => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
const dayStart = (day: string) => new Date(`${day}T00:00:00.000-04:00`);
const dayEnd = (day: string) => new Date(`${day}T23:59:59.999-04:00`);
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "") || null;
const positiveId = (value: unknown) => (typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null);
const amount = (value: unknown, max: number) => (typeof value === "number" && value >= 0 && value <= max ? value : null);
const calendarDay = (value: unknown) => {
  if (typeof value !== "string" || !isDay(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? date : null;
};
const optional = (value: Prisma.Decimal | null) => (value === null ? null : Number(value));

const movementSelect = {
  id: true,
  motivo: true,
  subtipo: true,
  tipoDocumento: true,
  cantidad: true,
  documentoReferencia: true,
  observacion: true,
  createdAt: true,
  idLote: true,
  numeroLote: true,
  fechaVencimientoLote: true,
  costoUnitario: true,
  fechaDocumento: true,
  precioVenta: true,
  tipoCambio: true,
  precioCompraTc: true,
  precioVentaTc: true,
  idProducto: true,
  sucursalId: true,
  producto: { select: { nombre: true, precioVenta: true, precioCompra: true } },
} satisfies Prisma.MovimientoInventarioSelect;

type Row = Prisma.MovimientoInventarioGetPayload<{ select: typeof movementSelect }>;

const serialize = (row: Row) => ({ ...row, cantidad: Number(row.cantidad), costoUnitario: optional(row.costoUnitario), fechaDocumento: row.fechaDocumento?.toISOString().slice(0, 10) ?? null, precioVenta: optional(row.precioVenta), tipoCambio: optional(row.tipoCambio), precioCompraTc: optional(row.precioCompraTc), precioVentaTc: optional(row.precioVentaTc), producto: {
  nombre: row.producto.nombre,
  precioVenta: Number(row.producto.precioVenta),
  precioCompra: Number(row.producto.precioCompra),
} });

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const type = params.get("tipo");
  if (type !== "INGRESO" && type !== "SALIDA") return fail("Tipo de movimiento inválido.", 400);

  const access = await requirePermission(type === "INGRESO" ? "inventario_ingresos" : "inventario_salidas", "VER");
  if ("error" in access) return fail(access.error!, access.status!);
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return fail("Usuario inactivo.", 401);

  const branchId = branchAccess.selectedBranchId;
  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  if (!branchId) return NextResponse.json({ branches, selectedBranchId: null, products: [], movements: [] });

  // "Ver datos de": solo cambia lo que se consulta; se registra siempre en la sucursal activa.
  const view = params.get("ver");
  const scope = view === "todas" || (!view && branchAccess.consolidated)
    ? { in: branchAccess.branchIds }
    : branchAccess.branchIds.includes(Number(view)) ? Number(view) : branchId;

  // Líneas de un documento del historial (doble clic).
  const id = Number(params.get("id"));
  if (id > 0) {
    const first = await prisma.movimientoInventario.findFirst({
      where: { id, tipo: type, sucursalId: scope },
      select: movementSelect,
    });
    if (!first) return fail("Movimiento no encontrado", 404);
    let rows = [first];
    if (type === "SALIDA" && first.documentoReferencia) {
      const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(first.createdAt);
      rows = await prisma.movimientoInventario.findMany({
        where: {
          tipo: type,
          sucursalId: first.sucursalId,
          documentoReferencia: first.documentoReferencia,
          motivo: first.motivo,
          createdAt: { gte: dayStart(day), lte: dayEnd(day) },
        },
        orderBy: { id: "asc" },
        select: movementSelect,
      });
    }
    return NextResponse.json({ movements: rows.map(serialize) });
  }

  if (params.get("vista") === "productos") {
    const [products, lots, brands, stock, company, lastMovement, rate] = await Promise.all([
      prisma.producto.findMany({
        where: { estado: "ACTIVO", controlInventario: true },
        orderBy: { nombre: "asc" },
        select: {
          id: true,
          nombre: true,
          codigo: true,
          ubicacion: true,
          cantMinInventario: true,
          codigoBarras: true,
          precioVenta: true,
          precioCompra: true,
          idMarca: true,
        },
      }),
      prisma.lote.findMany({
        where: { sucursalId: branchId, estado: "ACTIVO", stockLotes: { some: { cantidad: { gt: 0 } } } },
        orderBy: [{ fechaVencimiento: "asc" }, { id: "asc" }],
        select: {
          id: true,
          idProducto: true,
          numeroLote: true,
          fechaVencimiento: true,
          stockLotes: { select: { cantidad: true } },
        },
      }),
      brandNames(),
      availableStock(branchId),
      prisma.configuracion.findUnique({ where: { clave: "razon_social" }, select: { valor: true } }),
      // Número «IN…» que le tocaría al próximo ingreso (el ingreso se identifica por el id de su movimiento).
      prisma.movimientoInventario.aggregate({ _max: { id: true } }),
      prisma.configuracion.findUnique({ where: { clave: "siat_tipo_cambio" }, select: { valor: true } }),
    ]);
    const prices = await getBranchPrices(branchId, products.map((product) => product.id));
    const lotsByProduct = new Map<number, { id: number; numeroLote: string; vencimiento: string; cantidad: number }[]>();
    for (const lot of lots) {
      const list = lotsByProduct.get(lot.idProducto) ?? [];
      list.push({
        id: lot.id,
        numeroLote: lot.numeroLote,
        vencimiento: lot.fechaVencimiento?.toISOString().slice(0, 10) ?? "",
        cantidad: lot.stockLotes.reduce((sum, row) => sum + Number(row.cantidad), 0),
      });
      lotsByProduct.set(lot.idProducto, list);
    }
    return NextResponse.json({
      company: company?.valor || "ORBIX",
      tipoCambio: Number(rate?.valor) > 0 ? Number(rate?.valor) : 1,
      branches,
      selectedBranchId: branchAccess.consolidated ? "todas" : branchId,
      nextNumber: (lastMovement._max.id ?? 0) + 1,
      products: products.map((product) => {
        const existencia = stock.get(product.id) ?? 0;
        const productLots = lotsByProduct.get(product.id) ?? [];
        const withoutLot = existencia - productLots.reduce((sum, lot) => sum + lot.cantidad, 0);
        return {
          id: product.id,
          nombre: product.nombre,
          marca: (product.idMarca && brands.get(product.idMarca)) || "",
          codigoBarras: product.codigoBarras ?? "",
          codigo: product.codigo ?? "",
          ubicacion: product.ubicacion ?? "",
          minimo: Number(product.cantMinInventario),
          precioVenta: prices.get(product.id) ?? Number(product.precioVenta),
          precioCompra: Number(product.precioCompra),
          existencia,
          lotes: productLots,
          sinLote: Math.max(0, Math.round(withoutLot * 1_000) / 1_000),
        };
      }),
    });
  }

  const from = params.get("desde");
  const to = params.get("hasta");
  const reason = params.get("motivo");
  const rows = await prisma.movimientoInventario.findMany({
    where: {
      tipo: type,
      sucursalId: scope,
      // Vale la fecha elegida en el formulario; los movimientos sin ella usan la de registro.
      ...(isDay(from) || isDay(to)
        ? { OR: [
          { fechaDocumento: { ...(isDay(from) ? { gte: new Date(`${from}T00:00:00.000Z`) } : {}), ...(isDay(to) ? { lte: new Date(`${to}T00:00:00.000Z`) } : {}) } },
          { fechaDocumento: null, createdAt: { ...(isDay(from) ? { gte: dayStart(from) } : {}), ...(isDay(to) ? { lte: dayEnd(to) } : {}) } },
        ] }
        : {}),
      ...(reason ? { motivo: reason } : {}),
      // Como en CHAVIX, el historial de ingresos no repite las compras.
      ...(type === "INGRESO" ? { NOT: { subtipo: { in: ["COMPRA", "EDICION_COMPRA"] } } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: type === "INGRESO" ? 50 : 1_000,
    select: movementSelect,
  });

  if (type === "INGRESO") return NextResponse.json({ movements: rows.map(serialize) });

  // Salidas: una fila por documento, día y motivo.
  const groups = new Map<string, ReturnType<typeof serialize> & { items: number }>();
  for (const row of rows) {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(row.createdAt);
    const key = `${row.documentoReferencia || `#${row.id}`}|${day}|${row.motivo}`;
    const group = groups.get(key);
    if (group) group.items += 1;
    else groups.set(key, { ...serialize(row), items: 1 });
  }
  return NextResponse.json({ movements: [...groups.values()].slice(0, 50) });
}

async function registrar(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail("Solicitud inválida.", 400);
  }
  const type = body?.tipo;
  if (type !== "INGRESO" && type !== "SALIDA" && type !== "DESCARTE") return fail("Tipo de movimiento inválido.", 400);

  const access = type === "DESCARTE"
    ? await requirePermission("inventario_lotes", "ESTADO")
    : await requirePermission(type === "INGRESO" ? "inventario_ingresos" : "inventario_salidas", "CREAR");
  if ("error" in access) return fail(access.error!, access.status!);
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess?.selectedBranchId) return fail("No tienes una sucursal activa.", 403);
  const branchId = branchAccess.selectedBranchId;
  const userId = access.userId;

  const run = async (work: (tx: Prisma.TransactionClient) => Promise<void>) => {
    try {
      // Las salidas tocan las mismas existencias que las ventas: hacen la misma fila
      // para no cancelarse entre sí cuando varias cajas guardan a la vez.
      if (type === "INGRESO") await runInventoryTransaction(work);
      else await runSaleTransaction(work, { timeout: 60_000, busyMessage: conflictMessage });
      return null;
    } catch (error) {
      if (error instanceof MovementError) return fail(error.message, error.status);
      if (error instanceof BusySalesError || isTransactionConflict(error)) return fail(conflictMessage, 409);
      console.error("No se pudo registrar el movimiento de inventario.", error);
      return fail("No se pudo registrar el movimiento por un error interno.", 500);
    }
  };

  if (type === "DESCARTE") {
    const lotId = positiveId(body.loteId);
    if (!lotId) return fail("Lote inválido.", 400);
    const response = await run((tx) =>
      discardLot(tx, {
        lotId,
        branchIds: branchAccess.branchIds,
        userId,
        note: text(body.motivo, 500) ?? "Descarte manual desde inventario",
      }),
    );
    return response ?? NextResponse.json({ message: "Lote descartado correctamente" });
  }

  const lines = Array.isArray(body.lineas) ? (body.lineas as Record<string, unknown>[]) : [];
  if (lines.length === 0 || lines.length > 200) return fail("Agrega al menos un producto a la tabla", 400);
  const document = text(body.documento, type === "INGRESO" ? 100 : 255);
  const note = text(body.observacion, 500);
  const documentType = typeof body.tipoDocumento === "string" ? body.tipoDocumento : "";
  const reason = type === "INGRESO" ? String(body.motivo ?? "") : outflowReasons[documentType];
  if (!reason || (type === "INGRESO" && !incomeReasons.includes(reason))) return fail("Motivo inválido.", 400);

  // Si no se eligió fecha y el registro llega tarde, vale el día en que se hizo.
  const ocurrido = fechaDelEnvio(request);
  const date = calendarDay(body.fecha || (ocurrido && boliviaDay.format(ocurrido)));
  if (body.fecha && !date) return fail("Fecha inválida.", 400);
  const exchange = amount(body.tipoCambio, 10_000) || null;

  const ids = lines.map((line) => positiveId(line.productId));
  const products = await prisma.producto.findMany({
    where: { id: { in: ids.filter((value): value is number => value !== null) }, estado: "ACTIVO", controlInventario: true },
    select: { id: true, nombre: true },
  });
  const names = new Map(products.map((product) => [product.id, product.nombre]));

  for (const [index, line] of lines.entries()) {
    const productId = ids[index];
    const quantity = line.cantidad;
    if (!productId || !names.has(productId)) return fail(`Error en producto ${index + 1}: producto inválido.`, 422);
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > 1_000_000) {
      return fail(`Error en producto ${index + 1}: la cantidad debe ser un número entero mayor a 0.`, 422);
    }
    // Un lote mal escrito no se cambia por otro en silencio.
    if (type === "SALIDA" && line.loteId != null && !positiveId(line.loteId)) {
      return fail(`Error en producto ${index + 1}: lote inválido.`, 422);
    }
    if (type === "INGRESO") {
      if (!line.vencimiento && !line.numeroLote) {
        return fail(`Error en producto ${index + 1}: Todo ingreso requiere lote: indique número de lote (Nro. Documento) y fecha de vencimiento.`, 422);
      }
      if (line.vencimiento && !line.numeroLote) {
        return fail(`Error en producto ${index + 1}: Para registrar un lote indique el número de lote (Nro. Documento).`, 422);
      }
      if (line.numeroLote && (typeof line.vencimiento !== "string" || !isDay(line.vencimiento))) {
        return fail(`Error en producto ${index + 1}: Para registrar un lote indique la fecha de vencimiento.`, 422);
      }
    }
  }

  const response = await run(async (tx) => {
    for (const [index, line] of lines.entries()) {
      const productId = ids[index]!;
      try {
        if (type === "INGRESO") {
          const expiry = typeof line.vencimiento === "string" && isDay(line.vencimiento) ? line.vencimiento : null;
          await registerIncome(tx, {
            productId,
            branchId,
            userId,
            quantity: line.cantidad as number,
            reason,
            lotNumber: text(line.numeroLote, 100),
            expiry,
            document,
            note,
            date,
            exchange,
          });
        } else {
          await registerOutflow(tx, {
            productId,
            branchId,
            userId,
            quantity: line.cantidad as number,
            reason,
            documentType,
            lotId: positiveId(line.loteId),
            noLot: line.sinLote === true,
            document,
            note,
            movementId: positiveId(line.movimientoId),
            unitCost: amount(line.costo, 1_000_000),
            date,
            exchange,
            salePrice: amount(line.venta, 1_000_000),
            unitCostConverted: amount(line.costoTc, 1_000_000_000),
            salePriceConverted: amount(line.ventaTc, 1_000_000_000),
          });
        }
      } catch (error) {
        if (error instanceof MovementError) {
          throw new MovementError(
            type === "INGRESO"
              ? `Error en producto ${index + 1}: ${error.message}`
              : `Producto ${index + 1} (${names.get(productId)}): ${error.message}`,
            error.status,
          );
        }
        throw error;
      }
    }
  });
  return response ?? NextResponse.json({
    message: type === "INGRESO"
      ? `Ingreso registrado correctamente con ${lines.length} productos`
      : `${lines.length} salida(s) registrada(s) correctamente.`,
  });
}

export const POST = sinDuplicar(registrar);
