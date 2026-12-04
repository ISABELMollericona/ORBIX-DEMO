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
  ChevronDown,
  ClipboardList,
  Copy,
  CreditCard,
  FileCheck2,
  FileText,
  LayoutDashboard,
  Minus,
  Package,
  ReceiptText,
  Settings2,
  ShoppingBag,
  ShoppingCart,
  ShieldCheck,
  Square,
  Tags,
  Truck,
  Users,
  X,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type ReactNode,
} from "react";
import { focusGridCell, moveGridFocus } from "@/lib/grid-navigation";
import { defaultBrandColor, isOrbixBrandColor } from "@/lib/brand-color";

function applyBrandColor(color: string) {
  document.documentElement.style.setProperty(
    "--orbix-brand",
    isOrbixBrandColor(color) ? color : defaultBrandColor,
  );
}

const navigation = [
  {
    title: "Principal",
    items: [
      { label: "Inicio", href: "/", icon: LayoutDashboard },
      { label: "Usuarios y Roles", href: "/usuarios", icon: Users },
      { label: "Configuraciones", href: "/configuraciones", icon: Settings2 },
    ],
  },
  {
    title: "Catálogo",
    items: [
      { label: "Productos", href: "/productos", icon: Package },
      { label: "Marca", href: "/productos/catalogos?tab=marca", icon: Tags },
      { label: "Categoría", href: "/productos/catalogos?tab=categoria", icon: Tags },
      { label: "Sub Categoría", href: "/productos/catalogos?tab=subcategoria", icon: Tags },
      { label: "Unidades de medida", href: "/productos/catalogos?tab=unidad", icon: Boxes },
    ],
  },
  {
    title: "Operaciones",
    items: [
      { label: "Compras", href: "/compras", icon: ShoppingBag },
      { label: "Panel de compras", href: "/compras/panel", icon: BarChart3 },
      { label: "Pedidos", href: "/compras/pedidos", icon: ClipboardList },
      { label: "Compra", href: "/compras/registro", icon: ShoppingCart },
      { label: "Proveedores", href: "/proveedores", icon: Truck },
      { label: "Informes", href: "/compras/reportes", icon: BarChart3 },
      { label: "Sugerencias de reorden", href: "/compras/sugerencias-reorden", icon: Activity },
    ],
  },
  {
    title: "Ventas",
    items: [
      { label: "Facturación", href: "/ventas", icon: ShoppingCart },
      { label: "Panel de ventas", href: "/ventas/panel", icon: BarChart3 },
      { label: "Caja y Arqueo", href: "/caja", icon: Banknote },
      { label: "Historial / Anulación", href: "/facturas/historial", icon: ReceiptText },
      { label: "Cotización", href: "/cotizaciones", icon: FileText },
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
      { label: "Panel de inventario", href: "/inventario/panel", icon: BarChart3 },
      { label: "Alertas de Stock", href: "/inventario/alertas", icon: Activity },
      { label: "Control de Lotes", href: "/inventario/lotes", icon: Boxes },
      { label: "Ingresos", href: "/inventario/ingresos", icon: Archive },
      { label: "Salidas", href: "/inventario/salidas", icon: Package },
      { label: "Informes/Reportes", href: "/inventario/reportes", icon: BarChart3 },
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
      { label: "Plan de Cuentas", href: "/finanzas/contabilidad#plan-cuentas", icon: BookOpenCheck },
      { label: "Libro Diario", href: "/finanzas/contabilidad#libro-diario", icon: BookOpenCheck },
      { label: "Libro Mayor", href: "/contabilidad/libro-mayor", icon: ClipboardList },
    ],
  },
  {
    title: "Finanzas",
    items: [
      { label: "Panel de finanzas", href: "/finanzas/panel", icon: BarChart3 },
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
      { label: "Emisión Masiva", href: "/siat/masiva", icon: FileCheck2 },
      { label: "Numeración de Facturas", href: "/siat/numeracion", icon: ReceiptText },
      { label: "Monitor de Envíos", href: "/siat/inspector", icon: Activity },
      { label: "Homologación Productos", href: "/siat/homologacion", icon: Package },
    ],
  },
  {
    title: "Administración",
    items: [
      { label: "Panel de administración", href: "/administracion", icon: LayoutDashboard },
      { label: "Auditoría", href: "/administracion/auditoria", icon: ClipboardList },
      { label: "Seguridad", href: "/administracion/seguridad", icon: ShieldCheck },
    ],
  },
];

