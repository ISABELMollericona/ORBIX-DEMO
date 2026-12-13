import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { sendDocumentMail } from "@/lib/confirmation-mail";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  let access = await requirePermission("facturas", "VER");
  if ("error" in access && access.status === 403) {
    access = await requirePermission("ventas_historial", "VER");
  }
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const invoiceId = Number((await params).id);
  const body = (await request.json().catch(() => null)) as { correo?: unknown } | null;
  const email = typeof body?.correo === "string" ? body.correo.trim() : "";
  if (!Number.isSafeInteger(invoiceId) || invoiceId <= 0) {
    return NextResponse.json({ error: "El comprobante solicitado no es válido." }, { status: 400 });
  }
  if (email.length > 254 || !emailPattern.test(email)) {
    return NextResponse.json({ error: "Ingresa un correo electrónico válido." }, { status: 400 });
  }

  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const invoice = await prisma.factura.findFirst({
    where: { id: invoiceId, sucursalId: { in: branchAccess.branchIds } },
    select: {
      id: true,
      numeroFactura: true,
      tipoVenta: true,
      fecha: true,
      nombreCliente: true,
      nitCi: true,
      montoTotal: true,
      detalles: {
        orderBy: { id: "asc" },
        select: { cantidad: true, precioUnitario: true, subtotal: true, producto: { select: { nombre: true } } },
      },
    },
  });
  if (!invoice) {
    return NextResponse.json({ error: "No se encontró el comprobante en tus sucursales." }, { status: 404 });
  }

  const documentName = invoice.tipoVenta === "NOTA_VENTA" ? "Nota de Venta" : "Factura";
  const number = invoice.numeroFactura ?? String(invoice.id);
  const text = [
    `${documentName} ${number}`,
    `Fecha: ${invoice.fecha.toLocaleString("es-BO", { timeZone: "America/La_Paz" })}`,
    `Cliente: ${invoice.nombreCliente ?? "Consumidor final"}`,
    `NIT/CI: ${invoice.nitCi ?? "Sin NIT/CI"}`,
    "",
    ...invoice.detalles.map(
      (line) =>
        `${Number(line.cantidad)} x ${line.producto.nombre} — Bs ${Number(line.precioUnitario).toFixed(2)} = Bs ${Number(line.subtotal).toFixed(2)}`,
    ),
    "",
    `TOTAL: Bs ${Number(invoice.montoTotal).toFixed(2)}`,
  ].join("\n");

  try {
    await sendDocumentMail({ to: email, subject: `${documentName} ${number}`, text });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "No se pudo enviar el correo." },
      { status: 502 },
    );
  }
  return NextResponse.json({ message: "Correo enviado correctamente." });
}
