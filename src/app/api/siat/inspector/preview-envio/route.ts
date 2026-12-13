import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { ambienteLabel, wsdlCompraVenta } from "@/lib/siat-inspector";

// GET /api/siat/inspector/preview-envio — muestra exactamente qué se envía al SIAT (no envía nada)
export async function GET() {
  const access = await requirePermission("siat", "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });

  const cfg = await prisma.siatConfig.findFirst({ where: { activo: true }, orderBy: { id: "desc" } });
  const ambiente = cfg?.codigoAmbiente ?? 2;
  const wsdl = wsdlCompraVenta(ambiente);
  const nit = cfg?.nit ?? "";
  const codigoSis = cfg?.codigoSistema ?? "";
  const cuis = cfg?.cuis ?? "(sin CUIS activo)";
  const cufd = cfg?.cufd ?? "(sin CUFD activo)";
  const sucursal = cfg?.codigoSucursal ?? "0";
  const pv = cfg?.codigoPuntoVenta ?? "0";
  const modalidad = cfg?.codigoModalidad ?? 2;
  const emision = 1;

  const envelope = `<?xml version="1.0" encoding="UTF-8"?>
<SOAP-ENV:Envelope
    xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/"
    xmlns:xsd="http://www.w3.org/2001/XMLSchema"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <SOAP-ENV:Body>
    <ns1:recepcionFactura xmlns:ns1="${wsdl}">
      <SolicitudServicioRecepcionFactura>
        <codigoAmbiente>${ambiente}</codigoAmbiente>
        <codigoSistema>${codigoSis}</codigoSistema>
        <nit>${nit}</nit>
        <cuis>${cuis}</cuis>
        <cufd>${cufd}</cufd>
        <codigoSucursal>${sucursal}</codigoSucursal>
        <codigoPuntoVenta>${pv}</codigoPuntoVenta>
        <archivo>[ GZIP(XML_factura) → codificado en Base64Binary ]</archivo>
        <hashArchivo>[ SHA-256 del XML antes de comprimir ]</hashArchivo>
        <tipoFacturaDocumento>1</tipoFacturaDocumento>
        <codigoDocumentoSector>1</codigoDocumentoSector>
        <codigoEmision>${emision}</codigoEmision>
        <codigoModalidad>${modalidad}</codigoModalidad>
        <fechaEnvio>[ YYYY-MM-DDTHH:mm:ss.mmm al momento del envío ]</fechaEnvio>
      </SolicitudServicioRecepcionFactura>
    </ns1:recepcionFactura>
  </SOAP-ENV:Body>
</SOAP-ENV:Envelope>`;

  return NextResponse.json({
    success: true,
    wsdl,
    metodo: "recepcionFactura",
    ambiente,
    ambiente_lbl: ambienteLabel(ambiente),
    nit,
    codigo_sistema: codigoSis,
    cuis,
    cufd: cfg?.cufd ? (cfg.cufd.length > 60 ? `${cfg.cufd.slice(0, 60)}…` : cfg.cufd) : null,
    sucursal,
    pv,
    modalidad,
    emision,
    vigencia_cufd: cfg?.fechaVigenciaCufd?.toISOString() ?? null,
    vigencia_cuis: cfg?.fechaVigenciaCuis?.toISOString() ?? null,
    envelope,
    params_php: {
      codigoAmbiente: ambiente,
      codigoSistema: codigoSis,
      nit: Number(nit) || 0,
      cuis,
      cufd: cfg?.cufd ?? cufd,
      codigoSucursal: Number(sucursal) || 0,
      codigoPuntoVenta: Number(pv) || 0,
      archivo: "[gzencode($xml, 9)]  // bytes GZIP del XML",
      hashArchivo: '[hash("sha256", $xml)]  // SHA-256',
      tipoFacturaDocumento: 1,
      codigoDocumentoSector: 1,
      codigoEmision: emision,
      codigoModalidad: modalidad,
      fechaEnvio: '[now()->format("Y-m-d\\TH:i:s.v")]',
    },
  });
}
