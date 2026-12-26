import { prisma } from "@/lib/prisma";

export type Identity = {
  userId: number;
  userActive: boolean;
  roleActive: boolean;
  esAdmin: boolean;
  /** Permisos activos del rol, como "modulo:ACCION". */
  permissions: Set<string>;
};

type Row = { user_active: boolean; role_active: boolean; es_admin: boolean; permissions: string[] };

function toIdentity(userId: number, row: Row | undefined): Identity | null {
  return row
    ? { userId, userActive: row.user_active, roleActive: row.role_active, esAdmin: row.es_admin, permissions: new Set(row.permissions) }
    : null;
}

/** Identidad de una sesión abierta, sin revocar ni vencida; null si no lo está. */
export async function loadSessionIdentity(userId: number, sessionId: string) {
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT (u."estado" = 'ACTIVO') AS user_active, (r."estado" = 1) AS role_active, r."es_admin",
           COALESCE(array_agg(m."slug" || ':' || p."accion") FILTER (WHERE p."estado" = 1 AND m."estado" = 1), '{}') AS permissions
    FROM "sesiones_usuario" s
    JOIN "usuarios" u ON u."id" = s."usuario_id"
    JOIN "roles" r ON r."id" = u."id_rol"
    LEFT JOIN "rol_permiso" rp ON rp."id_rol" = r."id" AND rp."activo"
    LEFT JOIN "permisos" p ON p."id" = rp."id_permiso"
    LEFT JOIN "modulos" m ON m."id" = p."id_modulo"
    WHERE s."id" = ${sessionId} AND s."usuario_id" = ${userId} AND s."activa"
      AND s."expires_at" > (now() AT TIME ZONE 'UTC') AND s."revoked_at" IS NULL
    GROUP BY u."id", r."id"`;
  return toIdentity(userId, rows[0]);
}

/** Lo mismo sin mirar la sesión: para el proxy, que ya validó la firma de la cookie. */
export async function loadUserIdentity(userId: number) {
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT (u."estado" = 'ACTIVO') AS user_active, (r."estado" = 1) AS role_active, r."es_admin",
           COALESCE(array_agg(m."slug" || ':' || p."accion") FILTER (WHERE p."estado" = 1 AND m."estado" = 1), '{}') AS permissions
    FROM "usuarios" u
    JOIN "roles" r ON r."id" = u."id_rol"
    LEFT JOIN "rol_permiso" rp ON rp."id_rol" = r."id" AND rp."activo"
    LEFT JOIN "permisos" p ON p."id" = rp."id_permiso"
    LEFT JOIN "modulos" m ON m."id" = p."id_modulo"
    WHERE u."id" = ${userId}
    GROUP BY u."id", r."id"`;
  return toIdentity(userId, rows[0]);
}
