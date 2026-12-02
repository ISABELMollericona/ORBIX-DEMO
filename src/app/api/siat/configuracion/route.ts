import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";
import { encryptSiatCredential, isSiatCredentialEncrypted } from "@/lib/siat-credentials";

type Environment = 1 | 2;
type ServiceId =
  | "codigos"
  | "sincronizacion"
  | "operaciones"
  | "compra_venta"
  | "ajuste"
  | "recepcion_compras"
  | "electronica"
  | "qr";

const services: Array<{
  id: ServiceId;
  name: string;
  description: string;
  type: "wsdl" | "qr";
  required: boolean;
}> = [
  { id: "codigos", name: "Obtención de códigos", description: "CUIS, CUFD y verificación de NIT", type: "wsdl", required: true },
  { id: "sincronizacion", name: "Sincronización de datos", description: "Catálogos, actividades, leyendas y parámetros", type: "wsdl", required: true },
  { id: "operaciones", name: "Operaciones", description: "Eventos significativos y cierre de operaciones", type: "wsdl", required: true },
  { id: "compra_venta", name: "Compra-venta", description: "Recepción individual, paquetes, masiva, validación, anulación y reversión", type: "wsdl", required: true },
  { id: "ajuste", name: "Documentos de ajuste", description: "Notas de crédito y débito", type: "wsdl", required: true },
  { id: "recepcion_compras", name: "Recepción de compras", description: "Servicio opcional de compras", type: "wsdl", required: false },
  { id: "electronica", name: "Facturación electrónica", description: "Servicio opcional", type: "wsdl", required: false },
  { id: "qr", name: "Consulta QR", description: "URL base impresa en el documento fiscal", type: "qr", required: true },
];

const pilotHosts = new Set([
  "pilotosiatservicios.impuestos.gob.bo",
  "pilotosiat.impuestos.gob.bo",
]);
const pilotDefaults: Partial<Record<ServiceId, string>> = {
  codigos: "https://pilotosiatservicios.impuestos.gob.bo/v2/FacturacionCodigos?wsdl",
  sincronizacion: "https://pilotosiatservicios.impuestos.gob.bo/v2/FacturacionSincronizacion?wsdl",
  operaciones: "https://pilotosiatservicios.impuestos.gob.bo/v2/FacturacionOperaciones?wsdl",
  compra_venta: "https://pilotosiatservicios.impuestos.gob.bo/v2/ServicioFacturacionCompraVenta?wsdl",
  ajuste: "https://pilotosiatservicios.impuestos.gob.bo/v2/ServicioFacturacionDocumentoAjuste?wsdl",
  recepcion_compras: "https://pilotosiatservicios.impuestos.gob.bo/v2/ServicioRecepcionCompras?wsdl",
  electronica: "https://pilotosiatservicios.impuestos.gob.bo/v2/ServicioFacturacionElectronica?wsdl",
  qr: "https://pilotosiat.impuestos.gob.bo/consulta/QR",
};
const environments: Environment[] = [1, 2];

function isEnvironment(value: unknown): value is Environment {
  return value === 1 || value === 2;
}

function urlKey(service: ServiceId, environment: Environment) {
  return `siat_url_${service}_${environment}`;
}

function credentialKey(environment: Environment) {
  return `siat_cred_token_${environment}`;
}

function isServiceId(value: string): value is ServiceId {
  return services.some((service) => service.id === value);
}

function validateHosts(value: unknown) {
  if (typeof value !== "string" || value.length > 1000) {
    return { hosts: null, error: "La lista de hosts de Producción no es válida." };
  }
  const hosts = Array.from(new Set(value.split(/[\s,;]+/).map((host) => host.trim().toLowerCase()).filter(Boolean)));
  for (const host of hosts) {
    if (
      host.length > 253 ||
      !/^(?=.{4,253}$)([a-z0-9-]+\.)+gob\.bo$/.test(host) ||
      host.includes("piloto")
    ) {
      return { hosts: null, error: `El host «${host}» no es un dominio .gob.bo de Producción válido.` };
    }
  }
  return { hosts, error: null };
}

