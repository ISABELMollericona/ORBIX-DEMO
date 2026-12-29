import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const settings = {
  razon_social: { group: "empresa", type: "text", defaultValue: "" },
  nombre_comercial: { group: "empresa", type: "text", defaultValue: "" },
  nit: { group: "empresa", type: "text", defaultValue: "" },
  direccion: { group: "empresa", type: "text", defaultValue: "" },
  telefono: { group: "empresa", type: "text", defaultValue: "" },
  municipio: { group: "empresa", type: "text", defaultValue: "" },
  codigo_sucursal: { group: "empresa", type: "number", defaultValue: "0" },
  codigo_punto_venta: { group: "empresa", type: "number", defaultValue: "0" },
  correo_facturacion: { group: "empresa", type: "text", defaultValue: "" },
  correo_pruebas_habilitado: { group: "facturacion", type: "boolean", defaultValue: "0" },
  correo_pruebas_destino: { group: "facturacion", type: "text", defaultValue: "" },
  empresa_logo_path: { group: "empresa", type: "text", defaultValue: "" },
  invoice_logo_path: { group: "empresa", type: "text", defaultValue: "" },
  invoice_include_logo: { group: "facturacion", type: "boolean", defaultValue: "1" },
  invoice_letter_background_path: { group: "facturacion", type: "text", defaultValue: "" },
  invoice_decimal_places: { group: "facturacion", type: "number", defaultValue: "2" },
  factura_descuento_por_producto: { group: "facturacion", type: "boolean", defaultValue: "0" },
  factura_mostrar_precio_compra: { group: "facturacion", type: "boolean", defaultValue: "0" },
  invoice_product_names_bold: { group: "facturacion", type: "boolean", defaultValue: "0" },
  factura_buscar_cliente_nombre: { group: "facturacion", type: "boolean", defaultValue: "0" },
  ventas_catalogo_tabla_resize: { group: "facturacion", type: "boolean", defaultValue: "0" },
  siat_tipo_cambio: { group: "moneda", type: "number", defaultValue: "1" },
  moneda_simbolo: { group: "moneda", type: "text", defaultValue: "Bs" },
  moneda_nombre: { group: "moneda", type: "text", defaultValue: "Bolivianos" },
  moneda_codigo: { group: "moneda", type: "text", defaultValue: "BOB" },
  iva_porcentaje: { group: "impuestos", type: "number", defaultValue: "13" },
  it_porcentaje: { group: "impuestos", type: "number", defaultValue: "3" },
  mostrar_impuestos_ticket: { group: "impuestos", type: "boolean", defaultValue: "1" },
  reportes_utilidad_porcentaje: { group: "impuestos", type: "number", defaultValue: "15" },
  stock_minimo_alerta: { group: "inventario", type: "number", defaultValue: "5" },
  ui_guardar_resize_columnas: { group: "interfaz", type: "boolean", defaultValue: "1" },
  vender_vencidos: { group: "ventas", type: "boolean", defaultValue: "0" },
  actividad_economica: { group: "impuestos", type: "text", defaultValue: "" },
} as const;

type SettingKey = keyof typeof settings;
const imageSettingKeys = [
  "empresa_logo_path",
  "invoice_logo_path",
  "invoice_letter_background_path",
] as const;

const requiredLabels: Partial<Record<SettingKey, string>> = {
  invoice_decimal_places: "Decimales en montos",
  siat_tipo_cambio: "Tipo de cambio Bs/USD",
  iva_porcentaje: "IVA (%)",
  it_porcentaje: "IT (%)",
  reportes_utilidad_porcentaje: "Utilidad en informes (%)",
  stock_minimo_alerta: "Stock mínimo para alerta",
  correo_facturacion: "Correo electrónico",
  correo_pruebas_destino: "Correo de pruebas",
  nit: "NIT",
  actividad_economica: "Código de actividad económica (solo números)",
};

