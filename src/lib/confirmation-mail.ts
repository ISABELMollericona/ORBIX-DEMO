import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/prisma";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function createTransporter() {
  const host = process.env.MAIL_HOST?.trim();
  if (!host) throw new Error("SMTP no está configurado.");

  const port = Number(process.env.MAIL_PORT || 587);
  if (!Number.isSafeInteger(port) || port <= 0) throw new Error("El puerto SMTP no es válido.");

  const secure = (process.env.MAIL_SECURE || "false").toLowerCase() === "true";
  const auth =
    process.env.MAIL_USER && process.env.MAIL_PASSWORD
      ? { user: process.env.MAIL_USER, pass: process.env.MAIL_PASSWORD }
      : undefined;
  return nodemailer.createTransport({ host, port, secure, auth });
}

function isEmail(value: string | null | undefined): value is string {
  return typeof value === "string" && emailPattern.test(value.trim());
}

async function getConfirmationRecipient(originalRecipient: string) {
  const settings = await prisma.configuracion.findMany({
    where: {
      clave: {
        in: [
          "correo_pruebas_habilitado",
          "correo_pruebas_destino",
          "correo_facturacion",
          "empresa_email",
          "sitio_email",
        ],
      },
    },
    select: { clave: true, valor: true },
  });
  const values = new Map(settings.map(({ clave, valor }) => [clave, valor]));
  if (values.get("correo_pruebas_habilitado") !== "1") return originalRecipient;

  const destination = [
    values.get("correo_pruebas_destino"),
    values.get("correo_facturacion"),
    values.get("empresa_email"),
    values.get("sitio_email"),
    originalRecipient,
  ].find(isEmail);
  if (!destination) throw new Error("No hay un correo válido para el modo de pruebas.");
  return destination.trim();
}

export function confirmationCodeHash(code: string, key: string) {
  return crypto.createHmac("sha256", key).update(code).digest("hex");
}

export function generateConfirmationCode() {
  return crypto.randomInt(100000, 1000000).toString();
}

export async function sendConfirmationMail(params: {
  to: string;
  subject: string;
  body: string;
  code: string;
}) {
  const originalRecipient = params.to.trim();
  const to = await getConfirmationRecipient(originalRecipient);
  const subject = to === originalRecipient ? params.subject : `[${originalRecipient}] ${params.subject}`;
  await createTransporter().sendMail({
    from: process.env.MAIL_FROM || "ORBIX <noreply@orbix.local>",
    to,
    subject,
    text: `${params.body}\n\nCódigo de confirmación: ${params.code}\nCaduca en 10 minutos.`,
  });
}

export async function sendConfigurationTestMail(to: string) {
  await createTransporter().sendMail({
    from: process.env.MAIL_FROM || "ORBIX <noreply@orbix.local>",
    to,
    subject: "Correo de prueba — ORBIX",
    text: "Este es un correo de prueba enviado desde Configuraciones. Si lo recibiste, las credenciales SMTP funcionan correctamente.",
  });
}

export async function sendDocumentMail(params: { to: string; subject: string; text: string }) {
  const originalRecipient = params.to.trim();
  const to = await getConfirmationRecipient(originalRecipient);
  const subject = to === originalRecipient ? params.subject : `[${originalRecipient}] ${params.subject}`;
  await createTransporter().sendMail({
    from: process.env.MAIL_FROM || "ORBIX <noreply@orbix.local>",
    to,
    subject,
    text: params.text,
  });
}
