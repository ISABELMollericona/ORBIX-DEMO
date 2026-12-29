import { prisma } from "@/lib/prisma";

/** Deja registro de lo que se hizo con Impuestos. Si el registro falla, la operación sigue. */
export async function auditar(accion: string, tabla: string, registroId?: number | null, idUsuario?: number | null, datos?: unknown) {
  try {
    await prisma.auditoriaSystem.create({
      data: { accion, tabla, registroId: registroId ?? undefined, idUsuario: idUsuario ?? undefined, datosDespues: datos === undefined ? undefined : JSON.parse(JSON.stringify(datos)) },
    });
  } catch (error) {
    console.error("No se pudo auditar SIAT:", error instanceof Error ? error.message : error);
  }
}
export const json = (v: unknown) => JSON.parse(JSON.stringify(v ?? {}));
