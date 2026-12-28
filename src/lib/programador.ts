// Zona del programador: solo el dueño del sistema, nunca un administrador del cliente.
// Se configura en el servidor con ORBIX_DUENO_USUARIO y ORBIX_DUENO_CLAVE (mínimo 12 caracteres).
// Sin esas dos variables nadie entra.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { getCurrentIdentity } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { sessionCookieName, verifySession } from "@/lib/session";

export const cookieProgramador = "orbix_programador";
export const minutosProgramador = 30;

function configuracion() {
  const usuario = process.env.ORBIX_DUENO_USUARIO?.trim().toLowerCase();
  const clave = process.env.ORBIX_DUENO_CLAVE?.trim();
  return usuario && clave && clave.length >= 12 ? { usuario, clave } : null;
}

/** Sesión abierta del dueño, o null. En la aplicación de escritorio no existe. */
export async function sesionDueno() {
  const config = configuracion();
  if (!config) return null;
  if (/electron|orbix(-desktop)?\//i.test((await headers()).get("user-agent") ?? "")) return null;

  const identity = await getCurrentIdentity();
  if (!identity?.userActive || !identity.roleActive) return null;
  const user = await prisma.usuario.findUnique({ where: { id: identity.userId }, select: { username: true } });
  if (user?.username.toLowerCase() !== config.usuario) return null;

  const session = verifySession((await cookies()).get(sessionCookieName)?.value ?? "");
  return session ? { userId: identity.userId, sid: session.sid, clave: config.clave } : null;
}

export type SesionDueno = NonNullable<Awaited<ReturnType<typeof sesionDueno>>>;

const huella = (texto: string) => createHash("sha256").update(texto).digest();

export const claveCorrecta = (sesion: SesionDueno, clave: string) => timingSafeEqual(huella(clave.trim()), huella(sesion.clave));

// El pase vale solo para esta sesión y deja de valer si cambia la clave.
const firma = (sesion: SesionDueno, vence: number) =>
  createHmac("sha256", `${process.env.AUTH_SECRET}${sesion.clave}`).update(`programador|${sesion.sid}|${vence}`).digest("hex");

export function crearPase(sesion: SesionDueno) {
  const vence = Date.now() + minutosProgramador * 60_000;
  return `${vence}.${firma(sesion, vence)}`;
}

export async function paseValido(sesion: SesionDueno) {
  const [vence, recibida] = ((await cookies()).get(cookieProgramador)?.value ?? "").split(".");
  if (!recibida || !(Number(vence) > Date.now())) return false;
  return timingSafeEqual(huella(recibida), huella(firma(sesion, Number(vence))));
}