function validateServiceUrl(
  value: string,
  environment: Environment,
  allowedProductionHosts: Set<string>,
) {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "La URL no tiene un formato válido.";
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) {
    return "La URL debe usar HTTPS, sin credenciales embebidas ni puertos personalizados.";
  }
  if (environment === 2 && !pilotHosts.has(host)) {
    return "Pruebas/Piloto solo admite hosts oficiales de Piloto.";
  }
  if (environment === 1 && (!allowedProductionHosts.has(host) || !host.endsWith(".gob.bo"))) {
    return "Producción solo admite hosts .gob.bo registrados explícitamente.";
  }
  return null;
}

function getDiagnostic(
  environment: Environment | null,
  environmentData: Record<Environment, {
    urls: Record<ServiceId, string>;
    tokenConfigured: boolean;
    tokenEncrypted: boolean;
    fiscalCredentialsConfigured: boolean;
  }>,
) {
  if (!environment) {
    return {
      environment,
      localConfigurationComplete: false,
      integrationAvailable: false,
      missing: ["Ambiente activo"],
      message: "Defina el ambiente para revisar la configuración local. No se contacta al SIN.",
    };
  }
  const config = environmentData[environment];
  const missing = services
    .filter((service) => service.required && !config.urls[service.id])
    .map((service) => `URL de ${service.name}`);
  if (!config.tokenConfigured) missing.push("Token (API key)");
  if (config.tokenConfigured && !config.tokenEncrypted) missing.push("Token cifrado");
  if (!config.fiscalCredentialsConfigured) missing.push("Credenciales del punto de venta");
  return {
    environment,
    localConfigurationComplete: missing.length === 0,
    integrationAvailable: false,
    missing,
    message: "Diagnóstico local únicamente. La emisión y los envíos SIAT no están habilitados en ORBIX.",
  };
}

