import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { claveCorrecta, cookieProgramador, crearPase, minutosProgramador, sesionDueno } from "@/lib/programador";

const identificador = "__programador__";
const ventana = 15 * 60_000;
const maximo = 5;

// Para quien no es el dueño, esta dirección no existe.
const noExiste = () => NextResponse.json({ error: "No encontrado." }, { status: 404 });

export async function POST(request: Request) {
  const sesion = await sesionDueno();
  if (!sesion) return noExiste();

  const body = (await request.json().catch(() => null)) as { clave?: unknown } | null;
  if (typeof body?.clave !== "string" || !body.clave || body.clave.length > 1024) {
    return NextResponse.json({ error: "Escriba la clave de programador." }, { status: 400 });
  }

  // El intento se anota antes de comprobar, para que las peticiones simultáneas también cuenten.
  const intento = await prisma.intentoLogin.create({
    data: { usuarioId: sesion.userId, identifier: identificador, exitoso: false, motivo: "CLAVE_PROGRAMADOR" },
  });
  const fallidos = await prisma.intentoLogin.count({
    where: { identifier: identificador, exitoso: false, id: { lt: intento.id }, createdAt: { gt: new Date(Date.now() - ventana) } },
  });
  if (fallidos >= maximo) {
    return NextResponse.json({ error: "Demasiados intentos. Espere 15 minutos." }, { status: 429 });
  }
  if (!claveCorrecta(sesion, body.clave)) {
    return NextResponse.json({ error: "Clave incorrecta." }, { status: 401 });
  }
  await prisma.intentoLogin.update({ where: { id: intento.id }, data: { exitoso: true } });

  const response = NextResponse.json({ ok: true });
  response.cookies.set(cookieProgramador, crearPase(sesion), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: minutosProgramador * 60,
  });
  return response;
}

/** Cerrar la zona del programador. */
export async function DELETE() {
  if (!(await sesionDueno())) return noExiste();
  const response = NextResponse.json({ ok: true });
  response.cookies.set(cookieProgramador, "", { path: "/", maxAge: 0 });
  return response;
}
