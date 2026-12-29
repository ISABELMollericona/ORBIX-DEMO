import type { Metadata } from "next";
import { AvisoPantalla } from "@/components/aviso-pantalla";

export const metadata: Metadata = { title: "Acceso denegado" };

// A esta pantalla envía src/proxy.ts cuando el rol no puede ver la que se pidió.
export default async function SinPermisoPage({ searchParams }: { searchParams: Promise<{ de?: string }> }) {
  const { de } = await searchParams;
  return (
    <AvisoPantalla
      codigo={403}
      titulo="Acceso denegado"
      texto={de === "usuarios" ? "No tienes permiso para acceder a Usuarios y Roles." : "No tienes permiso para acceder a este módulo."}
    />
  );
}
