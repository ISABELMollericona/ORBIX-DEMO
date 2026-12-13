type UserInput = {
  nombre: string;
  apellidos: string | null;
  ci: string;
  username: string;
  email: string;
  telefono: string | null;
  password: string;
  roleId: number;
  estado: "ACTIVO" | "INACTIVO";
};

export async function parseUserInput(
  request: Request | Record<string, unknown>,
  isNew: boolean,
): Promise<{ data: UserInput } | { error: string }> {
  let input: Record<string, unknown>;
  if (request instanceof Request) {
    try {
      const body: unknown = await request.json();
      if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Solicitud inválida." };
      input = body as Record<string, unknown>;
    } catch {
      return { error: "Solicitud inválida." };
    }
  } else {
    input = request;
  }

  const text = (key: string) => {
    const value = input[key];
    return typeof value === "string" ? value.trim() : "";
  };
  const nombre = text("nombre");
  const email = text("email").toLowerCase();
  const ci = text("ci");
  const username = (text("username") || ci || email).toLowerCase();
  const password = typeof input.password === "string" ? input.password : "";
  const roleId = input.roleId;

  if (!nombre || !email || typeof roleId !== "number" || !Number.isSafeInteger(roleId) || roleId <= 0) {
    return { error: "Complete los campos obligatorios (*)" };
  }
  if (isNew && !ci) return { error: "El Carnet de Identidad (CI) es obligatorio para nuevos usuarios" };
  if (nombre.length > 150 || ci.length > 40 || username.length > 100 || text("apellidos").length > 150 || text("telefono").length > 40) {
    return { error: "Uno o más datos del usuario son demasiado largos." };
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "El email no es válido." };
  if (password && (password.length < 8 || Buffer.byteLength(password, "utf8") > 72)) {
    return { error: "La contraseña debe tener al menos 8 caracteres." };
  }

  return {
    data: {
      nombre,
      apellidos: text("apellidos") || null,
      ci,
      username,
      email,
      telefono: text("telefono") || null,
      password,
      roleId,
      estado: input.estado === "INACTIVO" ? "INACTIVO" : "ACTIVO",
    },
  };
}
