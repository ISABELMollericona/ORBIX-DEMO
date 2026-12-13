// Crea una cuenta administradora (o cambia la contraseña de una que ya existe).
// Uso: node --env-file=.env scripts/crear-admin.mjs
// La contraseña se escribe en la terminal y no se muestra ni se guarda en texto.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";

let oculto = false;
const salida = new Writable({
  write(chunk, encoding, done) {
    if (!oculto) process.stdout.write(chunk, encoding);
    done();
  },
});
const rl = createInterface({ input: process.stdin, output: salida, terminal: true });
const preguntar = (texto, secreto = false) =>
  new Promise((resolve) => {
    rl.question(texto, (respuesta) => {
      if (secreto) process.stdout.write("\n");
      oculto = false;
      resolve(respuesta);
    });
    oculto = secreto;
  });

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } },
});

try {
  // El inicio de sesión convierte lo escrito a minúsculas.
  const username = (await preguntar("Usuario (ej. admin2): ")).trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,50}$/.test(username)) throw new Error("Usuario no válido: 3 a 50 letras, números, punto, guion.");

  const password = await preguntar("Contraseña (mínimo 12, no se ve al escribir): ", true);
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) throw new Error("La contraseña debe tener de 12 a 72 caracteres.");
  if (password !== (await preguntar("Repite la contraseña: ", true))) throw new Error("Las contraseñas no coinciden.");

  const rol = await prisma.rol.findFirst({ where: { esAdmin: true, estado: 1 }, select: { id: true } });
  if (!rol) throw new Error("No hay un rol administrador activo.");
  const hash = await bcrypt.hash(password, 12);

  const existente = await prisma.usuario.findUnique({ where: { username }, select: { id: true } });
  if (existente) {
    const si = await preguntar(`"${username}" ya existe. ¿Cambiar su contraseña y dejarlo como administrador? (s/n): `);
    if (si.trim().toLowerCase() !== "s") throw new Error("Sin cambios.");
    await prisma.usuario.update({ where: { id: existente.id }, data: { password: hash, idRol: rol.id, estado: "ACTIVO" } });
    console.log(`Listo: contraseña de "${username}" actualizada.`);
  } else {
    const sucursal = await prisma.sucursal.findFirst({ where: { estado: 1 }, orderBy: { id: "asc" }, select: { id: true } });
    await prisma.usuario.create({
      data: {
        nombre: username,
        username,
        email: `${username}@orbix.local`,
        password: hash,
        idRol: rol.id,
        estado: "ACTIVO",
        ...(sucursal ? { sucursales: { create: [{ sucursal: { connect: { id: sucursal.id } } }] } } : {}),
      },
    });
    console.log(`Listo: cuenta administradora "${username}" creada.`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  rl.close();
  await prisma.$disconnect();
}
