import { prisma } from "@/lib/prisma";
import type { EmpresaCarta } from "./informe-carta";

// Claves antiguas de la tabla de configuraciones (mismos alias que app/api/configuraciones).
const claves: Record<string, string[]> = {
  razon_social: ["razon_social", "empresa_nombre"],
  nombre_comercial: ["nombre_comercial", "empresa_nombre_negocio"],
  nit: ["nit", "empresa_nit"],
  direccion: ["direccion", "empresa_direccion"],
  telefono: ["telefono", "empresa_telefono"],
  municipio: ["municipio", "empresa_ciudad"],
  sucursal: ["codigo_sucursal", "siat_codigo_sucursal", "empresa_sucursal"],
  incluirLogo: ["invoice_include_logo"],
  decimales: ["invoice_decimal_places"],
  negrita: ["invoice_product_names_bold"],
};

/** Imagen guardada en configuraciones (data URI) o "" si no hay. */
async function imagen(key: string) {
  const row = await prisma.configuracion.findUnique({ where: { clave: `config-image:${key}` }, select: { valor: true } });
  return row && /^data:image\/(png|jpeg|webp);base64,/.test(row.valor) ? row.valor : "";
}

/** Datos del negocio para la cabecera de los documentos en hoja carta. Solo lectura. */
export async function datosEmpresaImpresion(): Promise<EmpresaCarta> {
  const todas = Object.values(claves).flat();
  const [filas, siat, logoFactura, logoEmpresa, fondo] = await Promise.all([
    prisma.configuracion.findMany({ where: { clave: { in: todas } }, select: { clave: true, valor: true } }),
    prisma.siatConfig.findFirst({ orderBy: { id: "asc" }, select: { nit: true, razonSocial: true, nombreEmpresa: true, municipio: true, direccion: true, telefono: true, codigoSucursal: true, codigoPuntoVenta: true } }),
    imagen("invoice_logo_path"), imagen("empresa_logo_path"), imagen("invoice_letter_background_path"),
  ]);
  const mapa = new Map(filas.map((f) => [f.clave, f.valor]));
  const leer = (campo: string) => claves[campo].map((c) => mapa.get(c)).find((v) => v !== undefined)?.trim() ?? ""; // vacío guardado = vacío
  const razonSocial = leer("razon_social") || siat?.razonSocial || siat?.nombreEmpresa || "ORBIX";
  const decimales = Number(leer("decimales"));
  const logo = logoFactura || logoEmpresa;
  return {
    nombre: razonSocial, razonSocial,
    nombreNegocio: leer("nombre_comercial"),
    nit: leer("nit") || siat?.nit || "",
    direccion: leer("direccion") || siat?.direccion || "",
    ciudad: leer("municipio") || siat?.municipio || "",
    telefono: leer("telefono") || siat?.telefono || "",
    sucursalNumero: leer("sucursal") || siat?.codigoSucursal || "0",
    decimales: Number.isInteger(decimales) && decimales >= 0 && decimales <= 4 ? decimales : 2,
    footer: "",
    puntoVenta: siat?.codigoPuntoVenta || "0",
    logo, fondoCarta: fondo,
    incluirLogo: leer("incluirLogo") !== "0" && !!logo,
    nombresNegrita: leer("negrita") === "1",
  };
}
