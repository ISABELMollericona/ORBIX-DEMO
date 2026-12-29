import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { ReviewNotes } from "@/components/review-notes";
import { FilaActiva } from "@/components/fila-activa";
import { ListaConBuscador } from "@/components/lista-con-buscador";
import { AjustarAlto } from "@/components/ajustar-alto";
import "./globals.css";
import "./responsive.css";
import "./responsive-a.css";
import "./responsive-b.css";
import "./responsive-c.css";
import "./responsive-d.css";
import "./responsive-e.css";
import "./responsive-f.css";
import "./responsive-g.css";

export const metadata: Metadata = {
  title: {
    default: "ORBIX | Gestión para supermercados",
    template: "%s | ORBIX",
  },
  description:
    "Gestión de ventas, inventario, compras y facturación para supermercados.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body className="min-h-screen">
        <AppShell>
          {children}
        </AppShell>
        <ReviewNotes />
        <FilaActiva />
        <AjustarAlto />
        <ListaConBuscador />
      </body>
    </html>
  );
}