const legacyAliases: Partial<Record<SettingKey, readonly string[]>> = {
  razon_social: ["empresa_nombre"],
  nombre_comercial: ["empresa_nombre_negocio"],
  nit: ["empresa_nit"],
  direccion: ["empresa_direccion"],
  telefono: ["empresa_telefono"],
  municipio: ["empresa_ciudad"],
  correo_facturacion: ["empresa_email"],
  codigo_sucursal: ["siat_codigo_sucursal", "empresa_sucursal"],
  codigo_punto_venta: ["siat_codigo_punto_venta"],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isSettingKey(key: string): key is SettingKey {
  return Object.prototype.hasOwnProperty.call(settings, key);
}

function isValidValue(key: SettingKey, value: unknown): value is string {
  if (typeof value !== "string" || value.trim().length > 500) return false;
  if (
    (key === "correo_facturacion" || key === "correo_pruebas_destino") &&
    value.trim() !== "" &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  ) {
    return false;
  }
  if (key === "nit" && value.trim() !== "" && !/^\d+$/.test(value.trim())) return false;
  if (key === "actividad_economica" && !/^\d{0,20}$/.test(value.trim())) return false;
  const setting = settings[key];
  if (setting.type === "boolean") return value === "0" || value === "1";
  if (setting.type !== "number") {
    if (key === "moneda_codigo") return value === "BOB" || value === "USD";
    return true;
  }

  if (value.trim() === "") return false;
  const number = Number(value);
  if (!Number.isFinite(number)) return false;
  if (key === "codigo_sucursal" || key === "codigo_punto_venta" || key === "invoice_decimal_places" || key === "stock_minimo_alerta") {
    if (!Number.isSafeInteger(number)) return false;
  }
  if (key === "codigo_sucursal" || key === "codigo_punto_venta") return number >= 0 && number <= 9999;
  if (key === "invoice_decimal_places") return number >= 0 && number <= 4;
  if (key === "siat_tipo_cambio") {
    return /^\d+(?:\.\d{1,2})?$/.test(value) && number > 0 && number <= 10000;
  }
  if (key === "iva_porcentaje" || key === "it_porcentaje" || key === "reportes_utilidad_porcentaje") {
    return /^\d+(?:\.\d{1,2})?$/.test(value) && number >= 0 && number <= 100;
  }
  return number >= 0 && number <= 100000;
}

export async function GET() {
  const access = await requirePermission("configuraciones", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  try {
    const keys = [...Object.keys(settings), ...Object.values(legacyAliases).flatMap((aliases) => aliases ?? [])];
    const [rows, siatConfig, imageRows] = await Promise.all([
      prisma.configuracion.findMany({
        where: { clave: { in: keys } },
        select: { clave: true, valor: true },
      }),
      prisma.siatConfig.findFirst({
        orderBy: { id: "asc" },
        select: {
          nit: true,
          razonSocial: true,
          nombreEmpresa: true,
          municipio: true,
          direccion: true,
          telefono: true,
          codigoSucursal: true,
          codigoPuntoVenta: true,
          actividadEconomica: true,
        },
      }),
      prisma.configuracion.findMany({
        where: { clave: { in: imageSettingKeys.map((key) => `config-image:${key}`) } },
        select: { clave: true },
      }),
    ]);
  const storedValues = new Map(rows.map(({ clave, valor }) => [clave, valor]));
  const values: Record<string, string> = Object.fromEntries(
    Object.entries(settings).map(([key, setting]) => [key, setting.defaultValue]),
  );
  const siatFallback: Partial<Record<SettingKey, string | null>> = {
    razon_social: siatConfig?.razonSocial ?? siatConfig?.nombreEmpresa,
    nit: siatConfig?.nit,
    direccion: siatConfig?.direccion,
    telefono: siatConfig?.telefono,
    municipio: siatConfig?.municipio,
    codigo_sucursal: siatConfig?.codigoSucursal,
    codigo_punto_venta: siatConfig?.codigoPuntoVenta,
    actividad_economica: siatConfig?.actividadEconomica,
  };
  for (const key of Object.keys(settings)) {
    if (!isSettingKey(key)) continue;
    if (storedValues.has(key)) {
      values[key] = storedValues.get(key) ?? "";
      continue;
    }
    const alias = legacyAliases[key]?.find((legacyKey) => storedValues.has(legacyKey));
    if (alias) {
      values[key] = storedValues.get(alias) ?? "";
      continue;
    }
    values[key] = siatFallback[key] ?? values[key];
  }
  const images = Object.fromEntries(
    imageSettingKeys.map((key) => [
      key,
      imageRows.some((row) => row.clave === `config-image:${key}`),
    ]),
  );
    return NextResponse.json({ values, images });
  } catch (error) {
    console.error("No se pudieron cargar las configuraciones.", error);
    return NextResponse.json(
      { error: "No se pudieron cargar las configuraciones." },
      { status: 500 },
    );
  }
}

export async function POST() {
  const access = await requirePermission("configuraciones", "EDITAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  try {
    await prisma.$transaction(
      // Las claves con alias antiguo (o dato tomado de SIAT) no se crean vacías: taparían ese valor.
      Object.entries(settings).filter(([key]) => !(key in legacyAliases) && key !== "actividad_economica").map(([key, setting]) =>
        prisma.configuracion.createMany({
          data: [{
            clave: key,
            valor: setting.defaultValue,
            grupo: setting.group,
            tipo: setting.type,
          }],
          skipDuplicates: true,
        }),
      ),
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("No se pudieron inicializar las configuraciones.", error);
    return NextResponse.json(
      { error: "No se pudieron inicializar las configuraciones." },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  const access = await requirePermission("configuraciones", "EDITAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud JSON inválida." }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: "Solicitud JSON inválida." }, { status: 400 });
  }

  const entries = Object.entries(body);
  if (entries.length === 0 || entries.some(([key]) => !isSettingKey(key))) {
    return NextResponse.json({ error: "La solicitud contiene configuraciones no reconocidas." }, { status: 400 });
  }
  const validEntries: Array<{ key: SettingKey; value: string }> = [];
  for (const [key, value] of entries) {
    if (!isSettingKey(key) || !isValidValue(key, value)) {
      const label = requiredLabels[key as SettingKey] ?? key.replaceAll("_", " ");
      return NextResponse.json({ error: `Revisa el valor de «${label}».` }, { status: 400 });
    }
    validEntries.push({ key, value });
  }

  try {
    // Solo se escribe lo que cambió, en un lote sin el límite de 5 s de las transacciones interactivas.
    const stored = new Map(
      (await prisma.configuracion.findMany({
        where: { clave: { in: validEntries.map(({ key }) => key) } },
        select: { clave: true, valor: true, grupo: true, tipo: true },
      })).map((row) => [row.clave, row]),
    );
    const rows = validEntries.map(({ key, value }) => ({
      clave: key,
      valor: value,
      grupo: settings[key].group,
      tipo: settings[key].type,
    }));
    const writes: Prisma.PrismaPromise<unknown>[] = [
      prisma.configuracion.createMany({
        data: rows.filter((row) => !stored.has(row.clave)),
        skipDuplicates: true,
      }),
      ...rows
        .filter((row) => {
          const current = stored.get(row.clave);
          return current && (current.valor !== row.valor || current.grupo !== row.grupo || current.tipo !== row.tipo);
        })
        .map(({ clave, ...data }) => prisma.configuracion.update({ where: { clave }, data })),
    ];

    // A SIAT solo se copia lo que cambió (vacío incluido), para no pisar lo editado en su propio formulario.
    const changed = new Map(
      validEntries
        .filter(({ key, value }) => stored.get(key)?.valor !== value)
        .map(({ key, value }) => [key, value.trim() || null]),
    );
    const siatCompanyData: Prisma.SiatConfigUpdateManyMutationInput = {};
    if (changed.has("razon_social")) siatCompanyData.razonSocial = changed.get("razon_social");
    if (changed.has("nombre_comercial")) siatCompanyData.nombreEmpresa = changed.get("nombre_comercial");
    if (changed.has("nit")) siatCompanyData.nit = changed.get("nit");
    if (changed.has("municipio")) siatCompanyData.municipio = changed.get("municipio");
    if (changed.has("direccion")) siatCompanyData.direccion = changed.get("direccion");
    if (changed.has("telefono")) siatCompanyData.telefono = changed.get("telefono");
    if (changed.has("actividad_economica")) siatCompanyData.actividadEconomica = changed.get("actividad_economica");
    if (Object.keys(siatCompanyData).length > 0) {
      writes.push(prisma.siatConfig.updateMany({ data: siatCompanyData }));
    }
    await prisma.$transaction(writes);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("No se pudieron guardar las configuraciones.", error);
    return NextResponse.json(
      { error: "No se pudieron guardar las configuraciones." },
      { status: 500 },
    );
  }
}
