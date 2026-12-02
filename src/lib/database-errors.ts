import { NextResponse } from "next/server";

const databaseUnavailableCodes = new Set([
  "P1000",
  "P1001",
  "P1002",
  "P1003",
  "P1008",
  "P1010",
  "P1011",
  "P1013",
  "P1017",
  "P2024",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ECONNREFUSED",
  "ECONNRESET",
  "ECONNABORTED",
  "ENOTFOUND",
  "ETIMEDOUT",
]);

const unavailableMessagePattern =
  /can't reach database server|could not connect to server|connection (?:refused|reset|terminated)|timed out fetching a new connection from the connection pool/i;

export const databaseUnavailableMessage =
  "No se pudo conectar con la base de datos. Verifica la conexión, las credenciales y el estado de Neon.";

export function isDatabaseUnavailableError(error: unknown): boolean {
  const visited = new Set<object>();
  let current = error;

  while (current && typeof current === "object" && !visited.has(current)) {
    visited.add(current);
    const codeMatches =
      ("code" in current && typeof current.code === "string" && databaseUnavailableCodes.has(current.code)) ||
      ("errorCode" in current && typeof current.errorCode === "string" && databaseUnavailableCodes.has(current.errorCode));
    const messageMatches =
      "message" in current &&
      typeof current.message === "string" &&
      unavailableMessagePattern.test(current.message);
    if (codeMatches || messageMatches) return true;
    current = "cause" in current ? current.cause : null;
  }

  return false;
}

export function withDatabaseUnavailableFallback<Arguments extends unknown[]>(
  handler: (...args: Arguments) => Promise<Response>,
  operation: string,
) {
  return async (...args: Arguments): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      if (!isDatabaseUnavailableError(error)) throw error;
      console.error(operation, error);
      return NextResponse.json({ error: databaseUnavailableMessage }, { status: 503 });
    }
  };
}
