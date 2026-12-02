import { PrismaClient } from "@prisma/client";
import { createRequire } from "node:module";

const prisma = new PrismaClient();
const require = createRequire(import.meta.url);
const { modules } = require("../src/lib/permission-catalog.json");

async function main() {
  const slugs = modules.map(({ slug }) => slug);
  const obsoleteModules = await prisma.modulo.findMany({
    where: { slug: { notIn: slugs } },
    select: { id: true },
  });
  for (const module of obsoleteModules) {
    await prisma.permiso.updateMany({
      where: { idModulo: module.id, estado: 1 },
      data: { estado: 0 },
    });
  }
  await prisma.modulo.updateMany({
    where: { slug: { notIn: slugs }, estado: 1 },
    data: { estado: 0 },
  });

  for (let index = 0; index < modules.length; index += 1) {
    const { slug, name, actions } = modules[index];
    const modulo = await prisma.modulo.upsert({
      where: { slug },
      update: { nombre: name, orden: index + 1, estado: 1 },
      create: { slug, nombre: name, orden: index + 1, estado: 1 },
      select: { id: true },
    });

    await prisma.permiso.updateMany({
      where: { idModulo: modulo.id, accion: { notIn: actions }, estado: 1 },
      data: { estado: 0 },
    });

    for (const action of actions) {
      const existing = await prisma.permiso.findFirst({
        where: { idModulo: modulo.id, accion: action },
        select: { id: true, estado: true },
      });
      if (!existing) {
        await prisma.permiso.create({
          data: { idModulo: modulo.id, accion: action, estado: 1 },
        });
      } else if (existing.estado !== 1) {
        await prisma.permiso.update({
          where: { id: existing.id },
          data: { estado: 1 },
        });
      }
    }
  }

  console.log("ORBIX module-specific permissions are ready.");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : "Permission seeding failed.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
