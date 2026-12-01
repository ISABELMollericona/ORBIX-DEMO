"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import {
  Activity,
  Archive,
  Banknote,
  BarChart3,
  BookOpenCheck,
  Boxes,
  Building2,
  ChevronDown,
  ClipboardList,
  CreditCard,
  FileCheck2,
  FileText,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Package,
  Palette,
  ReceiptText,
  Settings2,
  ShoppingBag,
  ShoppingCart,
  ShieldCheck,
  Store,
  Tags,
  Truck,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

const defaultBrandColor = "#a3182f";
const brandColorPresets = [
  { name: "Rojo ORBIX", color: "#a3182f" },
  { name: "Rojo intenso", color: "#c62828" },
  { name: "Terracota", color: "#b54832" },
  { name: "Vino", color: "#76243a" },
];

function applyBrandColor(color: string) {
  document.documentElement.style.setProperty("--orbix-brand", color);
}

const navigation = [
  {
    title: "General",
    items: [
      { label: "Resumen", href: "/", icon: LayoutDashboard },
      { label: "Configuraciones", href: "/configuraciones", icon: Settings2 },
      { label: "Sucursales", href: "/sucursales", icon: Building2 },
    ],
  },
  {
    title: "Catálogo",
    items: [
      { label: "Productos", href: "/productos", icon: Package },
      { label: "Categorías y catálogos", href: "/productos/catalogos", icon: Tags },
      { label: "Marca", href: "/marca", icon: Tags },
      { label: "Categoría", href: "/categoria", icon: Tags },
      { label: "Sub Categoría", href: "/subcategoria", icon: Tags },
      { label: "Unidad de medida", href: "/unidadmedida", icon: Boxes },
    ],
  },
  {
    title: "Operaciones",
    items: [
      { label: "Compras", href: "/compras", icon: ShoppingBag },
      { label: "Pedidos", href: "/compras/pedidos", icon: ClipboardList },
      { label: "Registro de compra", href: "/compras/registro", icon: ShoppingCart },
      { label: "Proveedores", href: "/proveedores", icon: Truck },
      { label: "Informes de compras", href: "/compras/reportes", icon: BarChart3 },
      { label: "Sugerencias de reorden", href: "/compras/sugerencias-reorden", icon: Activity },
    ],
  },
  {
    title: "Ventas",
    items: [
      { label: "Punto de venta", href: "/ventas", icon: ShoppingCart },
      { label: "Apertura de caja", href: "/caja", icon: Banknote },
      { label: "Facturas", href: "/facturas", icon: ReceiptText },
      { label: "Historial / Anulación", href: "/facturas/historial", icon: ReceiptText },
      { label: "Cotizaciones", href: "/cotizaciones", icon: FileText },
      { label: "Devoluciones", href: "/devoluciones", icon: Archive },
      { label: "Notas Crédito/Débito", href: "/ventas/notas-credito-debito", icon: ReceiptText },
      { label: "Clientes", href: "/clientes", icon: Users },
      { label: "Reportes", href: "/reportes", icon: BarChart3 },
    ],
  },
  {
    title: "Inventario",
    items: [
      { label: "Inventario", href: "/inventario", icon: Boxes },
      { label: "Alertas de Stock", href: "/inventario/alertas", icon: Activity },
      { label: "Control de Lotes", href: "/inventario/lotes", icon: Boxes },
      { label: "Ingresos", href: "/inventario/ingresos", icon: Archive },
      { label: "Salidas", href: "/inventario/salidas", icon: Package },
      { label: "Informes / Reportes", href: "/inventario/reportes", icon: BarChart3 },
      { label: "Traspasos", href: "/traspasos", icon: ClipboardList },
    ],
  },
  {
    title: "Análisis",
    items: [
      { label: "Movimientos de Inventario", href: "/analisis/movimientos", icon: Activity },
      { label: "Clasificación ABC", href: "/analisis/clasificacion-abc", icon: BarChart3 },
      { label: "Reportes Avanzados", href: "/reportes/dashboard", icon: BarChart3 },
    ],
  },
  {
    title: "Contabilidad",
    items: [
      { label: "Plan de cuentas y libro diario", href: "/finanzas/contabilidad", icon: BookOpenCheck },
      { label: "Libro Mayor", href: "/contabilidad/libro-mayor", icon: ClipboardList },
      { label: "Cobros e Ingresos", href: "/finanzas/cobros-ingresos", icon: Banknote },
      { label: "Pagos y Compras", href: "/finanzas/pagos-compras", icon: CreditCard },
      { label: "Flujo de Caja", href: "/finanzas/flujo-caja", icon: Activity },
      { label: "Caja Chica", href: "/finanzas/caja-chica", icon: Banknote },
      { label: "Conciliación Bancaria", href: "/finanzas/conciliacion-bancaria", icon: CreditCard },
    ],
  },
  {
    title: "Impuestos",
    items: [
      { label: "Panel SIAT", href: "/siat", icon: FileCheck2 },
      { label: "Emisión Masiva", href: "/siat/masiva", icon: FileCheck2 },
      { label: "Numeración de Facturas", href: "/siat/numeracion", icon: ReceiptText },
      { label: "Monitor de Envíos", href: "/siat/inspector", icon: Activity },
      { label: "Homologación Productos", href: "/siat/homologacion", icon: Package },
    ],
  },
  {
    title: "Administración",
    items: [
      { label: "Usuarios y roles", href: "/usuarios", icon: Settings2 },
      { label: "Impresoras térmicas", href: "/configuraciones/impresoras", icon: Settings2 },
      { label: "Auditoría", href: "/administracion/auditoria", icon: ClipboardList },
      { label: "Seguridad", href: "/administracion/seguridad", icon: ShieldCheck },
    ],
  },
];

