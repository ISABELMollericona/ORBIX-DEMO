import { PrismaClient } from "@prisma/client";
import { createRequire } from "node:module";

const prisma = new PrismaClient();
const require = createRequire(import.meta.url);
const { modules } = require("../src/lib/permission-catalog.json");

async function main() {
  for (let index = 0; index < modules.length; index += 1) {
    const { slug, name } = modules[index];
    const actions = Object.keys(modules[index].actions);
    const modulo = await prisma.modulo.upsert({
      where: { slug },
      update: { nombre: name, orden: index + 1, estado: 1 },
      create: { slug, nombre: name, orden: index + 1, estado: 1 },
      select: { id: true },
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

  // Como en CHAVIX, los roles administradores figuran con todos los permisos asignados.
  const catalog = new Map(modules.map((entry) => [entry.slug, entry.actions]));
  const permissions = (
    await prisma.permiso.findMany({
      where: { estado: 1 },
      select: { id: true, accion: true, modulo: { select: { slug: true } } },
    })
  ).filter(({ accion, modulo }) => catalog.get(modulo.slug)?.[accion]);
  const adminRoles = await prisma.rol.findMany({ where: { esAdmin: true }, select: { id: true } });
  await prisma.rolPermiso.createMany({
    data: adminRoles.flatMap((role) => permissions.map(({ id }) => ({ idRol: role.id, idPermiso: id }))),
    skipDuplicates: true,
  });

  console.log(`ORBIX permissions are ready: ${permissions.length} permisos, ${adminRoles.length} roles administradores.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : "Permission seeding failed.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