function subscribeToSidebar(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener("orbix:sidebar-collapsed", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("orbix:sidebar-collapsed", onChange);
  };
}

function getSidebarSnapshot() {
  return sessionStorage.getItem("orbix-sidebar-collapsed") === "1";
}

type OrbixWindowApi = {
  minimize: () => void;
  maximize: () => void;
  close: () => void;
};

type BranchContext = {
  branches: { id: number; nombre: string }[];
  selectedBranchId: number | null;
};

function getWindowControlsSnapshot() {
  return typeof window !== "undefined" &&
    Boolean((window as Window & { electronAPI?: OrbixWindowApi }).electronAPI);
}

function subscribeToNothing() {
  return () => {};
}

export function AppShell({
  children,
  databaseConfigured,
}: {
  children: ReactNode;
  databaseConfigured: boolean;
}) {
  const pathname = usePathname();
  const [search, setSearch] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const sidebarCollapsed = useSyncExternalStore(subscribeToSidebar, getSidebarSnapshot, () => false);
  const [allowedModules, setAllowedModules] = useState<string[] | null>(null);
  const [permissionLoadError, setPermissionLoadError] = useState("");
  const [branchContext, setBranchContext] = useState<BranchContext | null>(null);
  const [branchContextError, setBranchContextError] = useState("");
  const [themeLoaded, setThemeLoaded] = useState(false);
  const [themeError, setThemeError] = useState("");
  const [windowMaximized, setWindowMaximized] = useState(false);
  const searchParams = new URLSearchParams(search);
  const windowControlsAvailable = useSyncExternalStore(
    subscribeToNothing,
    getWindowControlsSnapshot,
    () => false,
  );
  const activeGroups = navigation
    .filter((group) =>
      group.items.some(({ href }) =>
        href.split("#", 1)[0] === "/"
          ? pathname === "/"
          : pathname.startsWith(href.split("#", 1)[0]),
      ),
    )
    .map((group) => group.title);
  const currentModule = navigation
    .flatMap((group) => group.items)
    .filter(({ href }) => {
      const [route, query] = href.split("?");
      const path = route.split("#", 1)[0];
      const tab = query?.startsWith("tab=") ? query.slice(4) : null;
      const pathMatches = path === "/"
        ? pathname === "/"
        : pathname === path || pathname.startsWith(`${path}/`);
      return pathMatches && (!tab || searchParams.get("tab") === tab);
    })
    .sort((first, second) => {
      const firstPath = first.href.split(/[?#]/, 1)[0];
      const secondPath = second.href.split(/[?#]/, 1)[0];
      return secondPath.length - firstPath.length;
    })[0]?.label ?? "Sistema";
  const [openGroupsState, setOpenGroupsState] = useState({
    pathname: "",
    groups: navigation.map((group) => group.title),
  });
  const sidebarIsCollapsed = sidebarCollapsed && !mobileOpen;
  const openGroups = openGroupsState.pathname === pathname
    ? openGroupsState.groups
    : [...new Set([...openGroupsState.groups, ...activeGroups])];
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    function syncSearch() {
      setSearch(window.location.search);
    }
    syncSearch();
    window.addEventListener("popstate", syncSearch);
    return () => window.removeEventListener("popstate", syncSearch);
  }, [pathname]);

  useEffect(() => {
    const fontSizes = {
      pequeno: "14px",
      normal: "16px",
      grande: "18px",
      "muy-grande": "20px",
    };
    function applySavedFontSize() {
      const savedFontSize = localStorage.getItem("orbix-font-size");
      if (
        savedFontSize === "pequeno" ||
        savedFontSize === "normal" ||
        savedFontSize === "grande" ||
        savedFontSize === "muy-grande"
      ) {
        document.documentElement.style.fontSize = fontSizes[savedFontSize];
      }
    }
    applySavedFontSize();
    window.addEventListener("orbix:font-size", applySavedFontSize);
    return () => window.removeEventListener("orbix:font-size", applySavedFontSize);
  }, []);

  useEffect(() => {
    function handleBrandColor(event: Event) {
      const color = (event as CustomEvent<string>).detail;
      if (typeof color !== "string" || !isOrbixBrandColor(color)) return;
      applyBrandColor(color);
      setThemeError("");
    }
    window.addEventListener("orbix:brand-color", handleBrandColor);
    return () => window.removeEventListener("orbix:brand-color", handleBrandColor);
  }, []);

  function toggleSidebar() {
    const next = !sidebarCollapsed;
    sessionStorage.setItem("orbix-sidebar-collapsed", next ? "1" : "0");
    window.dispatchEvent(new Event("orbix:sidebar-collapsed"));
  }

  function openMobileMenu() {
    setOpenGroupsState({ pathname, groups: activeGroups });
    setMobileOpen(true);
  }

  function toggleNavigation() {
    if (window.matchMedia("(max-width: 1023px)").matches) {
      if (mobileOpen) {
        setMobileOpen(false);
      } else {
        openMobileMenu();
      }
    } else {
      toggleSidebar();
    }
  }

  function toggleGroup(title: string) {
    setOpenGroupsState((current) => {
      const currentGroups = current.pathname === pathname
        ? current.groups
        : [...new Set([...current.groups, ...activeGroups])];
      return {
        pathname,
        groups: currentGroups.includes(title)
          ? currentGroups.filter((item) => item !== title)
          : [...currentGroups, title],
      };
    });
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
    if (pathname === "/login" || pathname === "/setup") return;
    let active = true;
    void fetch("/api/sucursales/context", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as {
          branches?: { id: number; nombre: string }[];
          selectedBranchId?: number | null;
          error?: string;
        };
        if (!response.ok) throw new Error(result.error || "No se pudieron cargar las sucursales.");
        if (
          !Array.isArray(result.branches) ||
          !result.branches.every((branch) =>
            branch && Number.isSafeInteger(branch.id) && typeof branch.nombre === "string",
          ) ||
          (result.selectedBranchId !== null &&
            (!Number.isSafeInteger(result.selectedBranchId) || result.selectedBranchId === undefined))
        ) {
          throw new Error("La respuesta de sucursales no es válida.");
        }
        if (active) {
          setBranchContext({
            branches: result.branches,
            selectedBranchId: result.selectedBranchId,
          });
          setBranchContextError("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setBranchContext(null);
          setBranchContextError(
            error instanceof Error ? error.message : "No se pudieron cargar las sucursales.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  useEffect(() => {
    const main = mainRef.current;
    if (!main || pathname === "/login" || pathname === "/setup") return;

    function handleClick(event: MouseEvent) {
      const root = mainRef.current;
      if (root) focusGridCell(event.target, root);
    }

    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target;
      const root = mainRef.current;
      if (!root || !(target instanceof HTMLTableCellElement) || !root.contains(target)) return;
      if (moveGridFocus(target, event.key)) {
        event.preventDefault();
        event.stopPropagation();
      }
    }

    main.addEventListener("click", handleClick);
    main.addEventListener("keydown", handleKeyDown, true);
    return () => {
      main.removeEventListener("click", handleClick);
      main.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [pathname]);

  useEffect(() => {
    if (pathname === "/login" || pathname === "/setup" || themeLoaded) return;
    let active = true;
    void fetch("/api/settings/appearance", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as {
          primaryColor?: string;
          error?: string;
        };
        if (!response.ok) {
          throw new Error(result.error || "No se pudo cargar la apariencia del sistema.");
        }
        if (!result.primaryColor || !isOrbixBrandColor(result.primaryColor)) {
          throw new Error("El color de marca recibido no es válido.");
        }
        if (active) {
          applyBrandColor(result.primaryColor);
          setThemeError("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setThemeError(
            error instanceof Error ? error.message : "No se pudo cargar la apariencia del sistema.",
          );
        }
      })
      .finally(() => {
        if (active) setThemeLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [pathname, themeLoaded]);

  function getElectronWindowApi() {
    return (window as Window & { electronAPI?: OrbixWindowApi }).electronAPI;
  }

  function minimizeWindow() {
    getElectronWindowApi()?.minimize();
  }

  function toggleWindowMaximized() {
    getElectronWindowApi()?.maximize();
    setWindowMaximized((current) => !current);
  }

  function closeWindow() {
    getElectronWindowApi()?.close();
  }

  async function changeBranch(event: ChangeEvent<HTMLSelectElement>) {
    const branchId = Number(event.target.value);
    if (!Number.isSafeInteger(branchId) || branchId <= 0) {
      setBranchContextError("Selecciona una sucursal válida.");
      return;
    }

    try {
      const response = await fetch("/api/sucursales/context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branchId }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo cambiar la sucursal.");
      window.location.reload();
    } catch (error) {
      setBranchContextError(
        error instanceof Error ? error.message : "No se pudo cambiar la sucursal.",
      );
    }
  }

  if (pathname === "/login" || pathname === "/setup") return children;

  return (
    <div className="min-h-screen">
      {mobileOpen && (
        <button
          aria-label="Cerrar menú"
          className="orbix-mobile-scrim fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        className={`orbix-sidebar fixed inset-y-0 left-0 z-40 flex flex-col border-r border-slate-800 bg-slate-950 transition-[width,transform] duration-200 lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        } ${sidebarIsCollapsed ? "w-[264px] lg:w-[76px]" : "w-[264px]"}`}
      >
        <div className={`flex h-[52px] items-center justify-between border-b border-slate-800 ${sidebarIsCollapsed ? "px-3" : "px-5"}`}>
          <button
            type="button"
            className={`flex h-9 min-w-0 items-center rounded-lg bg-[var(--orbix-brand)] ${sidebarIsCollapsed ? "justify-center px-2" : "flex-1 px-3"}`}
            onClick={toggleNavigation}
            aria-label={mobileOpen ? "Cerrar navegación" : sidebarCollapsed ? "Abrir navegación" : "Contraer navegación"}
            title={mobileOpen ? "Cerrar navegación" : sidebarCollapsed ? "Abrir navegación" : "Contraer navegación"}
          >
            <span className="flex min-w-0 flex-1 items-center justify-center">
              <Image
                src="/orbix-logo.png"
                alt="ORBIX"
                width={772}
                height={253}
                className={sidebarIsCollapsed ? "h-8 w-8 shrink-0 object-contain" : "sidebar-logo shrink-0"}
              />
            </span>
          </button>
          <button
            aria-label="Cerrar navegación"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            onClick={() => setMobileOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <nav className={`orbix-sidebar-navigation flex-1 space-y-4 overflow-y-auto py-5 ${sidebarIsCollapsed ? "px-2" : "px-3"}`}>
          {permissionLoadError && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {permissionLoadError}
            </p>
          )}
          {themeError && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {themeError}
            </p>
          )}
          {navigation.map((group) => (
            <section key={group.title}>
              {!sidebarIsCollapsed && (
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
              <div className={`space-y-1 ${!sidebarIsCollapsed && !openGroups.includes(group.title) ? "hidden" : ""}`}>
                {group.items
                  .filter(({ href }) =>
                    href === "/"
                      ? allowedModules?.includes("inicio")
                      : allowedModules?.includes(
                        href === "/facturas/historial"
                            ? "ventas_historial"
                          : href === "/caja"
                            ? "caja"
                          : href === "/ventas/notas-credito-debito"
                            ? "ventas_notacredito_debito"
                          : href === "/configuraciones" || href.startsWith("/configuraciones/")
                            ? "configuraciones"
                          : href.startsWith("/productos/catalogos?tab=")
                            ? "productos"
                          : href === "/productos" || href === "/productos/catalogos"
                            ? "productos"
                          : href === "/marca" || href === "/categoria" || href === "/subcategoria" || href === "/unidadmedida"
                            ? "productos"
                          : href === "/compras" || href.startsWith("/compras/")
                            ? "compras"
                          : href === "/ventas" || href.startsWith("/ventas/")
                            ? "ventas"
                          : href === "/inventario" || href.startsWith("/inventario/")
                            ? "inventario"
                          : href === "/analisis" || href.startsWith("/analisis/")
                            ? "inventario"
                          : href === "/reportes/dashboard"
                            ? "reportes"
                          : href === "/reportes"
                            ? "reportes"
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
                    const itemPath = href.split("#", 1)[0];
                    const catalogTab = href.startsWith("/productos/catalogos?tab=")
                      ? href.slice("/productos/catalogos?tab=".length)
                      : null;
                    const active = catalogTab
                      ? pathname === "/productos/catalogos" && searchParams.get("tab") === catalogTab
                      : itemPath === "/"
                        ? pathname === "/"
                        : itemPath === "/productos"
                          ? pathname === itemPath
                          : itemPath === "/productos/catalogos"
                            ? pathname === itemPath && !searchParams.has("tab")
                            : itemPath === "/finanzas"
                              ? pathname === itemPath
                              : pathname.startsWith(itemPath);
                    return (
                      <Link
                        key={href}
                        href={href}
                        onClick={() => {
                          setMobileOpen(false);
                          const query = href.split("?", 2)[1]?.split("#", 1)[0] ?? "";
                          setSearch(query ? `?${query}` : "");
                        }}
                        aria-current={active ? "page" : undefined}
                        title={sidebarIsCollapsed ? label : undefined}
                        className={`flex h-10 items-center rounded-lg text-[13px] font-medium transition ${
                          active
                            ? "bg-[var(--orbix-brand)] text-white shadow-sm"
                            : "text-slate-300 hover:bg-slate-800 hover:text-white"
                        } ${sidebarIsCollapsed ? "justify-center px-2" : "gap-3 px-3"}`}
                      >
                        <Icon size={17} strokeWidth={active ? 2.2 : 1.8} />
                        {!sidebarIsCollapsed && label}
                      </Link>
                    );
                  })}
              </div>
            </section>
          ))}
        </nav>

        <div className="border-t border-slate-800 p-3">
          <LogoutButton collapsed={sidebarIsCollapsed} />
          <div className={`flex items-center rounded-xl border border-slate-800 bg-slate-900 ${sidebarIsCollapsed ? "justify-center p-2" : "gap-3 p-3"}`}>
            <span
              className={`size-2 shrink-0 rounded-full ${
                databaseConfigured ? "bg-green-500" : "bg-amber-500"
              }`}
            />
            {!sidebarIsCollapsed && (
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-slate-200">
                  PostgreSQL · Neon
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-slate-400">
                  {databaseConfigured ? "Variable configurada" : "Configuración pendiente"}
                </span>
              </span>
            )}
            {!sidebarIsCollapsed && <Activity size={15} className="ml-auto shrink-0 text-slate-500" />}
          </div>
        </div>
      </aside>

      <div className={`min-h-screen transition-[padding] duration-200 ${sidebarCollapsed ? "lg:pl-[76px]" : "lg:pl-[264px]"}`}>
        <header className="orbix-app-header orbix-window-header sticky top-0 z-20 flex h-[52px] items-center justify-between border-b px-4 sm:px-7">
          <div className="flex items-center gap-3">
            <div className="orbix-header-breadcrumb" aria-label="Ubicación actual">
              <span className="orbix-header-module">{currentModule}</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {branchContext && branchContext.branches.length > 1 && (
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <span className="hidden sm:inline">Sucursal</span>
                <select
                  aria-label="Sucursal activa"
                  value={branchContext.selectedBranchId ?? ""}
                  onChange={(event) => void changeBranch(event)}
                  className="h-9 max-w-40 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 sm:max-w-52 sm:text-sm"
                >
                  {branchContext.branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>{branch.nombre}</option>
                  ))}
                </select>
              </label>
            )}
            {branchContextError && (
              <span role="alert" className="hidden text-xs text-rose-700 md:inline">
                {branchContextError}
              </span>
            )}
            <span className="grid size-9 place-items-center rounded-full bg-[var(--orbix-brand)] text-xs font-bold text-white">
              OX
            </span>
            <div className="orbix-window-controls" aria-label="Controles de ventana">
              <button
                type="button"
                aria-label="Minimizar ventana"
                title={windowControlsAvailable ? "Minimizar" : "Minimizar requiere la aplicación de escritorio"}
                disabled={!windowControlsAvailable}
                onClick={minimizeWindow}
              >
                <Minus size={17} strokeWidth={1.8} />
              </button>
              <button
                type="button"
                aria-label={windowMaximized ? "Restaurar ventana" : "Maximizar ventana"}
                title={windowMaximized ? "Restaurar" : "Maximizar"}
                disabled={!windowControlsAvailable}
                onClick={toggleWindowMaximized}
              >
                {windowMaximized ? <Copy size={15} strokeWidth={1.8} /> : <Square size={15} strokeWidth={1.8} />}
              </button>
              <button
                type="button"
                className="orbix-window-close"
                aria-label="Cerrar ventana"
                title={windowControlsAvailable ? "Cerrar" : "Cerrar requiere la aplicación de escritorio"}
                disabled={!windowControlsAvailable}
                onClick={closeWindow}
              >
                <X size={18} strokeWidth={1.8} />
              </button>
            </div>
          </div>
        </header>

        <main ref={mainRef} className="mx-auto w-full min-w-0 max-w-[1440px] px-4 py-7 sm:px-7 sm:py-9">
          {children}
        </main>
      </div>
    </div>
  );
}
