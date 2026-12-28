import { NextResponse } from "next/server";
import { dayEnd, dayStart } from "@/lib/analysis-scope";
import {
  boliviaDay, companyName, fail, financeContext, isDay, money, paymentMethods, readBody, text, userNames,
} from "@/lib/finance";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/privileges";
import { fechaDelEnvio, sinDuplicar } from "@/lib/offline/servidor";
import { ventanaDeRepetido } from "@/app/api/_offline/fechas";

type Movement = {
  id: number;
  fecha: string;
  tipoDocumento: string;
  nroDocumento: string | null;
  nroFactura: string | null;
  deudorAcreedor: string;
  glosa: string;
  metodoPago: string;
  ingreso: number;
  salida: number;
  responsable: string;
  estado: string;
};

// Parte de cada compra que no se pagó al registrarla (compras a crédito).
async function purchaseCredit(sucursalId: number | { in: number[] }) {
  const accounts = await prisma.cuentasPorPagar.findMany({ where: { idCompra: { not: null } }, select: { id: true, idCompra: true, monto: true, estado: true } });
  const live = new Map(accounts.filter((account) => account.estado !== "ANULADA").map((account) => [account.idCompra!, Number(account.monto)]));
  const purchases = await prisma.compra.findMany({
    where: { sucursalId, estado: { not: "ANULADA" }, OR: [{ totalSaldo: { gt: 0 } }, { id: { in: accounts.map((account) => account.idCompra!) } }] },
    select: { id: true, fechaFactura: true, totalPagar: true, totalSaldo: true },
  });
  const byPurchase = new Map(purchases.map((purchase) => [purchase.id, {
    amount: Math.min(live.get(purchase.id) ?? Number(purchase.totalSaldo), Number(purchase.totalPagar)),
    date: purchase.fechaFactura,
  }]));
  // Compra que pasó a contado (cuenta anulada): ya cuenta entera, sus pagos antiguos no se suman otra vez.
  const voided = accounts
    .filter((account) => account.estado === "ANULADA" && byPurchase.has(account.idCompra!))
    .map((account) => `CXP#${account.id}`);
  return { byPurchase, voided };
}

