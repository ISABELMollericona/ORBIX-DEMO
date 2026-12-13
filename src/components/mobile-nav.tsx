"use client";

import Link from "next/link";
import { Banknote, LayoutDashboard, Menu, Package, ShoppingCart } from "lucide-react";

const tabs = [
  { label: "Inicio", href: "/", permission: "inicio", icon: LayoutDashboard },
  { label: "Vender", href: "/ventas", permission: "ventas_facturacion", icon: ShoppingCart },
  { label: "Productos", href: "/productos", permission: "catalogo_productos", icon: Package },
  { label: "Caja", href: "/caja", permission: "ventas_cajayarqueo", icon: Banknote },
];

/** Barra inferior del celular. AppShell solo la monta en pantallas táctiles pequeñas. */
export function MobileNav({
  pathname,
  allowedModules,
  menuOpen,
  onOpenMenu,
}: {
  pathname: string;
  allowedModules: string[] | null;
  menuOpen: boolean;
  onOpenMenu: () => void;
}) {
  // Las subpantallas también iluminan su módulo; cualquier otro módulo está dentro de «Más».
  const isCurrent = (href: string) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
  const visible = tabs.filter(({ permission }) => allowedModules?.includes(permission));
  const inMore = !visible.some(({ href }) => isCurrent(href));

  return (
    <nav className="orbix-bottom-nav" aria-label="Navegación principal">
      {visible.map(({ label, href, icon: Icon }) => (
          <Link key={href} href={href} aria-current={isCurrent(href) ? "page" : undefined}>
            <Icon size={20} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        ))}
      <button type="button" aria-expanded={menuOpen} data-active={inMore || menuOpen || undefined} onClick={onOpenMenu}>
        <Menu size={20} aria-hidden="true" />
        <span>Más</span>
      </button>
    </nav>
  );
}
