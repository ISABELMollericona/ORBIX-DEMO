// Carga en siat_productos_servicios los códigos fijos del SiatProductosServiciosSeeder de CHAVIX.
// No llama a Impuestos y no duplica. Uso: node --env-file=.env scripts/seed-siat-productos.mjs [ruta-del-seeder]
import { PrismaClient } from "@prisma/client";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const seeder = process.argv[2]
  ?? fileURLToPath(new URL("../../../CHAVIX/sistemfacturation/database/seeders/SiatProductosServiciosSeeder.php", import.meta.url));
const source = await readFile(seeder, "utf8");
const actividad = source.match(/\$actividad\s*=\s*'(\d+)'/)?.[1];
const rows = [...source.matchAll(/\['codigo' => '(\d+)', 'descripcion' => '([^']+)'/g)]
  .map(([, codigo, descripcion]) => ({ codigoActividad: actividad, codigoProducto: Number(codigo), descripcion }));
if (!actividad || rows.length === 0) throw new Error(`No se encontraron códigos en ${seeder}`);

const prisma = new PrismaClient(process.env.DIRECT_URL ? { datasources: { db: { url: process.env.DIRECT_URL } } } : undefined);
try {
  const existing = new Set((await prisma.siatProductoServicio.findMany({ select: { codigoProducto: true } })).map((row) => row.codigoProducto));
  const missing = rows.filter((row) => !existing.has(row.codigoProducto));
  const { count } = await prisma.siatProductoServicio.createMany({ data: missing });
  console.log(`Seeder: ${rows.length} códigos (actividad ${actividad}). Insertados: ${count}. Total en la tabla: ${await prisma.siatProductoServicio.count()}.`);
} finally {
  await prisma.$disconnect();
}
