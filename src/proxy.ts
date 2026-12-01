import { NextRequest, NextResponse } from "next/server";

const cookieName = "orbix_session";

async function hasValidSession(token: string, secret: string) {
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) return false;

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
    if (header.alg !== "HS256" || header.typ !== "JWT") return false;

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
    if (!signatureValid) return false;

    const claims = JSON.parse(new TextDecoder().decode(decode(parts[1]))) as {
      sub?: unknown;
      username?: unknown;
      exp?: unknown;
    };
    return (
      typeof claims.sub === "string" &&
      typeof claims.username === "string" &&
      typeof claims.exp === "number" &&
      claims.exp > Math.floor(Date.now() / 1000)
    );
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const publicRoute =
    pathname === "/login" ||
    pathname === "/setup" ||
    pathname === "/api/auth/login" ||
    pathname === "/api/auth/setup" ||
    pathname === "/api/auth/logout";
  if (publicRoute) return NextResponse.next();

  const secret = process.env.AUTH_SECRET;
  const token = request.cookies.get(cookieName)?.value;
  if (secret && secret.length >= 32 && token && (await hasValidSession(token, secret))) {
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
