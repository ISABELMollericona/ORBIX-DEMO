// Parte de "npm run build": al publicar en producción en Vercel crea las tablas de una base
// vacía y aplica las migraciones pendientes, con las mismas protecciones del botón.
// Fuera de ahí (tu computadora, vistas previas, instalador) no hace nada.
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

if (process.env.VERCEL_ENV !== "production") {
  console.log("Migraciones automáticas: solo al publicar en producción. No se toca ninguna base.");
  process.exit(0);
}

const conexion = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!conexion) {
  console.warn("AVISO: faltan las credenciales de Neon (DATABASE_URL y DIRECT_URL). No se aplicaron migraciones.");
  process.exit(0);
}

// Se usa el mismo código que el botón (src/lib/migraciones.ts).
const { default: ts } = await import("typescript");
const fuente = await readFile(new URL("../src/lib/migraciones.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { aplicarMigraciones, estadoMigraciones } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
const { PrismaClient } = await import("@prisma/client");

const url = new URL(conexion);
// Neon tarda en despertar.
url.searchParams.set("connect_timeout", "30");
const db = new PrismaClient({ datasources: { db: { url: url.href } } });
const carpeta = fileURLToPath(new URL("../prisma/migrations", import.meta.url));

let instalacionNueva = false;
let fallo = "";
try {
  // Si dos proyectos publican a la vez sobre la misma base, uno espera a que el otro termine.
  for (let intento = 1; intento <= 10; intento += 1) {
    const estado = await estadoMigraciones(db, carpeta);
    if (estado.bloqueo) throw new Error(estado.bloqueo);
    instalacionNueva ||= estado.aplicadas === 0;
    if (estado.pendientes.length === 0) {
      console.log(`La base «${estado.base}» está al día.`);
      fallo = "";
      break;
    }
    const resultados = await aplicarMigraciones(db, carpeta, estado.pendientes.map((item) => item.nombre), 10 * 60_000);
    for (const { nombre, mensaje } of resultados) console.log(`${nombre}: ${mensaje}`);
    fallo = resultados.find((item) => !item.ok)?.mensaje ?? "";
    if (fallo) {
      if (!/en curso|Ya está anotada|ya existen/.test(fallo)) break;
      await new Promise((resolve) => setTimeout(resolve, 6_000));
    }
  }
  // Base recién instalada (o que quedó a medias de instalar): se cargan los permisos.
  if (!fallo && (instalacionNueva || (await db.modulo.count()) === 0)) {
    const semilla = spawnSync(process.execPath, [fileURLToPath(new URL("./seed-permissions.mjs", import.meta.url))], { stdio: "inherit" });
    if (semilla.status !== 0) fallo = "No se pudieron cargar los permisos.";
  }
} catch (error) {
  fallo = error instanceof Error ? error.message.replace(/postgres(ql)?:\/\/\S+/gi, "[conexión oculta]") : "Error desconocido.";
} finally {
  await db.$disconnect();
}

if (fallo) {
  // La publicación se detiene y sigue funcionando la versión anterior.
  console.error(`No se pudo preparar la base de datos: ${fallo}`);
  process.exit(1);
}
