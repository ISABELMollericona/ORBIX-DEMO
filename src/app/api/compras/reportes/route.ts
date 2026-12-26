import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const reportKinds = ["registro", "informe", "cuentas"] as const;
const dayMs = 24 * 60 * 60 * 1000;

function parseDate(value: string | null, endOfDay: boolean) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function GET(request: Request) {
  const access = await requirePermission("compras_informes_reportes", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const kind = reportKinds.find((value) => value === searchParams.get("report"));
  const from = parseDate(searchParams.get("from"), false);
  const to = parseDate(searchParams.get("to"), true);
  const shipping = searchParams.get("shipping");
  const branch = searchParams.get("branch") ?? "";
  const branches = branchAccess.branches.map(({ id, nombre }) => ({ id, nombre }));
  const branchId = Number(branch);
  const selectedBranchIds =
    branch !== "todas" && branchAccess.branchIds.includes(branchId) ? [branchId]
      : branch === "todas" || (!branch && branchAccess.consolidated) ? branchAccess.branchIds
        : branchAccess.selectedBranchId === null ? [] : [branchAccess.selectedBranchId];

  const company = (await prisma.configuracion.findUnique({ where: { clave: "razon_social" }, select: { valor: true } }))?.valor || "ORBIX";
  const base = {
    company,
    branches,
    selectedBranch: branchAccess.consolidated ? null : branchAccess.selectedBranchId,
  };
  if (!kind) return NextResponse.json({ ...base, purchases: [] });

  const where: Prisma.CompraWhereInput = {
    sucursalId: { in: selectedBranchIds },
    ...(from || to ? { fechaFactura: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    ...(shipping === "Pendiente" || shipping === "Enviado" ? { estadoEnvio: shipping } : {}),
    // El Registro muestra todas; Informe y Cuentas por pagar solo las no anuladas, como en CHAVIX.
    ...(kind === "registro" ? {} : { estado: { not: "ANULADA" } }),
  };
  const purchases = await prisma.compra.findMany({
    where,
    orderBy: [{ fechaFactura: "desc" }, { id: "desc" }],
    include: {
      proveedor: { select: { nombreFiscal: true, numeroDocumento: true } },
      usuario: { select: { nombre: true } },
    },
  });

  const now = Date.now();
  return NextResponse.json({
    ...base,
    purchases: purchases.map((purchase) => {
      const balance = Number(purchase.totalSaldo);
      const due = purchase.fechaVencimiento;
      return {
        id: purchase.id,
        nit: purchase.nitProveedor || purchase.proveedor?.numeroDocumento || "",
        name: purchase.razonSocial || purchase.proveedor?.nombreFiscal || "",
        authorization: purchase.codigoAutorizacion ?? "",
        invoice: purchase.nroFactura ?? "",
        customs: purchase.nroDuiDim ?? "0",
        date: purchase.fechaFactura?.toISOString().slice(0, 10) ?? "",
        status: purchase.estado === "ANULADA" ? "ANULADO" : "ACTIVO",
        total: Number(purchase.importeTotal),
        ice: Number(purchase.importeIce),
        iehd: Number(purchase.importeIehd),
        ipj: Number(purchase.importeIpj),
        rates: Number(purchase.tasas),
        notSubject: Number(purchase.otroNoSujetoCf),
        exempt: Number(purchase.importesExentos),
        zeroRate: Number(purchase.importeTasaCero),
        subTotal: Number(purchase.subTotal),
        discount: Number(purchase.descuento),
        giftCard: Number(purchase.giftCard),
        payable: Number(purchase.totalPagar),
        paid: Number(purchase.totalPagado),
        balance,
        paymentMethod: purchase.formaPago ?? "",
        dueDate: due?.toISOString().slice(0, 10) ?? "",
        days: purchase.fechaFactura ? Math.floor(Math.abs(now - purchase.fechaFactura.getTime()) / dayMs) : 0,
        overdueDays: balance > 0 && due && now > due.getTime() ? Math.floor((now - due.getTime()) / dayMs) : 0,
        overdueNote: purchase.observacionMora ?? "",
        user: purchase.usuario?.nombre ?? "",
      };
    }),
  });
}
