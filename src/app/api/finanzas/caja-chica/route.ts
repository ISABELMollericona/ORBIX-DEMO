import { NextResponse } from "next/server";
import { dayEnd, dayStart } from "@/lib/analysis-scope";
import { boliviaDay, companyName, fail, financeContext, isDay, money, readBody, text } from "@/lib/finance";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/privileges";
import { fechaDelEnvio, sinDuplicar } from "@/lib/offline/servidor";

export async function GET(request: Request) {
  const context = await financeContext("VER");
  if ("response" in context) return context.response;
  const search = new URL(request.url).searchParams;
  const today = boliviaDay(new Date());
  const desde = search.get("desde") || `${today.slice(0, 8)}01`;
  const hasta = search.get("hasta") || today;
  if (!isDay(desde) || !isDay(hasta)) return fail("Indica un rango de fechas válido.", 400);
  const estado = search.get("estado") || "";

  const period = { sucursalId: context.scope, fechaSolicitud: { gte: dayStart(desde)!, lte: dayEnd(hasta)! } };
  const [rows, byStatus, paid, byUser, empresa] = await Promise.all([
    prisma.cajaChicaSolicitud.findMany({
      where: { ...period, ...(estado ? { estado } : {}) },
      orderBy: [{ fechaSolicitud: "desc" }, { id: "desc" }],
      take: 500,
    }),
    prisma.cajaChicaSolicitud.groupBy({
      by: ["estado"],
      where: period,
      _count: { _all: true },
      _sum: { montoFondo: true, montoGasto: true },
    }),
    prisma.cajaChicaSolicitud.aggregate({
      where: {
        sucursalId: context.scope,
        estado: "PAGADO",
        fechaPago: { gte: dayStart(desde)!, lte: dayEnd(hasta)! },
      },
      _sum: { montoGasto: true },
    }),
    prisma.cajaChicaSolicitud.groupBy({
      by: ["idUsuario"],
      where: period,
      _count: { _all: true },
      _sum: { montoFondo: true, montoGasto: true },
    }),
    companyName(),
  ]);

  const userIds = [...new Set([...rows.map((row) => row.idUsuario), ...byUser.map((row) => row.idUsuario)])];
  const users = await prisma.usuario.findMany({ where: { id: { in: userIds } }, select: { id: true, nombre: true } });
  const userName = (id: number) => users.find((user) => user.id === id)?.nombre ?? "";
  const fund = (status: string) => Number(byStatus.find((row) => row.estado === status)?._sum.montoFondo ?? 0);

  return NextResponse.json({
    solicitudes: rows.map((row) => ({
      id: row.id,
      numeroComprobante: row.numeroComprobante,
      usuario: userName(row.idUsuario),
      beneficiario: row.beneficiario,
      concepto: row.concepto,
      montoFondo: Number(row.montoFondo),
      montoGasto: Number(row.montoGasto),
      estado: row.estado,
      fecha: boliviaDay(row.fechaSolicitud),
    })),
    totales: {
      solicitado: byStatus.reduce((sum, row) => sum + Number(row._sum.montoFondo ?? 0), 0),
      // Un fondo ya pagado sigue contando como aprobado (en CHAVIX salía en 0 y la diferencia negativa).
      aprobado: fund("APROBADO") + fund("PAGADO"),
      gastado: Number(paid._sum.montoGasto ?? 0),
    },
    porEstado: byStatus.map((row) => ({
      estado: row.estado,
      cantidad: row._count._all,
      solicitado: Number(row._sum.montoFondo ?? 0),
      gastado: Number(row._sum.montoGasto ?? 0),
    })),
    porUsuario: byUser.map((row) => ({
      nombre: userName(row.idUsuario),
      cantidad: row._count._all,
      solicitado: Number(row._sum.montoFondo ?? 0),
      gastado: Number(row._sum.montoGasto ?? 0),
    })),
    empresa,
  });
}