async function loadConfiguration() {
  const keys = [
    "siat_hosts_autorizados_1",
    ...environments.flatMap((environment) => [
      credentialKey(environment),
      ...services.map((service) => urlKey(service.id, environment)),
    ]),
  ];
  const [rows, siatConfig] = await Promise.all([
    prisma.configuracion.findMany({
      where: { clave: { in: keys } },
      select: { clave: true, valor: true },
    }),
    prisma.siatConfig.findFirst({
      orderBy: { id: "asc" },
      select: {
        codigoAmbiente: true,
        nit: true,
        codigoSistema: true,
        codigoModalidad: true,
        codigoSucursal: true,
        codigoPuntoVenta: true,
        cuis: true,
        cufd: true,
        codigoControl: true,
      },
    }),
  ]);
  const values = new Map(rows.map(({ clave, valor }) => [clave, valor]));
  const activeEnvironment = isEnvironment(siatConfig?.codigoAmbiente) ? siatConfig.codigoAmbiente : null;
  const productionHosts = (values.get("siat_hosts_autorizados_1") ?? "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean);

  const environmentData = Object.fromEntries(environments.map((environment) => {
    const urls = Object.fromEntries(services.map((service) => {
      const key = urlKey(service.id, environment);
      const saved = values.get(key);
      return [service.id, saved !== undefined ? saved : (environment === 2 ? pilotDefaults[service.id] ?? "" : "")];
    })) as Record<ServiceId, string>;
    const storedToken = values.get(credentialKey(environment));
    return [environment, {
      urls,
      urlSources: Object.fromEntries(services.map((service) => [
        service.id,
        values.has(urlKey(service.id, environment))
          ? "configuraciones"
          : environment === 2 && pilotDefaults[service.id]
            ? "valor por defecto de piloto"
            : "sin configurar",
      ])),
      tokenConfigured: Boolean(storedToken),
      tokenEncrypted: !storedToken || isSiatCredentialEncrypted(storedToken),
      fiscalCredentialsConfigured: Boolean(
        siatConfig?.codigoAmbiente === environment &&
        siatConfig.nit &&
        siatConfig.codigoSistema &&
        siatConfig.codigoModalidad &&
        siatConfig.codigoSucursal !== null &&
        siatConfig.codigoPuntoVenta !== null &&
        siatConfig.cuis &&
        siatConfig.cufd &&
        siatConfig.codigoControl,
      ),
    }];
  })) as Record<Environment, {
    urls: Record<ServiceId, string>;
    urlSources: Record<ServiceId, string>;
    tokenConfigured: boolean;
    tokenEncrypted: boolean;
    fiscalCredentialsConfigured: boolean;
  }>;

  return {
    activeEnvironment,
    productionHosts,
    environments: environmentData,
    services,
    diagnostic: getDiagnostic(activeEnvironment, environmentData),
  };
}

export async function GET() {
  const access = await requirePermission(["configuraciones", "siat"], "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  try {
    return NextResponse.json(await loadConfiguration());
  } catch (error) {
    console.error("No se pudo cargar la configuración avanzada SIAT.", error);
    return NextResponse.json({ error: "No se pudo cargar la configuración avanzada SIAT." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const access = await requirePermission(["configuraciones", "siat"], "EDITAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud JSON inválida." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Datos de configuración SIAT inválidos." }, { status: 400 });
  }

  const data = body as Record<string, unknown>;
  const environment = data.editingEnvironment;
  if (!isEnvironment(environment)) {
    return NextResponse.json({ error: "Selecciona un ambiente SIAT válido para editar." }, { status: 400 });
  }

  const hostsInput = data.productionHosts;
  const parsedHosts = hostsInput === undefined
    ? null
    : validateHosts(hostsInput);
  if (parsedHosts && parsedHosts.hosts === null) {
    return NextResponse.json({ error: parsedHosts.error }, { status: 400 });
  }
  const productionHostsToSave = parsedHosts?.hosts ?? null;
  const currentHosts = productionHostsToSave ?? (await prisma.configuracion.findUnique({
    where: { clave: "siat_hosts_autorizados_1" },
    select: { valor: true },
  }))?.valor.split(",").map((host) => host.trim()).filter(Boolean) ?? [];
  const allowedProductionHosts = new Set(currentHosts);

  if (data.urls !== undefined && (!data.urls || typeof data.urls !== "object" || Array.isArray(data.urls))) {
    return NextResponse.json({ error: "La lista de URLs SIAT no es válida." }, { status: 400 });
  }
  const urls = (data.urls ?? {}) as Record<string, unknown>;
  const validUrls: Array<{ key: string; value: string }> = [];
  for (const [service, rawValue] of Object.entries(urls)) {
    if (!isServiceId(service) || typeof rawValue !== "string" || rawValue.length > 500) {
      return NextResponse.json({ error: "Hay un servicio o URL SIAT no válido." }, { status: 400 });
    }
    const value = rawValue.trim();
    const validationError = validateServiceUrl(value, environment, allowedProductionHosts);
    if (validationError) {
      return NextResponse.json({ error: `${service}: ${validationError}` }, { status: 400 });
    }
    validUrls.push({ key: urlKey(service, environment), value });
  }

  const token = data.token;
  if (token !== undefined && (typeof token !== "string" || token.length > 4096)) {
    return NextResponse.json({ error: "El token SIAT no es válido." }, { status: 400 });
  }

  try {
    const tokenValue = typeof token === "string" && token.trim()
      ? encryptSiatCredential(token.trim())
      : null;
    await prisma.$transaction(async (transaction) => {
      if (productionHostsToSave !== null) {
        await transaction.configuracion.upsert({
          where: { clave: "siat_hosts_autorizados_1" },
          update: { valor: productionHostsToSave.join(","), tipo: "text", grupo: "siat_servicios" },
          create: { clave: "siat_hosts_autorizados_1", valor: productionHostsToSave.join(","), tipo: "text", grupo: "siat_servicios" },
        });
      }
      for (const item of validUrls) {
        await transaction.configuracion.upsert({
          where: { clave: item.key },
          update: { valor: item.value, tipo: "text", grupo: "siat_servicios" },
          create: { clave: item.key, valor: item.value, tipo: "text", grupo: "siat_servicios" },
        });
      }
      if (tokenValue) {
        const key = credentialKey(environment);
        await transaction.configuracion.upsert({
          where: { clave: key },
          update: { valor: tokenValue, tipo: "secret", grupo: "siat_servicios" },
          create: { clave: key, valor: tokenValue, tipo: "secret", grupo: "siat_servicios" },
        });
      }
    });
    return NextResponse.json({
      ...(await loadConfiguration()),
      message: "Configuración guardada localmente. No se contactó al SIN y la emisión SIAT sigue deshabilitada.",
    });
  } catch (error) {
    console.error("No se pudo guardar la configuración avanzada SIAT.", error);
    return NextResponse.json({ error: "No se pudo guardar la configuración avanzada SIAT." }, { status: 500 });
  }
}
