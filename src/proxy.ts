import { NextRequest, NextResponse } from "next/server";
import { isDatabaseUnavailableError } from "@/lib/database-errors";
import { errorPage } from "@/lib/forbidden-page";
import { pageModules } from "@/lib/page-access";
import { prisma } from "@/lib/prisma";
import { loadUserIdentity } from "@/lib/session-identity";

const cookieName = "orbix_session";

/** Devuelve el id del usuario de una sesión válida, o null. */
async function sessionUserId(token: string, secret: string) {
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) return null;

  try {
    const decode = (value: string) => {
      const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
      const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
      return Uint8Array.from(binary, (character) => character.charCodeAt(0));
    };

    const header = JSON.parse(new TextDecoder().decode(decode(parts[0]))) as {
      alg?: string;
      typ?: string;
    };
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;

    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const signatureValid = await crypto.subtle.verify(
      "HMAC",
      key,
      decode(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    if (!signatureValid) return null;

    const claims = JSON.parse(new TextDecoder().decode(decode(parts[1]))) as {
      sub?: unknown;
      username?: unknown;
      exp?: unknown;
    };
    const valid =
      typeof claims.sub === "string" &&
      typeof claims.username === "string" &&
      typeof claims.exp === "number" &&
      claims.exp > Math.floor(Date.now() / 1000);
    return valid ? Number(claims.sub) : null;
  } catch {
    return null;
  }
}

async function canViewPage(userId: number, modules: string[]) {
  const identity = await loadUserIdentity(userId);
  if (!identity?.userActive || !identity.roleActive) return false;
  return identity.esAdmin || modules.some((slug) => identity.permissions.has(`${slug}:VER`));
}

function htmlError(code: 403 | 503, message: string) {
  return new NextResponse(errorPage(code, message), {
    status: code,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// «Todas (consolidado)» es de solo lectura (como CHAVIX): no se registra nada en sus módulos.
const branchBoundWrites = /^\/api\/(ventas|caja|compras|pedidos|inventario(?!\/alertas)|lotes|traspasos|cotizaciones|devoluciones|facturas(?!\/\d+\/enviar-correo)|notas-credito-debito|finanzas|contabilidad\/asientos)(\/|$)/;

// Rutas que registran en la sucursal elegida. La pantalla envía con qué sucursal se cargó; si la
// cambiaron en otra pestaña, no se guarda en la sucursal equivocada. Ventas y caja no: usan la de la caja.
const selectedBranchWrites = /^\/api\/(compras|pedidos|inventario(?!\/alertas)|traspasos|contabilidad\/asientos)(\/|$)/;

function branchChangedElsewhere(request: NextRequest) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return false;
  // Lo enviado tarde (sin internet) se comprueba en todo lo que registra en la sucursal elegida.
  const late = request.headers.has("x-orbix-envio") && branchBoundWrites.test(request.nextUrl.pathname)
    && !/^\/api\/(ventas|caja)(\/|$)/.test(request.nextUrl.pathname);
  if (!late && !selectedBranchWrites.test(request.nextUrl.pathname)) return false;
  const shown = request.headers.get("x-orbix-sucursal");
  const selected = request.cookies.get("orbix-sucursal-id")?.value;
  return shown !== null && selected !== undefined && shown !== selected;
}

async function blockedByConsolidatedView(request: NextRequest, userId: number) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return false;
  if (request.cookies.get("orbix-sucursal-id")?.value !== "0") return false;
  if (!branchBoundWrites.test(request.nextUrl.pathname)) return false;
  // Solo un administrador puede estar en consolidado; la cookie de otra sesión no bloquea.
  const adminRole = await prisma.rol.findFirst({ where: { esAdmin: true, usuarios: { some: { id: userId } } }, select: { id: true } });
  return Boolean(adminRole);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const publicRoute =
    pathname === "/login" ||
    pathname === "/setup" ||
    pathname === "/api/auth/login" ||
    pathname === "/api/auth/setup" ||
    pathname === "/api/auth/logout" ||
    pathname === "/api/salud";
  if (publicRoute) return NextResponse.next();

  const secret = process.env.AUTH_SECRET;
  const token = request.cookies.get(cookieName)?.value;
  const userId = secret && secret.length >= 32 && token ? await sessionUserId(token, secret) : null;
  if (userId !== null) {
    if (await blockedByConsolidatedView(request, userId)) {
      return NextResponse.json(
        { error: "Está en la vista consolidada (todas las sucursales). Elija una sucursal para operar." },
        { status: 422 },
      );
    }
    if (branchChangedElsewhere(request)) {
      return NextResponse.json(
        { error: request.headers.has("x-orbix-envio")
          ? "Esto se registró en otra sucursal. Cambie a esa sucursal y pulse Reintentar."
          : "La sucursal activa cambió en otra pestaña. Recargue la página antes de guardar." },
        { status: 409 },
      );
    }
    // Las rutas API validan su propio permiso; aquí se bloquea abrir la pantalla.
    const modules = pathname.startsWith("/api/") ? [] : pageModules(pathname, request.nextUrl.searchParams.get("tab"));
    if (modules.length === 0) return NextResponse.next();

    let allowed: boolean;
    try {
      // Neon cierra las conexiones inactivas: se reintenta una vez antes de rendirse.
      allowed = await canViewPage(userId, modules).catch((error) => {
        if (!isDatabaseUnavailableError(error)) throw error;
        return canViewPage(userId, modules);
      });
    } catch (error) {
      if (!isDatabaseUnavailableError(error)) throw error;
      console.error("No se pudo verificar el permiso de la pantalla.", error);
      return htmlError(503, "El sistema no está disponible en este momento. Inténtalo en unos minutos.");
    }
    if (!allowed) {
      const message = modules.includes("usuariosyroles") && pathname === "/usuarios"
        ? "No tienes permiso para acceder a Usuarios y Roles."
        : "No tienes permiso para acceder a este módulo.";
      return htmlError(403, message);
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
