import { NextResponse } from "next/server";
import { brandNames, movementDate, movementDateWhere } from "../lookups";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const searchFields = ["todo", "producto", "codigo", "documento", "lote", "usuario"] as const;

export async function GET(request: Request) {
  const access = await requirePermission("reportes_inventario", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const params = new URL(request.url).searchParams;
  const rawBranchId = params.get("branch");
  const rawProductId = params.get("product");
  const from = params.get("from");
  const to = params.get("to");
  const term = (params.get("search") ?? "").trim();
  const field = params.get("field") ?? "todo";

  if ((from && !datePattern.test(from)) || (to && !datePattern.test(to))) {
    return NextResponse.json({ error: "El rango de fechas no es válido." }, { status: 400 });
  }
  if (!searchFields.some((value) => value === field)) {
    return NextResponse.json({ error: "El campo de búsqueda no es válido." }, { status: 400 });
  }

  const [branchAccess, productRows, brands] = await Promise.all([
    getBranchAccess(access.userId),
    prisma.producto.findMany({
      where: { estado: "ACTIVO", controlInventario: true },
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, codigo: true, codigoBarras: true, precioVenta: true, idMarca: true },
    }),
    brandNames(),
  ]);
  const products = productRows.map(({ idMarca, ...product }) => ({
    ...product,
    marca: idMarca && brands.has(idMarca) ? { nombre: brands.get(idMarca)! } : null,
  }));
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  const all = rawBranchId === "todas" || (!rawBranchId && branchAccess.consolidated);
  const requestedBranchId = rawBranchId && !all ? Number(rawBranchId) : branches[0]?.id;
  if (!Number.isSafeInteger(requestedBranchId) || !branches.some(({ id }) => id === requestedBranchId)) {
    return NextResponse.json({ error: "No tienes acceso a esta sucursal." }, { status: 403 });
  }

  const branchScope = all ? { in: branchAccess.branchIds } : requestedBranchId;

  const productId = rawProductId ? Number(rawProductId) : undefined;
  if (rawProductId && (!Number.isSafeInteger(productId) || !products.some(({ id }) => id === productId))) {
    return NextResponse.json({ error: "El producto seleccionado no es válido." }, { status: 400 });
  }

  const fromDate = from ? new Date(`${from}T00:00:00-04:00`) : new Date(new Date().getFullYear(), 0, 1);
  const toDate = to ? new Date(`${to}T23:59:59.999-04:00`) : new Date();
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime()) || fromDate > toDate) {
    return NextResponse.json({ error: "La fecha inicial no puede ser posterior a la fecha final." }, { status: 400 });
  }

  const [purchaseDetails, saleDetails, inventoryMovements] = await Promise.all([
    prisma.detalleCompra.findMany({
      where: {
        activo: true,
        producto: { controlInventario: true },
        ...(productId ? { idProducto: productId } : {}),
        compra: {
          sucursalId: branchScope,
          estado: { not: "ANULADA" },
          createdAt: { gte: fromDate, lte: toDate },
        },
      },
      orderBy: [{ compra: { createdAt: "desc" } }, { id: "desc" }],
      take: 1_000,
      select: {
        id: true,
        cantidad: true,
        precioUnitario: true,
        lote: { select: { numeroLote: true, fechaVencimiento: true } },
        producto: {
          select: { id: true, nombre: true, codigo: true, codigoBarras: true, precioVenta: true },
        },
        compra: {
          select: {
            id: true,
            nroFactura: true,
            createdAt: true,
            usuario: { select: { nombre: true, apellidos: true } },
          },
        },
      },
    }),
    prisma.detalleFactura.findMany({
      where: {
        producto: { controlInventario: true },
        ...(productId ? { idProducto: productId } : {}),
        factura: {
          sucursalId: branchScope,
          estado: { not: "ANULADA" },
          fecha: { gte: fromDate, lte: toDate },
        },
      },
      orderBy: [{ factura: { fecha: "desc" } }, { id: "desc" }],
      take: 1_000,
      select: {
        id: true,
        cantidad: true,
        lote: { select: { numeroLote: true, fechaVencimiento: true } },
        producto: {
          select: { id: true, nombre: true, codigo: true, codigoBarras: true, precioCompra: true, precioVenta: true },
        },
        factura: {
          select: {
            id: true,
            numeroFactura: true,
            fecha: true,
            usuario: { select: { nombre: true, apellidos: true } },
          },
        },
      },
    }),
    prisma.movimientoInventario.findMany({
      where: {
        sucursalId: branchScope,
        ...movementDateWhere(from ?? `${new Date().getFullYear()}-01-01`, to ?? undefined),
        producto: { controlInventario: true },
        ...(productId ? { idProducto: productId } : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 1_000,
      select: {
        id: true,
        tipo: true,
        subtipo: true,
        motivo: true,
        observacion: true,
        cantidad: true,
        stockAnterior: true,
        stockPosterior: true,
        costoUnitario: true,
        documentoReferencia: true,
        tipoDocumento: true,
        numeroLote: true,
        fechaVencimientoLote: true,
        createdAt: true,
        fechaDocumento: true,
        producto: {
          select: { id: true, nombre: true, codigo: true, codigoBarras: true, precioVenta: true },
        },
        usuario: { select: { nombre: true, apellidos: true } },
        lote: { select: { fechaVencimiento: true } },
      },
    }),
  ]);

  type KardexRow = {
    id: string;
    date: Date;
    type: string;
    source: "COMPRA" | "VENTA" | "MOVIMIENTO";
    transactionKey: string;
    description: string;
    reference: string;
    productId: number;
    product: string;
    code: string;
    entry: number;
    exit: number;
    balance: number | null;
    purchasePrice: number;
    salePrice: number;
    expiry: Date | null;
    lot: string;
    user: string;
    /** De un documento anulado o cancelado: se lista, pero no suma en las tarjetas. */
    voided?: boolean;
  };
  // Documentos anulados a los que pertenecen los movimientos.
  const references = (pattern: RegExp) => inventoryMovements
    .map((movement) => Number(movement.documentoReferencia?.match(pattern)?.[1]))
    .filter((value) => value > 0);
  const salePattern = /Venta #(\d+)/i;
  const purchasePattern = /Compra #(\d+)/i;
  const transferPattern = /TRASPASO #(\d+)/i;
  const [voidSales, voidPurchases, voidTransfers] = await Promise.all([
    prisma.factura.findMany({ where: { id: { in: references(salePattern) }, estado: "ANULADA" }, select: { id: true } }),
    prisma.compra.findMany({ where: { id: { in: references(purchasePattern) }, estado: "ANULADA" }, select: { id: true } }),
    prisma.traspaso.findMany({ where: { id: { in: references(transferPattern) }, estado: "CANCELADO" }, select: { id: true } }),
  ]);
  const voidDocuments = ([[salePattern, voidSales], [purchasePattern, voidPurchases], [transferPattern, voidTransfers]] as const)
    .map(([pattern, rows]) => ({ pattern, ids: new Set(rows.map((row) => row.id)) }));
  const isVoided = (reference: string | null) =>
    voidDocuments.some(({ pattern, ids }) => ids.has(Number(reference?.match(pattern)?.[1])));
  const purchaseDetailKeys = new Set(
    purchaseDetails.map((detail) => `${detail.compra.id}:${detail.producto.id}`),
  );
  const saleDetailKeys = new Set(
    saleDetails.map((detail) => `${detail.factura.id}:${detail.producto.id}`),
  );
  const rows: KardexRow[] = [
    ...purchaseDetails.map((detail): KardexRow => ({
      id: `purchase-${detail.id}`,
      date: detail.compra.createdAt,
      type: "COMPRA",
      source: "COMPRA",
      transactionKey: `purchase-${detail.compra.id}`,
      description: "Compra",
      reference: detail.compra.nroFactura ? `Compra ${detail.compra.nroFactura}` : "Compra",
      productId: detail.producto.id,
      product: detail.producto.nombre,
      code: detail.producto.codigoBarras ?? detail.producto.codigo ?? "",
      entry: detail.cantidad,
      exit: 0,
      balance: null,
      purchasePrice: Number(detail.precioUnitario),
      salePrice: Number(detail.producto.precioVenta),
      expiry: detail.lote?.fechaVencimiento ?? null,
      lot: detail.lote?.numeroLote ?? "",
      user: [detail.compra.usuario?.nombre, detail.compra.usuario?.apellidos].filter(Boolean).join(" "),
    })),
    ...saleDetails.map((detail): KardexRow => ({
      id: `sale-${detail.id}`,
      date: detail.factura.fecha,
      type: "VENTA",
      source: "VENTA",
      transactionKey: `sale-${detail.factura.id}`,
      description: "Venta",
      reference: `Venta ${detail.factura.numeroFactura ?? `#${detail.factura.id}`}`,
      productId: detail.producto.id,
      product: detail.producto.nombre,
      code: detail.producto.codigoBarras ?? detail.producto.codigo ?? "",
      entry: 0,
      exit: Number(detail.cantidad),
      balance: null,
      purchasePrice: Number(detail.producto.precioCompra),
      salePrice: Number(detail.producto.precioVenta),
      expiry: detail.lote?.fechaVencimiento ?? null,
      lot: detail.lote?.numeroLote ?? "",
      user: [detail.factura.usuario?.nombre, detail.factura.usuario?.apellidos].filter(Boolean).join(" "),
    })),
    ...inventoryMovements
      .filter((movement) => {
        const purchaseId = movement.documentoReferencia?.match(/Compra #(\d+)/i)?.[1];
        const saleId = movement.documentoReferencia?.match(/Venta #(\d+)/i)?.[1];
        const purchaseDetailExists = purchaseId
          ? purchaseDetailKeys.has(`${purchaseId}:${movement.producto.id}`)
          : false;
        const saleDetailExists = saleId
          ? saleDetailKeys.has(`${saleId}:${movement.producto.id}`)
          : false;
        return !purchaseDetailExists && !saleDetailExists;
      })
      .map((movement): KardexRow => {
        const quantity = Number(movement.cantidad);
        const previous = movement.stockAnterior === null ? null : Number(movement.stockAnterior);
        const next = movement.stockPosterior === null ? null : Number(movement.stockPosterior);
        const delta = previous !== null && next !== null ? next - previous : null;
        const isIn = movement.tipo === "INGRESO" || (movement.tipo === "AJUSTE" && (delta ?? 0) > 0);
        const isOut = movement.tipo === "SALIDA" || (movement.tipo === "AJUSTE" && (delta ?? 0) < 0);
        const purchaseId = movement.documentoReferencia?.match(/Compra #(\d+)/i)?.[1];
        const saleId = movement.documentoReferencia?.match(/Venta #(\d+)/i)?.[1];
        const source =
          movement.tipoDocumento === "COMPRA" || movement.subtipo === "COMPRA" || purchaseId
            ? "COMPRA"
            : movement.tipoDocumento === "NOTA_VENTA" || movement.subtipo === "VENTA" || saleId
              ? "VENTA"
              : "MOVIMIENTO";
        return {
          id: `movement-${movement.id}`,
          date: movementDate(movement),
          voided: isVoided(movement.documentoReferencia),
          type: movement.tipo,
          source,
          transactionKey:
            source === "COMPRA" && purchaseId
              ? `purchase-${purchaseId}`
              : source === "VENTA" && saleId
                ? `sale-${saleId}`
                : `movement-${movement.id}`,
          description: movement.observacion || movement.motivo || movement.subtipo || movement.tipo,
          reference: movement.documentoReferencia ?? "",
          productId: movement.producto.id,
          product: movement.producto.nombre,
          code: movement.producto.codigoBarras ?? movement.producto.codigo ?? "",
          entry: isIn ? (movement.tipo === "AJUSTE" && delta !== null ? delta : quantity) : 0,
          exit: isOut ? (movement.tipo === "AJUSTE" && delta !== null ? Math.abs(delta) : quantity) : 0,
          balance: next,
          purchasePrice: movement.costoUnitario === null ? 0 : Number(movement.costoUnitario),
          salePrice: Number(movement.producto.precioVenta),
          expiry: movement.fechaVencimientoLote ?? movement.lote?.fechaVencimiento ?? null,
          lot: movement.numeroLote ?? "",
          user: [movement.usuario?.nombre, movement.usuario?.apellidos].filter(Boolean).join(" "),
        };
      }),
  ];

  rows.sort((left, right) => left.date.getTime() - right.date.getTime() || left.id.localeCompare(right.id));
  const allResultRows = (() => {
    const balances = new Map<number, number>();
    return rows.map((row) => {
      const balance = (balances.get(row.productId) ?? 0) + row.entry - row.exit;
      balances.set(row.productId, balance);
      return { ...row, balance };
    });
  })();
  const lowerTerm = term.toLocaleLowerCase();
  const filteredRows = allResultRows.filter((row) => {
    if (!term) return true;
    const values: Record<string, string> = {
      producto: row.product,
      codigo: row.code,
      documento: row.reference,
      lote: row.lot,
      usuario: row.user,
      todo: [row.product, row.code, row.reference, row.lot, row.user].join(" "),
    };
    return values[field].toLocaleLowerCase().includes(lowerTerm);
  });
  const truncated =
    allResultRows.length > 1_000 ||
    purchaseDetails.length === 1_000 ||
    saleDetails.length === 1_000 ||
    inventoryMovements.length === 1_000;
  const resultRows = truncated ? filteredRows.slice(-1_000) : filteredRows;
  const counted = filteredRows.filter((row) => !row.voided);
  const purchaseRows = counted.filter((row) => row.source === "COMPRA");
  const saleRows = counted.filter((row) => row.source === "VENTA");
  const entryRows = counted.filter((row) => row.entry > 0);
  const exitRows = counted.filter((row) => row.exit > 0);
  const matchedProductIds = new Set(filteredRows.map((row) => row.productId));
  const finalBalances = new Map<number, number>();
  for (const row of allResultRows) {
    if (matchedProductIds.has(row.productId)) finalBalances.set(row.productId, row.balance ?? 0);
  }

  return NextResponse.json({
    branches,
    products: products.map(({ marca, precioVenta, ...product }) => ({ ...product, marca: marca?.nombre ?? "", precioVenta: Number(precioVenta) })),
    selectedBranchId: requestedBranchId,
    total: filteredRows.length,
    truncated,
    entries: entryRows.reduce((sum, row) => sum + row.entry, 0),
    entryCount: entryRows.length,
    exits: exitRows.reduce((sum, row) => sum + row.exit, 0),
    exitCount: exitRows.length,
    purchaseCount: new Set(purchaseRows.map((row) => row.transactionKey)).size,
    purchaseQuantity: purchaseRows.reduce((sum, row) => sum + row.entry, 0),
    purchaseCost: purchaseRows.reduce((sum, row) => sum + row.entry * row.purchasePrice, 0),
    saleCount: new Set(saleRows.map((row) => row.transactionKey)).size,
    saleQuantity: saleRows.reduce((sum, row) => sum + row.exit, 0),
    netChange: [...finalBalances.values()].reduce((sum, balance) => sum + balance, 0),
    rows: resultRows,
  });
}
