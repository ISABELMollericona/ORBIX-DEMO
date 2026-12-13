import { createHmac, timingSafeEqual } from "node:crypto";
import { randomUUID } from "node:crypto";

export const sessionCookieName = "orbix_session";

type SessionClaims = {
  sub: string;
  username: string;
  sid: string;
  iat: number;
  exp: number;
};

function sessionSecret() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_SECRET must contain at least 32 characters.");
  }
  return secret;
}

function signature(input: string, secret: string) {
  return createHmac("sha256", secret).update(input).digest("base64url");
}

export const sessionSeconds = 60 * 60 * 8;
export const rememberedSessionSeconds = 60 * 60 * 24 * 30;

export function createSession(userId: number, username: string, sessionId = randomUUID(), seconds = sessionSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
    "base64url",
  );
  const payload = Buffer.from(
    JSON.stringify({ sub: String(userId), username, sid: sessionId, iat: now, exp: now + seconds }),
  ).toString("base64url");
  const input = `${header}.${payload}`;
  return `${input}.${signature(input, sessionSecret())}`;
}

export function verifySession(token: string): SessionClaims | null {
  const [header, payload, receivedSignature, extra] = token.split(".");
  if (!header || !payload || !receivedSignature || extra) return null;

  const input = `${header}.${payload}`;
  const expectedSignature = Buffer.from(signature(input, sessionSecret()));
  const actualSignature = Buffer.from(receivedSignature);
  if (
    expectedSignature.length !== actualSignature.length ||
    !timingSafeEqual(expectedSignature, actualSignature)
  ) {
    return null;
  }

  try {
    const claims = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as SessionClaims;
    if (
      typeof claims.sub !== "string" ||
      typeof claims.username !== "string" ||
      typeof claims.sid !== "string" ||
      typeof claims.exp !== "number" ||
      claims.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}
