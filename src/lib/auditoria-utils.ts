import type { Prisma } from "@prisma/client";

// ORBIX guarda la operación de negocio en `accion` y no tiene columna `modulo`.
// CHAVIX muestra accion = CREATE|UPDATE|DELETE|RESTORE y un módulo; aquí se derivan para la vista.
const CREATE_PREFIXES = ["CREAR_"]; // en CHAVIX solo las altas explícitas usan CREATE; el resto usa el valor por defecto UPDATE
const DELETE_PREFIXES = ["ELIMINAR_", "BAJA_"];
const RESTORE_PREFIXES = ["RESTAURAR_", "REVERTIR_", "REACTIVAR_"];

export function accionBase(operacion: string) {
  const op = operacion.toUpperCase();
  if (["CREATE", "UPDATE", "DELETE", "RESTORE"].includes(op)) return op;
  if (CREATE_PREFIXES.some((p) => op.startsWith(p))) return "CREATE";
  if (DELETE_PREFIXES.some((p) => op.startsWith(p))) return "DELETE";
  if (RESTORE_PREFIXES.some((p) => op.startsWith(p))) return "RESTORE";
  return "UPDATE";
}

const MODULOS: Record<string, string> = {
  usuarios: "usuariosyroles", roles: "usuariosyroles", rol_permiso: "usuariosyroles", permisos: "usuariosyroles",
  sesiones_usuario: "usuariosyroles",
  facturas: "ventas_facturacion", notas_credito_debito: "ventas_facturacion",
  devoluciones_ventas: "ventas_devoluciones",
  cobros_ingresos: "finanzas", pagos_compras: "finanzas", flujo_caja_movimientos: "finanzas", caja_chica: "finanzas",
  conciliacion_bancaria: "finanzas", movimientos_bancarios: "finanzas",
  configuraciones: "configuraciones", producto_precios_sucursal: "inventario",
  siat_paquetes: "impuestos", homologacion_productos: "impuestos", siat_numeracion: "impuestos", siat_homologacion: "impuestos",
};

export function moduloDeTabla(tabla: string) {
  return MODULOS[tabla] ?? (tabla.startsWith("siat") || tabla.startsWith("homologacion") ? "impuestos" : tabla);
}

export function tablasDeModulo(modulo: string) {
  return Object.entries(MODULOS).filter(([, m]) => m === modulo).map(([t]) => t);
}

/** Filtros de CHAVIX (fecha_desde/fecha_hasta/accion/modulo) traducidos a Prisma. */
export function buildAuditoriaWhere(params: URLSearchParams): Prisma.AuditoriaSystemWhereInput {
  const and: Prisma.AuditoriaSystemWhereInput[] = [];
  const desde = params.get("fecha_desde");
  const hasta = params.get("fecha_hasta");
  if (desde && /^\d{4}-\d{2}-\d{2}$/.test(desde)) and.push({ createdAt: { gte: new Date(`${desde}T00:00:00-04:00`) } });
  if (hasta && /^\d{4}-\d{2}-\d{2}$/.test(hasta)) and.push({ createdAt: { lte: new Date(`${hasta}T23:59:59.999-04:00`) } });
  const accion = params.get("accion");
  if (accion) {
    const createOr = [...CREATE_PREFIXES].map((p) => ({ accion: { startsWith: p } }));
    const deleteOr = DELETE_PREFIXES.map((p) => ({ accion: { startsWith: p } }));
    const restoreOr = RESTORE_PREFIXES.map((p) => ({ accion: { startsWith: p } }));
    const literal = (v: string) => ({ accion: v });
    if (accion === "INSERT" || accion === "CREATE") and.push({ OR: [...createOr, literal("CREATE")] });
    else if (accion === "DELETE") and.push({ OR: [...deleteOr, literal("DELETE")] });
    else if (accion === "RESTORE") and.push({ OR: [...restoreOr, literal("RESTORE")] });
    else if (accion === "UPDATE") and.push({ NOT: { OR: [...createOr, ...deleteOr, ...restoreOr, literal("CREATE"), literal("DELETE"), literal("RESTORE")] } });
    else and.push({ accion });
  }
  const modulo = params.get("modulo");
  if (modulo) and.push({ tabla: { in: tablasDeModulo(modulo) } });
  return and.length ? { AND: and } : {};
}

type FilaBd = { id: number; tabla: string; accion: string; registroId: number | null; datosAntes: unknown; datosDespues: unknown; idUsuario: number | null; ip: string | null; createdAt: Date };

export const ipDePeticion = (request: Request) => request.headers.get("x-forwarded-for")?.split(",")[0]?.trim().slice(0, 100) ?? null;

export function ipDeFila(r: FilaBd) {
  const d = r.datosDespues as { ip?: unknown } | null;
  return r.ip ?? (d && typeof d.ip === "string" ? d.ip : null);
}

export function mapAuditoria(r: FilaBd, nombres: Map<number, string>) {
  return {
    id: r.id,
    fecha_accion: r.createdAt.toISOString(),
    usuario: r.idUsuario ? { name: nombres.get(r.idUsuario) ?? null } : null,
    modulo: moduloDeTabla(r.tabla),
    tabla: r.tabla,
    accion: accionBase(r.accion),
    operacion: r.accion,
    registro_id: r.registroId,
    valores_anteriores: r.datosAntes,
    valores_nuevos: r.datosDespues,
    ip_address: ipDeFila(r),
  };
}
