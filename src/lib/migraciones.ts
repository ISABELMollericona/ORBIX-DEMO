// Aplica las migraciones pendientes de prisma/migrations usando el mismo registro que
// `prisma migrate deploy` (_prisma_migrations). Solo agrega: rechaza lo que borra datos.
import { createHash, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";

type Db = Pick<PrismaClient, "$queryRawUnsafe" | "$executeRawUnsafe" | "$transaction">;
type Query = Pick<PrismaClient, "$queryRawUnsafe">;

export type Pendiente = { nombre: string; sql: string; problema: string | null };
export type Estado = {
  base: string;
  aplicadas: number;
  pendientes: Pendiente[];
  /** Anotadas en la base pero sin carpeta en el proyecto: solo se informan. */
  sinArchivo: string[];
  /** Si tiene texto, no se puede aplicar nada. */
  bloqueo: string | null;
};
export type Resultado = { nombre: string; ok: boolean; mensaje: string };

// El mismo número de candado que usa Prisma: así no corren dos migraciones a la vez.
const CANDADO = 72707369;

/** Separa el archivo en sentencias, respetando comillas, comentarios y bloques $$. */
export function separar(sql: string) {
  const sentencias: { texto: string; codigo: string }[] = [];
  let inicio = 0;
  let codigo = ""; // la sentencia sin comentarios ni textos entre comillas simples
  let i = 0;

  const cortar = (fin: number) => {
    if (codigo.trim()) sentencias.push({ texto: sql.slice(inicio, fin).trim(), codigo: codigo.trim() });
    inicio = fin + 1;
    codigo = "";
  };

  while (i < sql.length) {
    const resto = sql.slice(i);
    if (resto.startsWith("--")) {
      const fin = sql.indexOf("\n", i);
      i = fin < 0 ? sql.length : fin;
    } else if (resto.startsWith("/*")) {
      let nivel = 0;
      do {
        if (sql.startsWith("/*", i)) { nivel += 1; i += 2; }
        else if (sql.startsWith("*/", i)) { nivel -= 1; i += 2; }
        else i += 1;
      } while (nivel > 0 && i < sql.length);
      codigo += " ";
    } else if (sql[i] === "'") {
      const conEscapes = /(^|[^\w$])[eE]$/.test(sql.slice(0, i));
      i += 1;
      while (i < sql.length) {
        if (conEscapes && sql[i] === "\\") i += 2;
        else if (sql[i] === "'" && sql[i + 1] === "'") i += 2;
        else if (sql[i] === "'") break;
        else i += 1;
      }
      i += 1;
      codigo += "''";
    } else if (sql[i] === '"') {
      const fin = sql.indexOf('"', i + 1);
      const hasta = fin < 0 ? sql.length : fin + 1;
      codigo += sql.slice(i, hasta);
      i = hasta;
    } else {
      const marca = /^\$([A-Za-z_]\w*)?\$/.exec(resto)?.[0];
      if (marca) {
        const fin = sql.indexOf(marca, i + marca.length);
        const hasta = fin < 0 ? sql.length : fin + marca.length;
        // Lo que hay dentro de un bloque $$ se ejecuta: se revisa entero.
        codigo += ` ${sql.slice(i + marca.length, fin < 0 ? sql.length : fin).replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, " ")} `;
        i = hasta;
      } else if (sql[i] === ";") {
        cortar(i);
        i += 1;
      } else {
        codigo += sql[i];
        i += 1;
      }
    }
  }
  cortar(sql.length);
  return sentencias;
}

// Revisadas a mano: esta solo quita un índice (no borra datos) y hace falta para instalar desde cero.
const REVISADAS = new Set(["20261208200000_product_code_not_unique"]);

/** Motivo por el que una migración no se puede aplicar sola, o null. */
export function revisar(sql: string, nombre = ""): string | null {
  if (REVISADAS.has(nombre)) return null;
  for (const { codigo } of separar(sql)) {
    // "ON DELETE CASCADE / SET NULL" solo define una relación: no borra nada al migrar.
    const limpio = codigo.replace(/\bON\s+DELETE\s+(CASCADE|RESTRICT|NO\s+ACTION|SET\s+NULL|SET\s+DEFAULT)\b/gi, " ");
    const destructiva = /\b(DROP|TRUNCATE|DELETE)\b/i.exec(limpio)?.[1];
    if (destructiva) return `Contiene ${destructiva.toUpperCase()}, que puede borrar datos.`;
    if (/\bCONCURRENTLY\b/i.test(limpio)) return "Usa CONCURRENTLY, que no se puede ejecutar desde aquí.";
    if (/^(BEGIN|COMMIT|ROLLBACK|END)\b/i.test(limpio)) return "Abre o cierra su propia transacción; quite BEGIN y COMMIT.";
  }
  return null;
}

async function tablasRepetidas(db: Query, sql: string) {
  const repetidas: string[] = [];
  for (const { codigo } of separar(sql)) {
    for (const [, tabla] of codigo.matchAll(/\bCREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS\b)((?:"[^"]+"|\w+)(?:\.(?:"[^"]+"|\w+))?)/gi)) {
      const [{ existe }] = await db.$queryRawUnsafe<{ existe: boolean }[]>("SELECT to_regclass($1) IS NOT NULL AS existe", tabla);
      if (existe) repetidas.push(tabla.replaceAll('"', ""));
    }
  }
  return repetidas;
}

