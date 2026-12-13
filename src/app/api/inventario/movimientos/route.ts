import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { getBranchPrices } from "@/lib/branch-prices";
import { discardLot, MovementError, registerIncome, registerOutflow } from "@/lib/inventory-movements";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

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
  idProducto: true,
  sucursalId: true,
  producto: { select: { nombre: true, precioVenta: true, precioCompra: true } },
} satisfies Prisma.MovimientoInventarioSelect;

type Row = Prisma.MovimientoInventarioGetPayload<{ select: typeof movementSelect }>;

const serialize = (row: Row) => ({ ...row, cantidad: Number(row.cantidad), producto: {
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
    const [products, lots] = await Promise.all([
      prisma.producto.findMany({
        where: { estado: "ACTIVO", controlInventario: true },
        orderBy: { nombre: "asc" },
        take: 5_000,
        select: {
          id: true,
          nombre: true,
          codigo: true,
          ubicacion: true,
          cantMinInventario: true,
          codigoBarras: true,
          precioVenta: true,
          precioCompra: true,
          marca: { select: { nombre: true } },
          stock: { where: { sucursalId: branchId }, select: { cantidadDisponible: true } },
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
    ]);
    const company = await prisma.configuracion.findUnique({ where: { clave: "razon_social" }, select: { valor: true } });
    // Número «IN…» que le tocaría al próximo ingreso (el ingreso se identifica por el id de su movimiento).
    const lastMovement = await prisma.movimientoInventario.aggregate({ _max: { id: true } });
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
      branches,
      selectedBranchId: branchAccess.consolidated ? "todas" : branchId,
      nextNumber: (lastMovement._max.id ?? 0) + 1,
      products: products.map((product) => {
        const existencia = product.stock.reduce((sum, row) => sum + Number(row.cantidadDisponible), 0);
        const productLots = lotsByProduct.get(product.id) ?? [];
        const withoutLot = existencia - productLots.reduce((sum, lot) => sum + lot.cantidad, 0);
        return {
          id: product.id,
          nombre: product.nombre,
          marca: product.marca?.nombre ?? "",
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
      ...(isDay(from) || isDay(to)
        ? { createdAt: { ...(isDay(from) ? { gte: dayStart(from) } : {}), ...(isDay(to) ? { lte: dayEnd(to) } : {}) } }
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

export async function POST(request: Request) {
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
      // Neon es remoto: el límite por defecto (5 s) no alcanza con varias líneas.
      await prisma.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10_000,
        timeout: 60_000,
      });
      return null;
    } catch (error) {
      if (error instanceof MovementError) return fail(error.message, error.status);
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
        return fail("El inventario cambió durante la operación. Vuelve a intentarlo.", 409);
      }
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
    if (type === "INGRESO") {
      if (line.vencimiento && !line.numeroLote) {
        return fail(`Error en producto ${index + 1}: Para registrar un lote indique el número de lote (Nro. Documento).`, 422);
      }
      if (line.numeroLote && !line.vencimiento) {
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