// Ventas, compras, cobros, pagos y movimientos manuales del período.
export async function GET(request: Request) {
  const context = await financeContext("VER");
  if ("response" in context) return context.response;
  const search = new URL(request.url).searchParams;
  const today = boliviaDay(new Date());
  const desde = search.get("desde") || `${today.slice(0, 8)}01`;
  const hasta = search.get("hasta") || today;
  if (!isDay(desde) || !isDay(hasta)) return fail("Indica un rango de fechas válido.", 400);
  const tipo = search.get("tipo") || "";
  const metodo = search.get("metodo") || "";
  const responsable = search.get("responsable") || "";
  const concepto = search.get("concepto") || "";

  const sucursalId = context.scope;
  const from = dayStart(desde)!;
  const to = dayEnd(hasta)!;
  const fromDay = new Date(`${desde}T00:00:00.000Z`);
  const toDay = new Date(`${hasta}T00:00:00.000Z`);
  // Flujo de caja es dinero: la venta a crédito entra cuando se cobra, y la compra por pagar sale cuando se paga.
  const salesWhere = { sucursalId, estado: { not: "ANULADA" }, NOT: { metodoPago: "CREDITO" } };
  const purchasesWhere = { sucursalId, estado: { not: "ANULADA" } };
  const manualWhere = { sucursalId, estado: "ACTIVO" };
  const byUser = responsable ? { usuario: { is: { nombre: responsable } } } : {};

  const names = Promise.all([userNames(), companyName()]);
  const credit = await purchaseCredit(sucursalId);
  const debtPayments = { sucursalId, OR: [{ tipo: "INGRESO", referencia: { startsWith: "CXC#" } }, { tipo: "EGRESO", referencia: { startsWith: "CXP#" }, NOT: { referencia: { in: credit.voided } } }] };

  const [sales, purchases, manual, prevSales, prevPurchases, prevManual, settlements, prevSettlements] = await Promise.all([
    !concepto && (!tipo || tipo === "VENTA")
      ? prisma.factura.findMany({
          where: {
            ...salesWhere,
            fecha: { gte: from, lte: to },
            ...(metodo ? { metodoPago: { contains: metodo, mode: "insensitive" as const } } : {}),
            ...(responsable ? { usuario: { nombre: responsable } } : {}),
          },
          select: {
            id: true, fecha: true, numeroFactura: true, nombreCliente: true, metodoPago: true, total: true,
            cliente: { select: { nombre: true } }, usuario: { select: { nombre: true } },
          },
        })
      : [],
    !concepto && (!tipo || tipo === "COMPRA")
      ? prisma.compra.findMany({
          where: {
            ...purchasesWhere,
            fechaFactura: { gte: from, lte: to },
            ...(metodo ? { formaPago: { contains: metodo, mode: "insensitive" as const } } : {}),
            ...byUser,
          },
          select: {
            id: true, fechaFactura: true, nroFactura: true, razonSocial: true, glosa: true, formaPago: true,
            totalPagar: true, usuario: { select: { nombre: true } },
          },
        })
      : [],
    !tipo || tipo === "INGRESO" || tipo === "SALIDA"
      ? prisma.flujoCajaMovimiento.findMany({
          where: {
            ...manualWhere,
            fecha: { gte: fromDay, lte: toDay },
            tipo: tipo ? tipo : { in: ["INGRESO", "SALIDA"] },
            ...(metodo ? { metodoPago: metodo } : {}),
            ...(responsable ? { responsable } : {}),
            ...(concepto ? { concepto: { contains: concepto, mode: "insensitive" as const } } : {}),
          },
        })
      : [],
    prisma.factura.aggregate({ where: { ...salesWhere, fecha: { lt: from } }, _sum: { total: true } }),
    prisma.compra.aggregate({ where: { ...purchasesWhere, fechaFactura: { lt: from } }, _sum: { totalPagar: true } }),
    prisma.flujoCajaMovimiento.groupBy({
      by: ["tipo"],
      where: { ...manualWhere, fecha: { lt: fromDay } },
      _sum: { monto: true },
    }),
    !tipo || tipo === "VENTA" || tipo === "COMPRA"
      ? prisma.cobroIngreso.findMany({
          where: {
            ...debtPayments,
            createdAt: { gte: from, lte: to },
            ...(tipo ? { tipo: tipo === "VENTA" ? "INGRESO" : "EGRESO" } : {}),
            ...(metodo ? { metodoPago: { contains: metodo, mode: "insensitive" as const } } : {}),
            ...(concepto ? { concepto: { contains: concepto, mode: "insensitive" as const } } : {}),
          },
        })
      : [],
    prisma.cobroIngreso.groupBy({
      by: ["tipo"],
      where: { ...debtPayments, createdAt: { lt: from } },
      _sum: { monto: true },
    }),
  ]);
  const users = new Map((settlements.length
    ? await prisma.usuario.findMany({ select: { id: true, nombre: true } })
    : []).map((user) => [user.id, user.nombre]));

  const movimientos: Movement[] = [
    ...sales.map((sale) => ({
      id: sale.id,
      fecha: boliviaDay(sale.fecha),
      tipoDocumento: "Venta",
      nroDocumento: String(sale.id),
      nroFactura: sale.numeroFactura,
      deudorAcreedor: sale.nombreCliente || sale.cliente?.nombre || "",
      glosa: `VENTA DE PRODUCTOS - ${sale.metodoPago ?? ""}`,
      metodoPago: sale.metodoPago ?? "",
      ingreso: Number(sale.total),
      salida: 0,
      responsable: sale.usuario?.nombre ?? "",
      estado: "ACTIVO",
    })),
    ...settlements
      .map((row) => ({
        id: row.id,
        fecha: boliviaDay(row.createdAt),
        tipoDocumento: row.tipo === "INGRESO" ? "Cobro" : "Pago",
        nroDocumento: String(row.id),
        nroFactura: null,
        deudorAcreedor: "",
        glosa: row.concepto,
        metodoPago: row.metodoPago ?? "",
        ingreso: row.tipo === "INGRESO" ? Number(row.monto) : 0,
        salida: row.tipo === "EGRESO" ? Number(row.monto) : 0,
        responsable: users.get(row.idUsuario ?? 0) ?? "",
        estado: "ACTIVO",
      }))
      .filter((row) => !responsable || row.responsable === responsable),
    ...purchases.filter((purchase) => Number(purchase.totalPagar) > (credit.byPurchase.get(purchase.id)?.amount ?? 0)).map((purchase) => ({
      id: purchase.id,
      fecha: purchase.fechaFactura ? boliviaDay(purchase.fechaFactura) : "",
      tipoDocumento: "Compra",
      nroDocumento: String(purchase.id),
      nroFactura: purchase.nroFactura,
      deudorAcreedor: purchase.razonSocial ?? "",
      glosa: `COMPRA - ${purchase.glosa || purchase.razonSocial || ""}`,
      metodoPago: purchase.formaPago ?? "",
      ingreso: 0,
      salida: Number(purchase.totalPagar) - (credit.byPurchase.get(purchase.id)?.amount ?? 0),
      responsable: purchase.usuario?.nombre ?? "-",
      estado: "ACTIVO",
    })),
    ...manual.map((row) => ({
      id: row.id,
      fecha: row.fecha!.toISOString().slice(0, 10),
      tipoDocumento: row.tipo,
      nroDocumento: row.nroDocumento,
      nroFactura: row.nroFactura,
      deudorAcreedor: row.deudorAcreedor ?? "",
      glosa: `${row.concepto}${row.glosa ? ` - ${row.glosa}` : ""}`,
      metodoPago: row.metodoPago ?? "",
      ingreso: row.tipo === "INGRESO" ? Number(row.monto) : 0,
      salida: row.tipo === "SALIDA" ? Number(row.monto) : 0,
      responsable: row.responsable ?? "",
      estado: row.estado,
    })),
  ].sort((a, b) => a.fecha.localeCompare(b.fecha));

  const previous = (kind: string) => Number(prevManual.find((row) => row.tipo === kind)?._sum.monto ?? 0);
  const settled = (kind: string) => Number(prevSettlements.find((row) => row.tipo === kind)?._sum.monto ?? 0);
  const prevCredit = [...credit.byPurchase.values()]
    .filter((purchase) => purchase.date !== null && purchase.date < from)
    .reduce((sum, purchase) => sum + purchase.amount, 0);
  const saldoAnterior =
    Number(prevSales._sum.total ?? 0) + previous("INGRESO") + settled("INGRESO")
    - (Number(prevPurchases._sum.totalPagar ?? 0) - prevCredit) - previous("SALIDA") - settled("EGRESO");
  const totalIngreso = movimientos.reduce((sum, row) => sum + row.ingreso, 0);
  const totalSalida = movimientos.reduce((sum, row) => sum + row.salida, 0);
  const round = (value: number) => Math.round(value * 100) / 100;
  const [responsables, empresa] = await names;

  return NextResponse.json({
    movimientos,
    resumen: {
      saldoAnterior: round(saldoAnterior),
      totalIngreso: round(totalIngreso),
      totalSalida: round(totalSalida),
      saldo: round(totalIngreso - totalSalida),
      saldoActual: round(saldoAnterior + totalIngreso - totalSalida),
    },
    responsables,
    empresa,
  });
}

