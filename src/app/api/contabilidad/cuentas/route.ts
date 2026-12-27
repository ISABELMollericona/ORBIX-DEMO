import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const accountTypes = ["ACTIVO", "PASIVO", "PATRIMONIO", "INGRESO", "GASTO", "COSTO"];
const duplicated = "El código de cuenta ya existe";

const fail = (error: string | undefined, status = 400) => NextResponse.json({ error }, { status });
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export async function GET() {
  const access = await requirePermission(["contabilidad_plancuentas", "contabilidad_librodiario", "contabilidad_libromayor"], "VER");
  if ("error" in access) return fail(access.error, access.status);
  const accounts = await prisma.planCuenta.findMany({
    orderBy: { codigo: "asc" },
    select: {
      id: true, codigo: true, nombre: true, tipo: true, naturaleza: true,
      nivel: true, idPadre: true, esDetalle: true, estado: true,
    },
  });
  return NextResponse.json({ accounts });
}

// Crea o edita (con id) una cuenta, como planCuentasGuardar de CHAVIX.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail("Solicitud inválida.");
  const id = body.id ? Number(body.id) : null;
  const access = await requirePermission("contabilidad_plancuentas", id ? "EDITAR" : "CREAR");
  if ("error" in access) return fail(access.error, access.status);

  const codigo = text(body.codigo);
  const nombre = text(body.nombre).toUpperCase();
  const tipo = text(body.tipo);
  const naturaleza = text(body.naturaleza);
  const nivel = Number(body.nivel ?? 1);
  const idPadre = body.idPadre ? Number(body.idPadre) : null;
  const estado = body.estado === "INACTIVO" ? "INACTIVO" : "ACTIVO";
  if (!codigo || !nombre) return fail("Código y Nombre son obligatorios");
  if (codigo.length > 20 || nombre.length > 255) return fail("Código o nombre demasiado largos.");
  if (!accountTypes.includes(tipo)) return fail("Tipo de cuenta inválido.");
  if (naturaleza !== "DEUDORA" && naturaleza !== "ACREEDORA") return fail("Naturaleza inválida.");
  if (!Number.isInteger(nivel) || nivel < 1 || nivel > 8) return fail("Nivel inválido.");
  if (id !== null && !Number.isSafeInteger(id)) return fail("Cuenta contable inválida.");
  if (idPadre !== null && (idPadre === id || !(await prisma.planCuenta.findFirst({ where: { id: idPadre }, select: { id: true } })))) {
    return fail("La cuenta padre no es válida.");
  }

  const current = id ? await prisma.planCuenta.findUnique({ where: { id }, select: { estado: true } }) : null;
  if (id && !current) return fail("La cuenta no existe.", 404);

  // Desactivar exige el permiso y las comprobaciones de planCuentasEliminar.
  if (id && current?.estado === "ACTIVO" && estado === "INACTIVO") {
    const stateAccess = await requirePermission("contabilidad_plancuentas", "ESTADO");
    if ("error" in stateAccess) return fail(stateAccess.error, stateAccess.status);
    if (await prisma.planCuenta.count({ where: { idPadre: id } })) {
      return fail("No se puede inactivar, tiene subcuentas asociadas", 422);
    }
    if (await prisma.detalleLibroDiario.count({ where: { idCuenta: id, activo: true } })) {
      return fail("No se puede inactivar, tiene movimientos contables", 422);
    }
  }

  const data = { codigo, nombre, tipo, naturaleza, nivel, idPadre, esDetalle: Boolean(body.esDetalle), estado };
  try {
    const account = id
      ? await prisma.planCuenta.update({ where: { id }, data, select: { id: true } })
      : await prisma.planCuenta.create({ data, select: { id: true } });
    return NextResponse.json(
      { account, message: id ? "Cuenta actualizada correctamente" : "Cuenta creada correctamente" },
      { status: id ? 200 : 201 },
    );
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail(duplicated, 422);
    throw error;
  }
}
