import { NextResponse } from "next/server";
import { permissionCatalog } from "@/lib/permission-catalog";
import { getCurrentUserId } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { withDatabaseUnavailableFallback } from "@/lib/database-errors";
import { sesionDueno } from "@/lib/programador";

async function getPermissions() {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "La base de datos no está configurada." }, { status: 503 });
  }
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "No autorizado." }, { status: 401 });

  const user = await prisma.usuario.findFirst({
    where: { id: userId, estado: "ACTIVO", rol: { estado: 1 } },
    select: {
      nombre: true,
      apellidos: true,
      rol: {
        select: {
          esAdmin: true,
          permisos: {
            where: { activo: true, permiso: { accion: "VER", estado: 1, modulo: { estado: 1 } } },
            select: { permiso: { select: { modulo: { select: { slug: true } } } } },
          },
        },
      },
    },
  });
  if (!user) return NextResponse.json({ error: "Usuario inactivo." }, { status: 401 });

  const modules = user.rol.esAdmin
    ? permissionCatalog.map(({ slug }) => slug)
    : Array.from(
        new Set(
          user.rol.permisos
            .map(({ permiso }) => permiso.modulo.slug)
            .filter((slug) => permissionCatalog.some((module) => module.slug === slug)),
        ),
      );
  // No es un permiso de rol: solo el dueño del sistema ve la guía del programador.
  if (await sesionDueno()) modules.push("__programador");
  return NextResponse.json({ modules, userName: [user.nombre, user.apellidos].filter(Boolean).join(" ") });
}

export const GET = withDatabaseUnavailableFallback(
      getPermissions,
      "No se pudo cargar la lista de permisos.",
);