// Ingreso o salida manual.
async function registrar(request: Request) {
  const context = await financeContext("CREAR");
  if ("response" in context) return context.response!;
  const body = await readBody(request);
  const tipo = body.tipo === "SALIDA" ? "SALIDA" : body.tipo === "INGRESO" ? "INGRESO" : null;
  const fecha = text(body.fecha, 10);
  const deudorAcreedor = text(body.deudorAcreedor);
  const monto = money(body.monto);
  const metodoPago = text(body.metodoPago, 20);
  if (!tipo) return fail("Tipo de movimiento no válido");
  if (!deudorAcreedor) return fail("Ingrese el campo Deudor/Acreedor");
  if (!monto) return fail("El monto debe ser mayor a cero");
  if (!isDay(fecha)) return fail("Seleccione una fecha");
  if (!paymentMethods.includes(metodoPago)) return fail("Seleccione el método de pago");

  const concepto = text(body.concepto);
  const data = {
      tipo,
      fecha: new Date(`${fecha}T00:00:00.000Z`),
      nroDocumento: text(body.nroDocumento, 100) || null,
      nroFactura: text(body.nroFactura, 100) || null,
      deudorAcreedor,
      concepto,
      glosa: text(body.glosa, 2000) || null,
      metodoPago,
      monto,
      responsable: text(body.responsable) || null,
      sucursalId: context.branchId,
      idUsuario: context.userId,
  };
  const createdAt = fechaDelEnvio(request);
  // Un mismo envío repetido (doble clic o reintento) no se guarda dos veces.
  const movement = await prisma.$transaction(async (transaction) => {
    const key = JSON.stringify(data);
    await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
    const repeated = await transaction.flujoCajaMovimiento.findFirst({
      where: { ...data, estado: "ACTIVO", createdAt: ventanaDeRepetido(createdAt) },
      select: { id: true },
    });
    return repeated ? null : transaction.flujoCajaMovimiento.create({ data: { ...data, createdAt } });
  }, { maxWait: 10_000, timeout: 30_000 });
  if (!movement) return fail("Este movimiento ya se registró hace un momento. Revisa la lista antes de repetirlo.", 409);
  await recordAudit(request, context.userId, "flujo_caja_movimientos", `${tipo}_MANUAL_CAJA`, movement.id, null, {
    monto, metodo_pago: metodoPago, concepto: concepto || null,
  });
  return NextResponse.json({ id: movement.id }, { status: 201 });
}

export const POST = sinDuplicar(registrar);
