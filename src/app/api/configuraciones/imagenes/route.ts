import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/require-permission";

const imageKeys = [
  "empresa_logo_path",
  "invoice_logo_path",
  "invoice_letter_background_path",
] as const;
type ImageKey = (typeof imageKeys)[number];
const imageMimeTypes = ["image/png", "image/jpeg", "image/webp"] as const;
type ImageMimeType = (typeof imageMimeTypes)[number];

function isImageMimeType(value: string): value is ImageMimeType {
  return imageMimeTypes.some((mimeType) => mimeType === value);
}

function isImageKey(value: string | null): value is ImageKey {
  return value !== null && imageKeys.some((key) => key === value);
}

function isSupportedImage(bytes: Uint8Array, mimeType: string): mimeType is ImageMimeType {
  if (mimeType === "image/png") {
    return bytes.length >= 8 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  }
  if (mimeType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/webp") {
    return bytes.length >= 12 &&
      String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  }
  return false;
}

export async function GET(request: Request) {
  const access = await requirePermission("configuraciones", "VER");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const key = new URL(request.url).searchParams.get("key");
  if (!isImageKey(key)) {
    return NextResponse.json({ error: "Selecciona un tipo de imagen válido." }, { status: 400 });
  }

  const image = await prisma.configuracion.findUnique({
    where: { clave: `config-image:${key}` },
    select: { valor: true },
  });
  if (!image) return NextResponse.json({ error: "La imagen no existe." }, { status: 404 });

  const separator = image.valor.indexOf(",");
  const mimeType = image.valor.slice(0, separator).match(/^data:(image\/(?:png|jpeg|webp));base64$/)?.[1];
  if (separator < 0 || !mimeType || !isImageMimeType(mimeType)) {
    return NextResponse.json({ error: "La imagen guardada no es válida." }, { status: 500 });
  }

  return new Response(Buffer.from(image.valor.slice(separator + 1), "base64"), {
    headers: {
      "Content-Type": mimeType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(request: Request) {
  const access = await requirePermission("configuraciones", "EDITAR");
  if ("error" in access) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const formData = await request.formData();
  const key = formData.get("key");
  const file = formData.get("image");
  if (typeof key === "string" && isImageKey(key) && formData.get("remove") === "1") {
    // Se guarda con otra clave: deja de usarse pero no se pierde.
    await prisma.$transaction([
      prisma.configuracion.updateMany({
        where: { clave: `config-image:${key}` },
        data: { clave: `inactiva:config-image:${key}:${Date.now()}` },
      }),
      prisma.configuracion.updateMany({ where: { clave: key }, data: { valor: "" } }),
    ]);
    return NextResponse.json({ ok: true });
  }
  if (typeof key !== "string" || !isImageKey(key) || !(file instanceof File)) {
    return NextResponse.json({ error: "Selecciona una imagen válida." }, { status: 400 });
  }
  if (file.size === 0 || file.size > 1_500_000 || !isImageMimeType(file.type)) {
    return NextResponse.json({ error: "La imagen debe ser PNG, JPEG o WebP y no superar 1.5 MB." }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isSupportedImage(bytes, file.type)) {
    return NextResponse.json({ error: "El contenido del archivo no coincide con su formato de imagen." }, { status: 400 });
  }
  const dataUrl = `data:${file.type};base64,${Buffer.from(bytes).toString("base64")}`;
  await prisma.configuracion.upsert({
    where: { clave: `config-image:${key}` },
    update: { valor: dataUrl, grupo: "imagenes", tipo: "image" },
    create: { clave: `config-image:${key}`, valor: dataUrl, grupo: "imagenes", tipo: "image" },
  });

  return NextResponse.json({ ok: true, url: `/api/configuraciones/imagenes?key=${encodeURIComponent(key)}` });
}
