import { getBranchAccess } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { cargarDocumento, htmlCarta, htmlTicket } from "@/lib/siat/impresion";

const pagina = (mensaje: string, status: number) =>
  new Response(`<!doctype html><meta charset="utf-8"><p style="font-family:sans-serif;padding:24px">${mensaje}</p>`, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });

// Factura para imprimir: ?formato=ticket (rollo) o carta.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await requirePermission(["ventas_facturacion", "siat"], "VER");
  if ("error" in access) return pagina(String(access.error), Number(access.status));
  const id = Number((await params).id);
  const branches = await getBranchAccess(access.userId);
  const visible = branches && Number.isSafeInteger(id)
    ? await prisma.factura.findFirst({ where: { id, sucursalId: { in: branches.branchIds } }, select: { id: true } })
    : null;
  const doc = visible ? await cargarDocumento(id) : null;
  if (!doc) return pagina("Esta venta no tiene factura de Impuestos.", 404);
  const html = new URL(request.url).searchParams.get("formato") === "carta" ? await htmlCarta(doc) : await htmlTicket(doc, { anchoMm: doc.emp.anchoMm });
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