async function registrar(request: Request) {
  const body = await readBody(request);
  const action = text(body.accion, 20);
  const context = await financeContext(action === "SOLICITAR" ? "CREAR" : "EDITAR");
  if ("response" in context) return context.response!;
  const observaciones = text(body.observaciones, 2000) || null;
  const audit = (accion: string, id: number, before: object | null, after: object) =>
    recordAudit(request, context.userId, "caja_chica", accion, id, before, after);

  if (action === "SOLICITAR") {
    const montoFondo = money(body.montoFondo);
    const beneficiario = text(body.beneficiario);
    const concepto = text(body.concepto, 100);
    if (!montoFondo || montoFondo < 1) return fail("El monto debe ser al menos 1");
    if (!beneficiario) return fail("Ingrese el beneficiario");
    if (!concepto) return fail("Seleccione el concepto");
    const created = await prisma.cajaChicaSolicitud.create({
      data: {
        numeroComprobante: text(body.numeroComprobante, 50) || null,
        montoFondo,
        beneficiario,
        concepto,
        observaciones,
        idUsuario: context.userId,
        sucursalId: context.branchId,
        fechaSolicitud: fechaDelEnvio(request),
      },
    });
    await audit("SOLICITAR_CAJA_CHICA", created.id, null, { monto_fondo: montoFondo });
    return NextResponse.json({ id: created.id }, { status: 201 });
  }

  const current = await prisma.cajaChicaSolicitud.findFirst({
    where: { id: Number(body.id) || 0, sucursalId: context.branchId },
  });
  if (!current) return fail("Solicitud no encontrada", 404);

  // Las notas de aprobación, rechazo y gasto se suman a lo ya escrito; una nota vacía no borra nada.
  const label = action === "APROBAR" ? "Aprobación" : action === "RECHAZAR" ? "Rechazo" : "Gasto";
  const note = observaciones
    ? { observaciones: [current.observaciones, `${label}: ${observaciones}`].filter(Boolean).join("\n") }
    : {};

  // El cambio solo se aplica si el estado no cambió entretanto.
  const change = async (from: string, data: { estado: string; montoGasto?: number; fechaPago?: Date }) =>
    (await prisma.cajaChicaSolicitud.updateMany({
      where: { id: current.id, estado: from },
      data: { ...data, ...note },
    })).count === 1;

  if (action === "APROBAR") {
    if (!(await change("PENDIENTE", { estado: "APROBADO" }))) return fail("La solicitud no está pendiente", 400);
    await audit("APROBAR_CAJA_CHICA", current.id, { estado: "PENDIENTE" }, {
      estado: "APROBADO", monto_fondo: Number(current.montoFondo),
    });
  } else if (action === "RECHAZAR") {
    if (!observaciones) return fail("Debe especificar el motivo del rechazo");
    if (!(await change("PENDIENTE", { estado: "RECHAZADO" }))) return fail("La solicitud no está pendiente", 400);
    await audit("RECHAZAR_CAJA_CHICA", current.id, { estado: "PENDIENTE" }, { estado: "RECHAZADO" });
  } else if (action === "GASTO") {
    const montoGasto = money(body.montoGasto);
    if (!montoGasto) return fail("Ingrese un monto válido");
    if (montoGasto > Number(current.montoFondo)) return fail("El gasto excede el fondo asignado", 400);
    if (!(await change("APROBADO", { estado: "PAGADO", montoGasto, fechaPago: fechaDelEnvio(request) ?? new Date() }))) {
      return fail("La caja chica no está aprobada", 400);
    }
    await audit("GASTO_CAJA_CHICA", current.id, { estado: "APROBADO" }, { estado: "PAGADO", monto_gasto: montoGasto });
  } else {
    return fail("Acción no válida", 400);
  }
  return NextResponse.json({ id: current.id });
}

export const POST = sinDuplicar(registrar);
