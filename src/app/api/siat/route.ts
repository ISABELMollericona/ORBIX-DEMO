import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { encryptSiatCredential, isSiatCredentialEncrypted } from "@/lib/siat-credentials";

const credentialFields = ["cuis", "cufd", "codigoControl", "codigoSistema"] as const;
type CredentialField = (typeof credentialFields)[number];

export async function GET() {
  const access = await requirePermission(["configuraciones", "siat"], "VER");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  const [config, homologations] = await Promise.all([
    prisma.siatConfig.findFirst({ orderBy: { id: "asc" } }),
    prisma.homologacionProducto.findMany({
      where: { activo: true },
      take: 200,
      orderBy: { updatedAt: "desc" },
      include: { producto: { select: { id: true, nombre: true, codigo: true } } },
    }),
  ]);
  return NextResponse.json({
    config: config ? {
      nit: config.nit ?? "",
      razonSocial: config.razonSocial ?? "",
      nombreEmpresa: config.nombreEmpresa ?? "",
      municipio: config.municipio ?? "",
      direccion: config.direccion ?? "",
      telefono: config.telefono ?? "",
      actividadEconomica: config.actividadEconomica ?? "",
      codigoAmbiente: config.codigoAmbiente,
      codigoModalidad: config.codigoModalidad,
      codigoSucursal: config.codigoSucursal,
      codigoPuntoVenta: config.codigoPuntoVenta,
      activo: config.activo,
      hasCuis: Boolean(config.cuis),
      hasCufd: Boolean(config.cufd),
      hasCodigoControl: Boolean(config.codigoControl),
      hasCodigoSistema: Boolean(config.codigoSistema),
      credentialsEncrypted: credentialFields.every((field) => {
        const value = config[field];
        return !value || isSiatCredentialEncrypted(value);
      }),
    } : null,
    homologations,
  });
}

export async function PUT(request: Request) {
  const access = await requirePermission(["configuraciones", "siat"], "EDITAR");
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Datos SIAT inválidos." }, { status: 400 });
  const data = body as Record<string, unknown>;
  const stringField = (key: string) => typeof data[key] === "string" ? data[key].trim() : undefined;
  const numberField = (key: string) => typeof data[key] === "number" && Number.isInteger(data[key]) ? data[key] : undefined;
  const invalid =
    (["codigoAmbiente", "codigoModalidad"].some((key) => data[key] !== undefined && data[key] !== 1 && data[key] !== 2) && "El código de ambiente y el de modalidad deben ser 1 o 2.") ||
    (["codigoSucursal", "codigoPuntoVenta"].some((key) => data[key] !== undefined && !/^\d{1,4}$/.test(stringField(key) ?? "")) && "Completa el código de sucursal y el de punto de venta (solo números).");
  if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });
  const existing = await prisma.siatConfig.findFirst({ orderBy: { id: "asc" } });
  const clearSecrets = Array.isArray(data.clearSecrets)
    ? data.clearSecrets.filter((key): key is CredentialField =>
        typeof key === "string" && credentialFields.some((field) => field === key))
    : [];
  const secretUpdates: Partial<Record<CredentialField, string | null>> = {};
  for (const field of credentialFields) {
    if (clearSecrets.includes(field)) {
      secretUpdates[field] = null;
      continue;
    }
    const submitted = stringField(field);
    if (submitted) {
      secretUpdates[field] = encryptSiatCredential(submitted);
      continue;
    }
    const existingValue = existing?.[field] ?? null;
    if (existingValue && !isSiatCredentialEncrypted(existingValue)) {
      secretUpdates[field] = encryptSiatCredential(existingValue);
    }
  }
  const saved = existing
    ? await prisma.siatConfig.update({ where: { id: existing.id }, data: {
        nit: stringField("nit"), razonSocial: stringField("razonSocial"), nombreEmpresa: stringField("nombreEmpresa"),
        municipio: stringField("municipio"), direccion: stringField("direccion"), telefono: stringField("telefono"),
        codigoAmbiente: numberField("codigoAmbiente"),
        codigoModalidad: numberField("codigoModalidad"), codigoSucursal: stringField("codigoSucursal"),
        codigoPuntoVenta: stringField("codigoPuntoVenta"),
        ...secretUpdates,
      } })
    : await prisma.siatConfig.create({ data: {
        nit: stringField("nit"), razonSocial: stringField("razonSocial"), nombreEmpresa: stringField("nombreEmpresa"),
        municipio: stringField("municipio"), direccion: stringField("direccion"), telefono: stringField("telefono"),
        actividadEconomica: (await prisma.configuracion.findUnique({ where: { clave: "actividad_economica" } }))?.valor || null,
        codigoAmbiente: numberField("codigoAmbiente") ?? 2,
        codigoModalidad: numberField("codigoModalidad") ?? 2, codigoSucursal: stringField("codigoSucursal") ?? "0",
        codigoPuntoVenta: stringField("codigoPuntoVenta") ?? "0",
        ...secretUpdates,
        usuarioId: access.userId,
      } });
  return NextResponse.json({
    config: {
      hasCuis: Boolean(saved.cuis),
      hasCufd: Boolean(saved.cufd),
      hasCodigoControl: Boolean(saved.codigoControl),
      hasCodigoSistema: Boolean(saved.codigoSistema),
      credentialsEncrypted: credentialFields.every((field) => {
        const value = saved[field];
        return !value || isSiatCredentialEncrypted(value);
      }),
    },
  });
}
