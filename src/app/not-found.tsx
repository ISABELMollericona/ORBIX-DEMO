import type { Metadata } from "next";
import { AvisoPantalla } from "@/components/aviso-pantalla";

export const metadata: Metadata = { title: "Página no encontrada" };

export default function NotFound() {
  return <AvisoPantalla codigo={404} titulo="Página no encontrada" texto="La página que buscas no existe o fue movida." />;
}
