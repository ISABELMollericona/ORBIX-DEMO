import { gzipSync } from "node:zlib";
import { NextResponse } from "next/server";
import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { errorMessage, estadoGeneral, formatDateTime, maskCredential, plainCredential, prettyXml } from "@/lib/siat-inspector";

// GET /api/siat/inspector/factura/{id} — detalle de un envío (XML, SOAP reconstruido, respuesta, timeline)
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const access = await requirePermission("siat", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id: idValue } = await context.params;
  const id = Number(idValue);
  if (!/^\d+$/.test(idValue) || !Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ success: false, error: "No encontrada" }, { status: 404 });
  }
  const branchAccess = await getBranchAccess(access.userId);
  if (!branchAccess) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });
  const branchIds = branchAccess.branches.map((branch) => branch.id);

  const row = await prisma.siatFactura.findFirst({
    where: { id, factura: { is: { sucursalId: { in: branchIds } } } },
    include: { factura: { select: { numeroFactura: true, montoTotal: true, fecha: true } } },
  });
  if (!row) return NextResponse.json({ success: false, error: "No encontrada" }, { status: 404 });

  const cfg = await prisma.siatConfig.findFirst({ where: { activo: true }, orderBy: { id: "desc" } });
  const xml = row.xmlGenerado ? prettyXml(row.xmlGenerado) : null;
  const ambiente = cfg?.codigoAmbiente ?? 2;
  const general = estadoGeneral(row.estado);
  const respondido = row.estado !== "PENDIENTE";

  return NextResponse.json({
    success: true,
    data: {
      id: row.id,
      id_factura: row.idFactura,
      numero_factura: row.factura.numeroFactura,
      total: Number(row.factura.montoTotal),
      cuf: row.cuf,
      estado_siat: row.estado,
      estado_general: general,
      numero_recepcion: row.codigoRecepcion,
      cuis_usado: maskCredential(cfg?.cuis),
      cufd_usado: maskCredential(row.cufd),
      codigo_ambiente: ambiente,
      codigo_pv: cfg?.codigoPuntoVenta ?? null,
      codigo_emision: row.codigoEmision,
      codigo_documento_sector: row.sector,
      tipo_factura_documento: null,
      xml_hash: row.hashArchivo,
      xml_size_gz: xml ? gzipSync(xml, { level: 9 }).length : null,
      intentos: null,
      mensaje_error: errorMessage(row.estado, row.respuestaSiat),
      codigo_error: null,
      xml_generado: xml,
      respuesta_siat: row.respuestaSiat,
      fecha_generacion_cuf: row.cuf ? formatDateTime(row.createdAt) : null,
      fecha_envio: respondido ? formatDateTime(row.updatedAt) : null,
      fecha_respuesta: respondido ? formatDateTime(row.updatedAt) : null,
      soap_metodo: row.sector === 24 || row.sector === 47 ? "recepcionDocumentoAjuste" : "recepcionFactura",
      soap_nit: cfg?.nit ?? null,
      soap_codigo_sistema: plainCredential(cfg?.codigoSistema) || null,
      soap_codigo_sucursal: cfg ? Number(cfg.codigoSucursal) || 0 : 0,
      soap_modalidad: cfg?.codigoModalidad ?? 2,
      soap_wsdl: ambiente === 1
        ? "https://serviciosppii.impuestos.gob.bo/FacturacionFacturaService?wsdl"
        : "https://pilotosiatservicios.impuestos.gob.bo/FacturacionFacturaService?wsdl",
    },
  });
}
