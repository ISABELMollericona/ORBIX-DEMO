import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import { databaseUnavailableMessage, isDatabaseUnavailableError } from "@/lib/database-errors";
import { prisma } from "@/lib/prisma";

const reviewMessage = "No se sabe si este registro llegó a guardarse. Revísalo en su pantalla antes de volver a registrarlo.";

/**
 * Envuelve un POST/PUT/PATCH: si el navegador repite un envío (misma marca x-orbix-envio),
 * devuelve lo que se respondió la primera vez en lugar de guardarlo otra vez.
 */
export function sinDuplicar<Rest extends unknown[]>(handler: (request: Request, ...rest: Rest) => Promise<Response>) {
  return async (request: Request, ...rest: Rest): Promise<Response> => {
    const id = request.headers.get("x-orbix-envio");
    if (!id || !/^[A-Za-z0-9-]{16,64}$/.test(id)) return handler(request, ...rest);

    try {
      const userId = await getCurrentUserId();
      if (userId === null) return handler(request, ...rest);
      const owner = request.headers.get("x-orbix-usuario");
      if (owner && Number(owner) !== userId) {
        return NextResponse.json({ error: "Este registro lo hizo otro usuario. Se enviará cuando esa persona inicie sesión." }, { status: 409 });
      }

      try {
        await prisma.envioOffline.create({ data: { id, usuarioId: userId, ruta: new URL(request.url).pathname } });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
        const claimed = await prisma.envioOffline.updateMany({ where: { id, usuarioId: userId, estado: 0 }, data: { estado: null, creadoEn: new Date() } });
        if (claimed.count === 0) {
          const saved = await prisma.envioOffline.findUnique({ where: { id } });
          if (!saved || saved.usuarioId !== userId) return NextResponse.json({ error: reviewMessage, code: "REVISAR" }, { status: 409 });
          if (saved.estado !== null && saved.respuesta !== null) {
            return new NextResponse(saved.respuesta, { status: saved.estado, headers: { "Content-Type": "application/json" } });
          }
          return Date.now() - saved.creadoEn.getTime() < 180_000
            ? NextResponse.json({ error: "Este registro se está guardando.", code: "EN_CURSO" }, { status: 409 })
            : NextResponse.json({ error: reviewMessage, code: "REVISAR" }, { status: 409 });
        }
      }

      const finish = (estado: number, respuesta: string | null) =>
        prisma.envioOffline.update({ where: { id }, data: { estado, respuesta } }).catch((error) => {
          console.error("No se pudo anotar el resultado del envío.", error);
        });
      let response: Response;
      try {
        response = await handler(request, ...rest);
      } catch (error) {
        await finish(0, null);
        throw error;
      }
      if (response.ok) await finish(response.status, await response.clone().text());
      else await finish(0, null);
      return response;
    } catch (error) {
      if (!isDatabaseUnavailableError(error)) throw error;
      console.error("Sin conexión con la base al guardar un envío.", error);
      return NextResponse.json({ error: databaseUnavailableMessage }, { status: 503 });
    }
  };
}

/** Hora en que se hizo de verdad un registro que se envía tarde (hasta 7 días atrás). */
export function fechaDelEnvio(request: Request): Date | undefined {
  const value = request.headers.get("x-orbix-ocurrido");
  if (!value) return undefined;
  const time = Date.parse(value);
  const age = Date.now() - time;
  return Number.isFinite(time) && age > 0 && age < 7 * 86_400_000 ? new Date(time) : undefined;
}
