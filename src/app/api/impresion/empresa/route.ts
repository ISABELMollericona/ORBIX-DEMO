import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import { datosEmpresaImpresion } from "@/lib/impresion/empresa";

// Datos del negocio (logo, NIT, dirección) para armar los documentos carta en el navegador. Solo lectura.
export async function GET() {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  try {
    return NextResponse.json({ empresa: await datosEmpresaImpresion() }, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch (error) {
    console.error("No se pudieron cargar los datos del negocio para imprimir.", error);
    return NextResponse.json({ error: "No se pudieron cargar los datos del negocio." }, { status: 500 });
  }
}