async function leerArchivos(carpeta: string) {
  const entradas = await readdir(carpeta, { withFileTypes: true });
  const archivos: { nombre: string; sql: string; huella: string }[] = [];
  for (const nombre of entradas.filter((entrada) => entrada.isDirectory()).map((entrada) => entrada.name).sort()) {
    const contenido = await readFile(path.join(carpeta, nombre, "migration.sql")).catch(() => null);
    if (!contenido) continue;
    archivos.push({ nombre, sql: contenido.toString("utf8"), huella: createHash("sha256").update(contenido).digest("hex") });
  }
  return archivos;
}

type Fila = { nombre: string; terminada: boolean; revertida: boolean };

const registro = (db: Query) =>
  db.$queryRawUnsafe<Fila[]>(
    'SELECT migration_name AS nombre, finished_at IS NOT NULL AS terminada, rolled_back_at IS NOT NULL AS revertida FROM "_prisma_migrations"',
  );

/** Base recién creada en Neon: todavía no tiene ninguna tabla. */
export async function baseVacia(db: Query) {
  const [{ tablas }] = await db.$queryRawUnsafe<{ tablas: number }[]>(
    "SELECT count(*)::int AS tablas FROM information_schema.tables WHERE table_schema = current_schema() AND table_name <> '_prisma_migrations'",
  );
  return tablas === 0;
}

export async function estadoMigraciones(db: Db, carpeta: string): Promise<Estado> {
  const archivos = await leerArchivos(carpeta);
  const [{ base, hay }] = await db.$queryRawUnsafe<{ base: string; hay: boolean }[]>(
    `SELECT current_database()::text AS base, to_regclass('"_prisma_migrations"') IS NOT NULL AS hay`,
  );
  const filas = hay ? await registro(db) : [];
  const aplicadas = new Set(filas.filter((fila) => fila.terminada && !fila.revertida).map((fila) => fila.nombre));
  const fallida = filas.find((fila) => !fila.terminada && !fila.revertida);

  const nueva = !aplicadas.size && (await baseVacia(db));
  let bloqueo: string | null = null;
  if (archivos.length === 0) bloqueo = "No se encontraron los archivos de migración en el servidor.";
  else if (!aplicadas.size && !nueva) bloqueo = "La base no tiene el registro de migraciones de Prisma. No se aplica nada para no repetir tablas.";
  else if (fallida) bloqueo = `La migración ${fallida.nombre} quedó a medias en un intento anterior. Revísela con Prisma antes de seguir.`;

  const pendientes: Pendiente[] = [];
  if (aplicadas.size || nueva) {
    for (const { nombre, sql } of archivos.filter((archivo) => !aplicadas.has(archivo.nombre))) {
      let problema = revisar(sql, nombre);
      if (!problema) {
        const repetidas = await tablasRepetidas(db, sql);
        if (repetidas.length) problema = `Quiere crear tablas que ya existen: ${repetidas.join(", ")}.`;
      }
      pendientes.push({ nombre, sql, problema });
    }
  }

  const nombres = new Set(archivos.map((archivo) => archivo.nombre));
  return { base, aplicadas: aplicadas.size, pendientes, sinArchivo: [...aplicadas].filter((nombre) => !nombres.has(nombre)).sort(), bloqueo };
}

