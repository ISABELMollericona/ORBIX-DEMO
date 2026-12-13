import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/current-user";
import { columnResizeKeys } from "@/lib/column-resize";

// Anchos de columna guardados en el servidor (como /api/column-resize de CHAVIX).
// Van en la tabla de configuraciones: no requiere tabla ni migración nuevas.
const storageKey = (key: string) => `ui_column_resize:${key}`;

type Context = { params: Promise<{ key: string }> };
type Column = { k: string; w: number };

function isColumn(value: unknown): value is Column {
  const column = value as Partial<Column> | null;
  return !!column && typeof column.k === "string" && column.k.length > 0 && column.k.length <= 200 &&
    typeof column.w === "number" && Number.isFinite(column.w) && column.w >= 48 && column.w <= 800;
}

async function validate(context: Context) {
  if (!(await getCurrentUserId())) return { error: NextResponse.json({ ok: false, error: "No autorizado." }, { status: 401 }) };
  const { key } = await context.params;
  if (!columnResizeKeys.includes(key)) return { error: NextResponse.json({ ok: false, error: "Tabla no válida." }, { status: 404 }) };
  return { key };
}

export async function GET(_request: Request, context: Context) {
  const check = await validate(context);
  if ("error" in check) return check.error;
  const row = await prisma.configuracion.findUnique({ where: { clave: storageKey(check.key) }, select: { valor: true } });
  let data: Column[] = [];
  try {
    const parsed: unknown = JSON.parse(row?.valor ?? "[]");
    if (Array.isArray(parsed)) data = parsed.filter(isColumn);
  } catch {
    // Un valor dañado se trata como "sin anchos guardados".
  }
  return NextResponse.json({ ok: true, data });
}

export async function POST(request: Request, context: Context) {
  const check = await validate(context);
  if ("error" in check) return check.error;
  const body = (await request.json().catch(() => null)) as { columnas?: unknown } | null;
  const columns = Array.isArray(body?.columnas) ? body.columnas.filter(isColumn).slice(0, 100) : [];
  if (columns.length === 0) return NextResponse.json({ ok: false, error: "Payload vacío" }, { status: 422 });
  const clave = storageKey(check.key);
  const valor = JSON.stringify(columns.map(({ k, w }) => ({ k, w: Math.round(w) })));
  await prisma.configuracion.upsert({
    where: { clave },
    update: { valor },
    create: { clave, valor, grupo: "interfaz_columnas", tipo: "json" },
  });
  return NextResponse.json({ ok: true });
}