export function AppShell({
  children,
  databaseConfigured,
}: {
  children: ReactNode;
  databaseConfigured: boolean;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [allowedModules, setAllowedModules] = useState<string[] | null>(null);
  const [permissionLoadError, setPermissionLoadError] = useState("");
  const [themeLoaded, setThemeLoaded] = useState(false);
  const [brandColor, setBrandColor] = useState(defaultBrandColor);
  const [draftColor, setDraftColor] = useState(defaultBrandColor);
  const [canCustomizeTheme, setCanCustomizeTheme] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [themeSaving, setThemeSaving] = useState(false);
  const [themeError, setThemeError] = useState("");
  const [themeMessage, setThemeMessage] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [openGroups, setOpenGroups] = useState<string[]>(navigation.map((group) => group.title));

  useEffect(() => {
    setSidebarCollapsed(localStorage.getItem("orbix-sidebar-collapsed") === "1");
  }, []);

  useEffect(() => {
    const activeGroups = navigation
      .filter((group) =>
        group.items.some(({ href }) =>
          href === "/"
            ? pathname === "/"
            : pathname.startsWith(href),
        ),
      )
      .map((group) => group.title);

    if (activeGroups.length > 0) {
      setOpenGroups((current) => [
        ...new Set([...current, ...activeGroups]),
      ]);
    }
  }, [pathname]);

  function toggleSidebar() {
    setSidebarCollapsed((current) => {
      const next = !current;
      localStorage.setItem("orbix-sidebar-collapsed", next ? "1" : "0");
      return next;
    });
  }

  function toggleGroup(title: string) {
    setOpenGroups((current) =>
      current.includes(title)
        ? current.filter((item) => item !== title)
        : [...current, title],
    );
  }

  useEffect(() => {
    if (pathname === "/login" || pathname === "/setup") return;
    let active = true;
    void fetch("/api/auth/permissions", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as { modules?: string[] };
        if (!response.ok) throw new Error("No se pudieron cargar los permisos.");
        if (active) {
          setAllowedModules(result.modules ?? []);
          setPermissionLoadError("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setAllowedModules([]);
          setPermissionLoadError(
            error instanceof Error ? error.message : "Error al cargar permisos.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  useEffect(() => {
    if (pathname === "/login" || pathname === "/setup" || themeLoaded) return;
    let active = true;
    void fetch("/api/settings/appearance", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as {
          primaryColor?: string;
          canCustomize?: boolean;
          error?: string;
        };
        if (!response.ok) {
          throw new Error(result.error || "No se pudo cargar la apariencia del sistema.");
        }
        if (!result.primaryColor || !/^#[0-9a-f]{6}$/i.test(result.primaryColor)) {
          throw new Error("El color de marca recibido no es válido.");
        }
        if (active) {
          setBrandColor(result.primaryColor);
          setDraftColor(result.primaryColor);
          setCanCustomizeTheme(result.canCustomize === true);
          applyBrandColor(result.primaryColor);
          setThemeError("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setThemeError(
            error instanceof Error ? error.message : "No se pudo cargar la apariencia del sistema.",
          );
          console.error("No se pudo cargar la apariencia de ORBIX.", error);
        }
      })
      .finally(() => {
        if (active) setThemeLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [pathname, themeLoaded]);

  function previewBrandColor(color: string) {
    setDraftColor(color);
    applyBrandColor(color);
    setThemeError("");
    setThemeMessage("");
  }

  function cancelBrandColor() {
    setDraftColor(brandColor);
    applyBrandColor(brandColor);
    setThemeError("");
    setThemeMessage("");
    setThemeOpen(false);
  }

  async function saveBrandColor() {
    setThemeSaving(true);
    setThemeError("");
    setThemeMessage("");
    try {
      const response = await fetch("/api/settings/appearance", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ primaryColor: draftColor }),
      });
      const result = (await response.json()) as { primaryColor?: string; error?: string };
      if (!response.ok) {
        throw new Error(result.error || "No se pudo guardar el color de marca.");
      }
      if (!result.primaryColor || !/^#[0-9a-f]{6}$/i.test(result.primaryColor)) {
        throw new Error("El color guardado recibido no es válido.");
      }
      setBrandColor(result.primaryColor);
      setDraftColor(result.primaryColor);
      applyBrandColor(result.primaryColor);
      setThemeMessage("Color guardado para todo ORBIX.");
    } catch (error) {
      setThemeError(
        error instanceof Error ? error.message : "No se pudo guardar el color de marca.",
      );
    } finally {
      setThemeSaving(false);
    }
  }

  if (pathname === "/login" || pathname === "/setup") return children;

  return (
    <div className="min-h-screen">
      {mobileOpen && (
        <button
          aria-label="Cerrar menú"
          className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-slate-800 bg-slate-950 transition-[width,transform] duration-200 lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        } ${sidebarCollapsed ? "w-[264px] lg:w-[76px]" : "w-[264px]"}`}
      >
        <div className={`flex h-[76px] items-center justify-between border-b border-slate-800 ${sidebarCollapsed ? "px-3" : "px-5"}`}>
          <Link
            href="/"
            className={`flex h-10 min-w-0 items-center rounded-lg bg-[var(--orbix-brand)] ${sidebarCollapsed ? "justify-center px-2" : "flex-1 px-3"}`}
            onClick={() => setMobileOpen(false)}
            title={sidebarCollapsed ? "ORBIX" : undefined}
          >
            <span className="grid h-full w-full place-items-center">
              <Image
                src="/orbix-logo.png"
                alt="ORBIX"
                width={772}
                height={253}
                className={sidebarCollapsed ? "h-8 w-8 object-contain" : "sidebar-logo"}
              />
            </span>
          </Link>
          <button
            aria-label="Cerrar navegación"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            onClick={() => setMobileOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <nav className={`flex-1 space-y-4 overflow-y-auto py-5 ${sidebarCollapsed ? "px-2" : "px-3"}`}>
          {permissionLoadError && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {permissionLoadError}
            </p>
          )}
          {themeError && !themeOpen && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {themeError}
            </p>
          )}
          {navigation.map((group) => (
            <section key={group.title}>
              {!sidebarCollapsed && (
                <button
                  type="button"
                  className="flex w-full items-center justify-between px-3 pb-2 text-left text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500 hover:text-slate-300"
                  aria-expanded={openGroups.includes(group.title)}
                  onClick={() => toggleGroup(group.title)}
                >
                  {group.title}
                  <ChevronDown
                    size={14}
                    className={`transition-transform ${openGroups.includes(group.title) ? "rotate-0" : "-rotate-90"}`}
                  />
                </button>
              )}
              <div className={`space-y-1 ${!sidebarCollapsed && !openGroups.includes(group.title) ? "hidden" : ""}`}>
                {group.items
                  .filter(({ href }) =>
                      allowedModules?.includes(
                        href === "/"
                          ? "dashboard"
                          : href === "/caja"
                            ? "caja"
                          : href === "/configuraciones"
                            ? "configuraciones"
                          : href === "/productos" || href === "/productos/catalogos"
                            ? "productos"
                          : href === "/marca" || href === "/categoria" || href === "/subcategoria" || href === "/unidadmedida"
                            ? "catalogo_productos"
                          : href === "/compras" || href.startsWith("/compras/")
                            ? "compras"
                          : href === "/inventario" || href.startsWith("/inventario/")
                            ? "inventario"
                          : href === "/analisis" || href.startsWith("/analisis/")
                            ? "reportes_inventario"
                          : href === "/contabilidad" || href.startsWith("/contabilidad/")
                            ? "finanzas"
                          : href === "/finanzas" || href.startsWith("/finanzas/")
                            ? "finanzas"
                          : href === "/siat" || href.startsWith("/siat/")
                            ? "siat"
                          : href === "/administracion" || href.startsWith("/administracion/")
                            ? "usuarios"
                          : href.slice(1),
                      ),
                  )
                  .map(({ label, href, icon: Icon }) => {
                    const active =
                        href === "/"
                          ? pathname === "/"
                          : href === "/productos"
                            ? pathname === href
                            : href === "/finanzas"
                              ? pathname === href
                              : pathname.startsWith(href);
                    return (
                      <Link
                        key={href}
                        href={href}
                        onClick={() => setMobileOpen(false)}
                        aria-current={active ? "page" : undefined}
                        title={sidebarCollapsed ? label : undefined}
                        className={`flex h-10 items-center rounded-lg text-[13px] font-medium transition ${
                          active
                            ? "bg-[var(--orbix-brand)] text-white shadow-sm"
                            : "text-slate-300 hover:bg-slate-800 hover:text-white"
                        } ${sidebarCollapsed ? "justify-center px-2" : "gap-3 px-3"}`}
                      >
                        <Icon size={17} strokeWidth={active ? 2.2 : 1.8} />
                        {!sidebarCollapsed && label}
                      </Link>
                    );
                  })}
              </div>
            </section>
          ))}
        </nav>

        <div className="border-t border-slate-800 p-3">
          <button
            type="button"
            aria-label={sidebarCollapsed ? "Expandir navegación" : "Contraer navegación"}
            title={sidebarCollapsed ? "Expandir navegación" : "Contraer navegación"}
            className="mb-2 hidden w-full items-center justify-center rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white lg:flex"
            onClick={toggleSidebar}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          <div className={`flex items-center rounded-xl border border-slate-800 bg-slate-900 ${sidebarCollapsed ? "justify-center p-2" : "gap-3 p-3"}`}>
            <span
              className={`size-2 shrink-0 rounded-full ${
                databaseConfigured ? "bg-green-500" : "bg-amber-500"
              }`}
            />
            {!sidebarCollapsed && (
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-slate-200">
                  PostgreSQL · Neon
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-slate-400">
                  {databaseConfigured ? "Variable configurada" : "Configuración pendiente"}
                </span>
              </span>
            )}
            {!sidebarCollapsed && <Activity size={15} className="ml-auto shrink-0 text-slate-500" />}
          </div>
          {!sidebarCollapsed && (
            <p className="mt-3 px-1 text-[10px] leading-4 text-slate-500">
              ORBIX · Sistema de supermercados
            </p>
          )}
        </div>
      </aside>

      <div className={`min-h-screen transition-[padding] duration-200 ${sidebarCollapsed ? "lg:pl-[76px]" : "lg:pl-[264px]"}`}>
        <header className="orbix-app-header sticky top-0 z-20 flex h-[76px] items-center justify-between border-b px-4 backdrop-blur sm:px-7">
          <div className="flex items-center gap-3">
            <button
              aria-label="Abrir menú"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={20} />
            </button>
            <button
              aria-label={sidebarCollapsed ? "Expandir menú lateral" : "Contraer menú lateral"}
              title={sidebarCollapsed ? "Expandir menú lateral" : "Contraer menú lateral"}
              className="hidden rounded-lg p-2 text-white/80 hover:bg-white/10 hover:text-white lg:inline-flex"
              onClick={toggleSidebar}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
            </button>
            <div className="hidden items-center gap-2 text-xs text-slate-400 sm:flex">
              <Store size={15} />
              <span>Operaciones</span>
              <ChevronDown size={13} />
              <span className="font-medium text-slate-700">
                {pathname === "/" ? "Resumen" : "ORBIX"}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <LogoutButton />
            {canCustomizeTheme && (
              <div className="brand-theme-control">
                <button
                  type="button"
                  className="brand-theme-trigger"
                  aria-label="Personalizar color de ORBIX"
                  title="Personalizar apariencia"
                  aria-expanded={themeOpen}
                  onClick={() => {
                    if (!themeOpen) {
                      setDraftColor(brandColor);
                      setThemeError("");
                      setThemeMessage("");
                    }
                    setThemeOpen(!themeOpen);
                  }}
                >
                  <Palette size={16} />
                  <span>Apariencia</span>
                  <i style={{ backgroundColor: brandColor }} />
                </button>
                {themeOpen && (
                  <section className="brand-theme-popover" aria-label="Personalizar tema">
                    <div className="brand-theme-heading">
                      <strong>Color principal</strong>
                      <span>Se aplica a todo el sistema</span>
                    </div>
                    <div className="brand-theme-presets" aria-label="Colores predefinidos">
                      {brandColorPresets.map((preset) => (
                        <button
                          key={preset.color}
                          type="button"
                          className={`brand-theme-swatch${draftColor === preset.color ? " selected" : ""}`}
                          style={{ backgroundColor: preset.color }}
                          aria-label={preset.name}
                          aria-pressed={draftColor === preset.color}
                          onClick={() => previewBrandColor(preset.color)}
                        />
                      ))}
                      <label className="brand-theme-custom" title="Elegir otro color">
                        <input
                          type="color"
                          value={draftColor}
                          aria-label="Elegir un color personalizado"
                          onChange={(event) => previewBrandColor(event.target.value)}
                        />
                        <span>+</span>
                      </label>
                    </div>
                    {themeError && <p role="alert" className="brand-theme-error">{themeError}</p>}
                    {themeMessage && <p role="status" className="brand-theme-message">{themeMessage}</p>}
                    <div className="brand-theme-actions">
                      <button type="button" onClick={cancelBrandColor}>Cancelar</button>
                      <button type="button" disabled={themeSaving} onClick={() => void saveBrandColor()}>
                        {themeSaving ? "Guardando…" : "Guardar"}
                      </button>
                    </div>
                  </section>
                )}
              </div>
            )}
            <span className="hidden rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-amber-800 sm:inline-flex">
              Migración en curso
            </span>
            <span className="grid size-9 place-items-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-800">
              OX
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-7 sm:py-9">
          {children}
        </main>
      </div>
    </div>
  );
}