/** Mensaje de PostgreSQL sin direcciones de conexión. */
function mensajeDe(error: unknown) {
  const meta = (error as { meta?: { message?: unknown } })?.meta?.message;
  const texto = typeof meta === "string" ? meta : error instanceof Error ? error.message.trim().split("\n").at(-1) ?? "" : "";
  return texto.replace(/postgres(ql)?:\/\/\S+/gi, "[conexión oculta]").slice(0, 500) || "Error desconocido.";
}

/** Aplica en orden, cada una en su propia transacción. Se detiene en la primera que falle. */
export async function aplicarMigraciones(db: Db, carpeta: string, nombres: string[], limite = 45_000): Promise<Resultado[]> {
  const archivos = await leerArchivos(carpeta);
  const resultados: Resultado[] = [];
  // La misma tabla que crea Prisma; en una base que ya la tiene no hace nada.
  await db.$executeRawUnsafe(
    'CREATE TABLE IF NOT EXISTS "_prisma_migrations" (id VARCHAR(36) PRIMARY KEY NOT NULL, checksum VARCHAR(64) NOT NULL, finished_at TIMESTAMPTZ, migration_name VARCHAR(255) NOT NULL, logs TEXT, rolled_back_at TIMESTAMPTZ, started_at TIMESTAMPTZ NOT NULL DEFAULT now(), applied_steps_count INTEGER NOT NULL DEFAULT 0)',
  );

  for (const nombre of nombres) {
    const archivo = archivos.find((item) => item.nombre === nombre);
    try {
      if (!archivo) throw new Error("No existe el archivo de esta migración.");
      const problema = revisar(archivo.sql, nombre);
      if (problema) throw new Error(problema);

      await db.$transaction(async (tx) => {
        const [{ libre }] = await tx.$queryRawUnsafe<{ libre: boolean }[]>(`SELECT pg_try_advisory_xact_lock(${CANDADO}) AS libre`);
        if (!libre) throw new Error("Otra migración está en curso. Espere un momento.");
        if ((await registro(tx)).some((fila) => fila.nombre === nombre && !fila.revertida)) {
          throw new Error("Ya está anotada en la base; no se repite.");
        }
        const repetidas = await tablasRepetidas(tx, archivo.sql);
        if (repetidas.length) throw new Error(`Quiere crear tablas que ya existen: ${repetidas.join(", ")}.`);

        // Si una tabla está ocupada se abandona en vez de dejar el sistema esperando.
        await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '10s'");
        for (const { texto } of separar(archivo.sql)) await tx.$executeRawUnsafe(texto);
        await tx.$executeRawUnsafe(
          'INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, started_at, applied_steps_count) VALUES ($1, $2, clock_timestamp(), $3, now(), 1)',
          randomUUID(), archivo.huella, nombre,
        );
      }, { maxWait: 15_000, timeout: limite });

      resultados.push({ nombre, ok: true, mensaje: "Aplicada." });
    } catch (error) {
      console.error(`No se pudo aplicar la migración ${nombre}.`, mensajeDe(error));
      resultados.push({ nombre, ok: false, mensaje: `${mensajeDe(error).replace(/\.$/, "")}. No se cambió nada de esta migración.` });
      break;
    }
  }
  return resultados;
}
