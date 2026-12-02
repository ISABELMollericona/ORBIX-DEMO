import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import "./globals.css";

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
        <AppShell databaseConfigured={Boolean(process.env.DATABASE_URL)}>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
