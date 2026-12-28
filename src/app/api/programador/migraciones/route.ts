import path from "node:path";
import { NextResponse } from "next/server";
import { withDatabaseUnavailableFallback } from "@/lib/database-errors";
import { aplicarMigraciones, estadoMigraciones } from "@/lib/migraciones";
import { prisma } from "@/lib/prisma";
import { paseValido, sesionDueno } from "@/lib/programador";

// Los archivos viajan al publicar gracias a outputFileTracingIncludes (next.config.ts).
const carpeta = () => path.join(process.cwd(), "prisma", "migrations");

export const maxDuration = 60;

async function sinAcceso() {
  const sesion = await sesionDueno();
  if (!sesion) return NextResponse.json({ error: "No encontrado." }, { status: 404 });
  if (!(await paseValido(sesion))) {
    return NextResponse.json({ error: "Vuelva a escribir la clave de programador." }, { status: 401 });
  }
  return null;
}

async function consultar() {
  return (await sinAcceso()) ?? NextResponse.json(await estadoMigraciones(prisma, carpeta()), { headers: { "Cache-Control": "no-store" } });
}

async function aplicar(request: Request) {
  const rechazo = await sinAcceso();
  if (rechazo) return rechazo;

  const body = (await request.json().catch(() => null)) as { nombres?: unknown; confirmado?: unknown } | null;
  const nombres = body?.nombres;
  if (body?.confirmado !== true || !Array.isArray(nombres) || !nombres.every((nombre) => typeof nombre === "string")) {
    return NextResponse.json({ error: "Falta la confirmación." }, { status: 400 });
  }

  const estado = await estadoMigraciones(prisma, carpeta());
  if (estado.bloqueo) return NextResponse.json({ error: estado.bloqueo }, { status: 409 });
  // Se aplica exactamente lo que se mostró al confirmar.
  if (nombres.length === 0 || nombres.join() !== estado.pendientes.map((item) => item.nombre).join()) {
    return NextResponse.json({ error: "La lista de pendientes cambió. Revísela y confirme otra vez." }, { status: 409 });
  }
  return NextResponse.json({ resultados: await aplicarMigraciones(prisma, carpeta(), nombres) });
}

export const GET = withDatabaseUnavailableFallback(consultar, "No se pudo leer el estado de la base de datos.");
export const POST = withDatabaseUnavailableFallback(aplicar, "No se pudo conectar con la base de datos.");
