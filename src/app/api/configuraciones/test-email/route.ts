import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/require-permission";
import { sendConfigurationTestMail } from "@/lib/confirmation-mail";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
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
  if (
    !body ||
    typeof body !== "object" ||
    !("email" in body) ||
    typeof body.email !== "string" ||
    body.email.trim().length > 254 ||
    !emailPattern.test(body.email.trim())
  ) {
    return NextResponse.json({ error: "Ingresa un correo de pruebas válido." }, { status: 400 });
  }

  try {
    await sendConfigurationTestMail(body.email.trim());
    return NextResponse.json({ ok: true, message: "Correo de prueba enviado correctamente." });
  } catch (error) {
    console.error("No se pudo enviar el correo de prueba.", error);
    return NextResponse.json(
      { error: "No se pudo enviar el correo de prueba. Verifica la configuración SMTP." },
      { status: 503 },
    );
  }
}
