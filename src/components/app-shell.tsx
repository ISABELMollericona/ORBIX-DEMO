"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import { MobileNav } from "@/components/mobile-nav";
import { HeaderSiat } from "@/components/header-siat";
import { PresenceBeacon } from "@/components/presence-beacon";
import { OfflineEstado } from "@/components/offline-estado";
import { OfflinePrecarga } from "@/components/offline-precarga";
import { useTouchLayout } from "@/lib/use-touch-layout";
import { useStickySearch } from "@/lib/use-sticky-search";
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
  Copy,
  CreditCard,
  FileCheck2,
  FileText,
  LayoutDashboard,
  Menu,
  Minus,
  Package,
  ReceiptText,
  RefreshCw,
  Settings2,
  ShoppingBag,
  ShoppingCart,
  ShieldCheck,
  Square,
  Tags,
  Truck,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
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

type NavLeaf = { label: string; href: string; permission: string; icon: LucideIcon };
type NavEntry = NavLeaf | { label: string; icon: LucideIcon; children: NavLeaf[] };

// Misma estructura y orden que el menú de CHAVIX; las opciones propias de ORBIX van al final de cada submenú.
const navigation: { title: string; items: NavEntry[] }[] = [
  {
    title: "Principal",
    items: [
      { label: "Inicio", href: "/", permission: "inicio", icon: LayoutDashboard },
      { label: "Usuarios y Roles", href: "/usuarios", permission: "usuariosyroles", icon: Users },
      { label: "Configuraciones", href: "/configuraciones", permission: "configuraciones", icon: Settings2 },
      { label: "Sucursales", href: "/sucursales", permission: "sucursales", icon: Building2 },
    ],
  },
  {
    title: "Catálogo",
    items: [
      {
        label: "Productos",
        icon: Package,
        children: [
          { label: "Productos", href: "/productos", permission: "catalogo_productos", icon: Package },
          { label: "Marca", href: "/productos/catalogos?tab=marca", permission: "catalogo_marcas", icon: Tags },
          { label: "Categoría", href: "/productos/catalogos?tab=categoria", permission: "catalogo_categorias", icon: Tags },
          { label: "Sub Categoría", href: "/productos/catalogos?tab=subcategoria", permission: "catalogo_subcategorias", icon: Tags },
          { label: "Unidad de medida", href: "/productos/catalogos?tab=unidad", permission: "sistema_unidades_medida", icon: Boxes },
        ],
      },
    ],
  },
  {
    title: "Operaciones",
    items: [
      {
        label: "Compras",
        icon: ShoppingBag,
        children: [
          { label: "Pedidos", href: "/compras/pedidos", permission: "compras_pedidos", icon: ClipboardList },
          { label: "Compra", href: "/compras", permission: "compras_registrodecompra", icon: ShoppingCart },
          { label: "Proveedores", href: "/proveedores", permission: "compras_proveedores", icon: Truck },
          { label: "Informes", href: "/compras/reportes", permission: "compras_informes_reportes", icon: BarChart3 },
          { label: "Panel de compras", href: "/compras/panel", permission: "compras_informes_reportes", icon: BarChart3 },
          { label: "Sugerencias de reorden", href: "/compras/sugerencias-reorden", permission: "compras_pedidos", icon: Activity },
        ],
      },
      {
        label: "Ventas",
        icon: ShoppingCart,
        children: [
          { label: "Cotización", href: "/cotizaciones", permission: "ventas_cotizacion", icon: FileText },
          { label: "Facturación", href: "/ventas", permission: "ventas_facturacion", icon: ShoppingCart },
          { label: "Historial / Anulación", href: "/facturas/historial", permission: "ventas_facturacion", icon: ReceiptText },
          { label: "Caja y Arqueo", href: "/caja", permission: "ventas_cajayarqueo", icon: Banknote },
          { label: "Notas Crédito/Débito", href: "/ventas/notas-credito-debito", permission: "ventas_notacredito_debito", icon: ReceiptText },
          { label: "Clientes", href: "/clientes", permission: "ventas_clientes", icon: Users },
          { label: "Reportes", href: "/reportes", permission: "reportes_ventas", icon: BarChart3 },
          { label: "Panel de ventas", href: "/ventas/panel", permission: "reportes_ventas", icon: BarChart3 },
          { label: "Devoluciones", href: "/devoluciones", permission: "ventas_devoluciones", icon: Archive },
        ],
      },
      {
        label: "Inventario",
        icon: Boxes,
        children: [
          { label: "Alertas de Stock", href: "/inventario/alertas", permission: "inventario_lotes", icon: Activity },
          { label: "Control de Lotes", href: "/inventario/lotes", permission: "inventario_lotes", icon: Boxes },
          { label: "Ingresos", href: "/inventario/ingresos", permission: "inventario_ingresos", icon: Archive },
          { label: "Salidas", href: "/inventario/salidas", permission: "inventario_salidas", icon: Package },
          { label: "Informes/Reportes", href: "/inventario/reportes", permission: "reportes_inventario", icon: BarChart3 },
          { label: "Traspasos", href: "/traspasos", permission: "inventario_traspasos", icon: ClipboardList },
          { label: "Inventario", href: "/inventario", permission: "inventario_lotes", icon: Boxes },
          { label: "Panel de inventario", href: "/inventario/panel", permission: "reportes_inventario", icon: BarChart3 },
        ],
      },
    ],
  },
  {
    title: "Análisis",
    items: [
      {
        label: "Análisis",
        icon: BarChart3,
        children: [
          { label: "Movimientos de Inventario", href: "/analisis/movimientos", permission: "reportes_ventas", icon: Activity },
          { label: "Clasificación ABC", href: "/analisis/clasificacion-abc", permission: "reportes_inventario", icon: BarChart3 },
          { label: "Reportes Avanzados", href: "/reportes/dashboard", permission: "reportes_cuentasporcobrar", icon: BarChart3 },
        ],
      },
    ],
  },
  {
    title: "Contabilidad",
    items: [
      {
        label: "Contabilidad",
        icon: BookOpenCheck,
        children: [
          { label: "Plan de Cuentas", href: "/contabilidad/plan-cuentas", permission: "contabilidad_plancuentas", icon: BookOpenCheck },
          { label: "Libro Diario", href: "/contabilidad/libro-diario", permission: "contabilidad_librodiario", icon: BookOpenCheck },
          { label: "Libro Mayor", href: "/contabilidad/libro-mayor", permission: "contabilidad_libromayor", icon: ClipboardList },
        ],
      },
      {
        label: "Finanzas",
        icon: Banknote,
        children: [
          { label: "Cobros e Ingresos", href: "/finanzas/cobros-ingresos", permission: "finanzas", icon: BarChart3 },
          { label: "Pagos y Compras", href: "/finanzas/pagos-compras", permission: "finanzas", icon: CreditCard },
          { label: "Flujo de Caja", href: "/finanzas/flujo-caja", permission: "finanzas", icon: Activity },
          { label: "Caja Chica", href: "/finanzas/caja-chica", permission: "finanzas", icon: Banknote },
          { label: "Panel de finanzas", href: "/finanzas/panel", permission: "finanzas", icon: BarChart3 },
          { label: "Conciliación Bancaria", href: "/finanzas/conciliacion-bancaria", permission: "finanzas", icon: CreditCard },
        ],
      },
    ],
  },
  {
    title: "Impuestos",
    items: [
      {
        label: "Facturación SIAT",
        icon: FileCheck2,
        children: [
          { label: "Panel SIAT", href: "/siat", permission: "impuestos", icon: LayoutDashboard },
          { label: "Emisión Masiva", href: "/siat/masiva", permission: "impuestos", icon: FileCheck2 },
          { label: "Numeración de Facturas", href: "/siat/numeracion", permission: "impuestos", icon: ReceiptText },
          { label: "Monitor de Envíos", href: "/siat/inspector", permission: "impuestos", icon: Activity },
          { label: "Homologación Productos", href: "/siat/homologacion", permission: "impuestos", icon: Package },
        ],
      },
    ],
  },
  {
    title: "Administración",
    items: [
      { label: "Panel de administración", href: "/administracion", permission: "usuariosyroles", icon: LayoutDashboard },
      { label: "Usuarios en línea", href: "/administracion/en-linea", permission: "usuariosyroles", icon: Activity },
      { label: "Auditoría", href: "/administracion/auditoria", permission: "usuariosyroles", icon: ClipboardList },
      { label: "Seguridad", href: "/administracion/seguridad", permission: "usuariosyroles", icon: ShieldCheck },
      // Solo la ve el dueño del sistema (ver src/lib/programador.ts).
      { label: "Guía del programador", href: "/programador", permission: "__programador", icon: BookOpenCheck },
    ],
  },
];

const leaves = (entry: NavEntry) => ("children" in entry ? entry.children : [entry]);
const allLeaves = navigation.flatMap((group) => group.items.flatMap(leaves));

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
  consolidated: boolean;
  canViewAll: boolean;
};

function getWindowControlsSnapshot() {
  return typeof window !== "undefined" &&
    Boolean((window as Window & { electronAPI?: OrbixWindowApi }).electronAPI);
}

function subscribeToNothing() {
  return () => {};
}

type SiatPanelItem = { codigo: string; fecha_vigencia: string; vigente: boolean; alerta: boolean; dias_restantes?: number | null; horas_restantes?: number | null; minutos_restantes?: number | null };
type SiatPanelData = { success: boolean; cuis: SiatPanelItem | null; cufd: SiatPanelItem | null; timestamp?: string };

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const touchLayout = useTouchLayout();
  const [search, setSearch] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const sidebarCollapsed = useSyncExternalStore(subscribeToSidebar, getSidebarSnapshot, () => false);
  const [allowedModules, setAllowedModules] = useState<string[] | null>(null);
  const [permissionLoadError, setPermissionLoadError] = useState("");
  const [siatPanel, setSiatPanel] = useState<SiatPanelData | "error" | null>(null);
  const [siatRefreshing, setSiatRefreshing] = useState(false);
  const [userName, setUserName] = useState("");
  const [branchContext, setBranchContext] = useState<BranchContext | null>(null);
  const [branchContextError, setBranchContextError] = useState("");
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [branchVersion, setBranchVersion] = useState(0);
  const [branchChanging, setBranchChanging] = useState(false);
  const branchMenuRef = useRef<HTMLDivElement>(null);
  const [themeLoaded, setThemeLoaded] = useState(false);
  const [themeError, setThemeError] = useState("");
  const [windowMaximized, setWindowMaximized] = useState(false);
  const searchParams = new URLSearchParams(search);
  const windowControlsAvailable = useSyncExternalStore(
    subscribeToNothing,
    getWindowControlsSnapshot,
    () => false,
  );
  // «Reportes — Ventas» se abre desde Inicio y no tiene opción propia en el menú, como en CHAVIX.
  const headerTitles: Record<string, string> = {
    "/reportes/ventas": "Reportes — Ventas",
    "/contabilidad/plan-cuentas": "Contabilidad — Plan de Cuentas",
    "/contabilidad/libro-diario": "Contabilidad — Libro Diario",
    "/contabilidad/libro-mayor": "Contabilidad — Libro Mayor",
  };
  const currentModule = headerTitles[pathname] ?? [...allLeaves]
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
  const isActive = (href: string) => {
    const itemPath = href.split("#", 1)[0];
    if (href.startsWith("/productos/catalogos?tab=")) {
      return pathname === "/productos/catalogos" && searchParams.get("tab") === href.slice("/productos/catalogos?tab=".length);
    }
    return ["/", "/productos", "/finanzas", "/compras", "/ventas", "/inventario", "/siat", "/administracion", "/reportes"].includes(itemPath)
      ? pathname === itemPath
      : pathname === itemPath || pathname.startsWith(`${itemPath}/`);
  };
  // Como en CHAVIX, solo queda abierto el submenú de la pantalla actual, salvo que el usuario abra otro.
  const [menuState, setMenuState] = useState<{ pathname: string; open: Record<string, boolean> }>({ pathname: "", open: {} });
  const sidebarIsCollapsed = sidebarCollapsed && !mobileOpen;
  const menuOverrides = menuState.pathname === pathname ? menuState.open : {};
  function toggleMenu(label: string, open: boolean) {
    setMenuState({ pathname, open: { ...menuOverrides, [label]: !open } });
  }
  const mainRef = useRef<HTMLElement>(null);

  // En táctil se desplaza <main> (no la página): al cambiar de vista se vuelve arriba.
  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [pathname]);

  useStickySearch(mainRef, touchLayout !== "desktop", pathname);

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

  function toggleNavigation() {
    if (window.matchMedia("(max-width: 1023px)").matches) {
      if (mobileOpen) {
        setMobileOpen(false);
      } else {
        setMobileOpen(true);
      }
    } else {
      toggleSidebar();
    }
  }

  // Panel «Estado SIAT» del menú: se actualiza cada 5 minutos, con el botón y al renovar desde el Panel SIAT.
  const loadSiatPanel = useCallback(async () => {
    try {
      const response = await fetch("/api/siat/panel", { cache: "no-store" });
      const result = (await response.json()) as SiatPanelData;
      setSiatPanel(result.success ? result : "error");
    } catch {
      setSiatPanel("error");
    }
  }, []);
  const showSiatPanel = Boolean(allowedModules?.includes("impuestos"));
  useEffect(() => {
    if (!showSiatPanel) return;
    const first = setTimeout(() => { void loadSiatPanel(); }, 0);
    const timer = setInterval(() => { void loadSiatPanel(); }, 5 * 60 * 1000);
    const onRefresh = () => { setSiatRefreshing(true); void loadSiatPanel().finally(() => setSiatRefreshing(false)); };
    window.addEventListener("orbix:siat-panel-refresh", onRefresh);
    return () => { clearTimeout(first); clearInterval(timer); window.removeEventListener("orbix:siat-panel-refresh", onRefresh); };
  }, [showSiatPanel, loadSiatPanel]);

  useEffect(() => {
    if (pathname === "/login" || pathname === "/setup") return;
    let active = true;
    void fetch("/api/auth/permissions", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as { modules?: string[]; userName?: string };
        if (!response.ok) throw new Error("No se pudieron cargar los permisos.");
        if (active) {
          setAllowedModules(result.modules ?? []);
          setUserName(result.userName ?? "");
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

  // Sucursales avisa al guardar para que el selector no quede desactualizado.
  useEffect(() => {
    const refresh = () => setBranchVersion((version) => version + 1);
    window.addEventListener("orbix:sucursales", refresh);
    return () => window.removeEventListener("orbix:sucursales", refresh);
  }, []);

  useEffect(() => {
    if (pathname === "/login" || pathname === "/setup") return;
    let active = true;
    void fetch("/api/sucursales/context", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as {
          branches?: { id: number; nombre: string }[];
          selectedBranchId?: number | null;
          consolidated?: boolean;
          canViewAll?: boolean;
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
            consolidated: result.consolidated === true,
            canViewAll: result.canViewAll === true,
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
  }, [pathname, branchVersion]);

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
    function handleOutsideClick(event: globalThis.MouseEvent) {
      if (
        branchMenuOpen &&
        branchMenuRef.current &&
        !branchMenuRef.current.contains(event.target as Node)
      ) {
        setBranchMenuOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setBranchMenuOpen(false);
    }

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [branchMenuOpen]);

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

  // branchId 0 = «Todas (consolidado)».
  // Cada guardado dice con qué sucursal se cargó esta pantalla (ver src/proxy.ts).
  const shownBranch = branchContext ? (branchContext.consolidated ? 0 : branchContext.selectedBranchId) : null;
  useEffect(() => {
    if (shownBranch === null) return;
    const original = window.fetch;
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : "";
      if (!url.startsWith("/api/") || !init?.method || init.method === "GET") return original(input, init);
      const headers = new Headers(init.headers);
      headers.set("x-orbix-sucursal", String(shownBranch));
      return original(input, { ...init, headers });
    };
    return () => { window.fetch = original; };
  }, [shownBranch]);

  async function changeBranch(branchId: number) {
    if (!Number.isSafeInteger(branchId) || branchId < 0) {
      setBranchContextError("Selecciona una sucursal válida.");
      return;
    }

    if (branchId === (branchContext?.consolidated ? 0 : branchContext?.selectedBranchId)) {
      setBranchMenuOpen(false);
      return;
    }

    setBranchChanging(true);
    setBranchMenuOpen(false);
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
      setBranchChanging(false);
      setBranchContextError(
        error instanceof Error ? error.message : "No se pudo cambiar la sucursal.",
      );
    }
  }

  if (pathname === "/login" || pathname === "/setup") {
    return (
      <>
        {windowControlsAvailable && (
          <div className="orbix-window-header fixed inset-x-0 top-0 z-50 flex h-[52px] items-start justify-end">
            <div className="orbix-window-controls" style={{ display: "flex", margin: 0 }} aria-label="Controles de ventana">
              <button type="button" aria-label="Minimizar ventana" title="Minimizar" onClick={minimizeWindow}><Minus size={17} strokeWidth={1.8} /></button>
              <button type="button" aria-label="Maximizar ventana" title="Maximizar" onClick={toggleWindowMaximized}><Square size={15} strokeWidth={1.8} /></button>
              <button type="button" className="orbix-window-close" aria-label="Cerrar ventana" title="Cerrar" onClick={closeWindow}><X size={18} strokeWidth={1.8} /></button>
            </div>
          </div>
        )}
        {children}
        <OfflineEstado flotante />
        <OfflinePrecarga pathname={pathname} allowedModules={null} sucursal={null} pantallas={allLeaves} />
      </>
    );
  }

  const renderLeaf = ({ label, href, icon: Icon }: NavLeaf) => {
    const active = isActive(href);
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
          active ? "bg-[var(--orbix-brand)] text-white shadow-sm" : "text-slate-300 hover:bg-slate-800 hover:text-white"
        } ${sidebarIsCollapsed ? "justify-center px-2" : "gap-3 px-3"}`}
      >
        <Icon size={17} strokeWidth={active ? 2.2 : 1.8} />
        {!sidebarIsCollapsed && label}
      </Link>
    );
  };

  return (
    <div className="orbix-shell min-h-screen">
      <PresenceBeacon pantalla={currentModule} />
      <OfflinePrecarga pathname={pathname} allowedModules={allowedModules} sucursal={shownBranch} pantallas={allLeaves} />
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
          {navigation.map((group) => {
            const entries = group.items.filter((entry) =>
              leaves(entry).some(({ permission }) => allowedModules?.includes(permission)),
            );
            if (entries.length === 0) return null;
            return (
              <section key={group.title}>
                {!sidebarIsCollapsed && (
                  <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">{group.title}</p>
                )}
                <div className="space-y-1">
                  {entries.map((entry) => {
                    if (!("children" in entry)) return renderLeaf(entry);
                    const children = entry.children.filter(({ permission }) => allowedModules?.includes(permission));
                    if (sidebarIsCollapsed) return children.map(renderLeaf);
                    const active = children.some(({ href }) => isActive(href));
                    const open = menuOverrides[entry.label] ?? active;
                    const Icon = entry.icon;
                    return (
                      <div key={entry.label}>
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() => toggleMenu(entry.label, open)}
                          className={`flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-[13px] font-medium transition hover:bg-slate-800 hover:text-white ${active ? "text-white" : "text-slate-300"}`}
                        >
                          <Icon size={17} strokeWidth={1.8} />
                          <span className="flex-1">{entry.label}</span>
                          <ChevronDown size={14} className={`transition-transform ${open ? "rotate-0" : "-rotate-90"}`} />
                        </button>
                        {open && <div className="mt-1 space-y-1 pl-4">{children.map(renderLeaf)}</div>}
                      </div>
                    );
                  })}
                  {group.title === "Impuestos" && showSiatPanel && !sidebarIsCollapsed && (
                    <div className="mx-0 mt-2 overflow-hidden rounded-lg border border-white/10 bg-white/5 text-[11px]">
                      <div className="flex items-center gap-1.5 border-b border-white/10 bg-white/5 px-2.5 py-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-slate-300">
                        <ShieldCheck size={11} className="opacity-75" />
                        <span className="flex-1">Estado SIAT</span>
                        <button type="button" title="Actualizar" aria-label="Actualizar estado SIAT" onClick={() => { setSiatRefreshing(true); void loadSiatPanel().finally(() => setSiatRefreshing(false)); }} className="rounded px-1 py-0.5 opacity-60 hover:opacity-100">
                          <RefreshCw size={11} className={siatRefreshing ? "animate-spin" : ""} />
                        </button>
                      </div>
                      <div className="px-2.5 pb-1 pt-2">
                        {siatPanel === null && <div className="py-2.5 text-center text-[11px] text-slate-400">Cargando...</div>}
                        {siatPanel === "error" && <div className="py-2.5 text-center text-[11px] text-red-500">Sin datos SIAT</div>}
                        {siatPanel && siatPanel !== "error" && (["cuis", "cufd"] as const).map((key, index) => {
                          const item = siatPanel[key];
                          const tone = !item || !item.vigente ? "expirado" : item.alerta ? "alerta" : "vigente";
                          const dot = { vigente: "bg-green-500", alerta: "bg-amber-500", expirado: "bg-red-500" }[tone];
                          const dateColor = { vigente: "text-slate-400", alerta: "text-amber-500", expirado: "text-red-500" }[tone];
                          let label = "";
                          if (item) {
                            if (key === "cuis") {
                              label = !item.vigente ? `Expirado: ${item.fecha_vigencia}`
                                : item.alerta ? `Vence en ${item.dias_restantes} día(s): ${item.fecha_vigencia}`
                                : `Vence: ${item.fecha_vigencia} (${item.dias_restantes}d)`;
                            } else {
                              label = !item.vigente ? `Expirado: ${item.fecha_vigencia}`
                                : item.alerta ? `Vence en ${item.horas_restantes}h ${(item.minutos_restantes ?? 0) % 60}min`
                                : `Vence: ${item.fecha_vigencia}`;
                            }
                          }
                          return (
                            <div key={key}>
                              {index > 0 && <hr className="mb-2 mt-1 border-white/10" />}
                              <div className="mb-2">
                                <div className="mb-0.5 flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wide text-slate-400">
                                  {item && <span className={`size-1.5 shrink-0 rounded-full ${dot}`} />}{key.toUpperCase()}
                                </div>
                                {item ? (
                                  <>
                                    <div className="truncate font-mono text-[10.5px] font-semibold text-slate-100" title={item.codigo}>{item.codigo || "-"}</div>
                                    <div className={`mt-px text-[10px] ${dateColor}`}>{label}</div>
                                  </>
                                ) : <div className="text-[10px] italic text-slate-500">No disponible</div>}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div className="px-2.5 pb-1.5 text-right text-[9.5px] text-slate-500">{siatPanel && siatPanel !== "error" ? `Act. ${siatPanel.timestamp ?? ""}` : ""}</div>
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-3">
          <LogoutButton collapsed={sidebarIsCollapsed} />
        </div>
      </aside>

      <div className={`orbix-shell-body min-h-screen transition-[padding] duration-200 ${sidebarCollapsed ? "lg:pl-[76px]" : "lg:pl-[264px]"}`}>
        <header className="orbix-app-header orbix-window-header sticky top-0 z-20 flex h-[52px] items-center justify-between border-b px-4 sm:px-7">
          <div className="flex items-center gap-3">
            {/* Con ratón y ventana angosta (< 1024px) el menú también se abre con este botón;
                a partir de 1024px se oculta por CSS y la vista de computadora no cambia. */}
            <button type="button" className="orbix-menu-button orbix-menu-button-auto" aria-label="Abrir menú" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}>
              <Menu size={22} aria-hidden="true" />
            </button>

            <div className="orbix-header-breadcrumb" aria-label="Ubicación actual">
              <span className="orbix-header-module">ORBIX | {currentModule}</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <OfflineEstado />
            <HeaderSiat />
            {branchContext && (branchContext.branches.length > 1 || branchContext.consolidated) && (
              <div className="orbix-branch-selector" ref={branchMenuRef}>
                <button
                  type="button"
                  className="orbix-branch-trigger"
                  aria-label="Cambiar sucursal activa"
                  aria-haspopup="listbox"
                  aria-expanded={branchMenuOpen}
                  disabled={branchChanging}
                  onClick={() => setBranchMenuOpen((open) => !open)}
                >
                  <span className="orbix-branch-icon" aria-hidden="true">
                    <Building2 size={15} strokeWidth={2} />
                  </span>
                  <span className="orbix-branch-copy">
                    <span className="orbix-branch-label">Sucursal</span>
                    <span className="orbix-branch-name">
                      {branchContext.consolidated
                        ? "Todas (consolidado)"
                        : branchContext.branches.find((branch) => branch.id === branchContext.selectedBranchId)?.nombre ?? "Seleccionar"}
                    </span>
                  </span>
                  <ChevronDown
                    className={`orbix-branch-chevron ${branchMenuOpen ? "orbix-branch-chevron-open" : ""}`}
                    size={14}
                    aria-hidden="true"
                  />
                </button>
                {branchMenuOpen && (
                  <div className="orbix-branch-menu" role="listbox" aria-label="Sucursales disponibles">
                    <div className="orbix-branch-menu-title">Sucursales disponibles</div>
                    {branchContext.canViewAll && (
                      <button
                        type="button"
                        role="option"
                        aria-selected={branchContext.consolidated}
                        className={`orbix-branch-option ${branchContext.consolidated ? "orbix-branch-option-selected" : ""}`}
                        onClick={() => void changeBranch(0)}
                      >
                        <span className="orbix-branch-option-icon" aria-hidden="true">
                          <Building2 size={14} strokeWidth={2} />
                        </span>
                        <span>Todas (consolidado)</span>
                        {branchContext.consolidated && <span className="orbix-branch-option-active">Actual</span>}
                      </button>
                    )}
                    {branchContext.branches.map((branch) => {
                      const selected = !branchContext.consolidated && branch.id === branchContext.selectedBranchId;
                      return (
                        <button
                          type="button"
                          role="option"
                          aria-selected={selected}
                          className={`orbix-branch-option ${selected ? "orbix-branch-option-selected" : ""}`}
                          key={branch.id}
                          onClick={() => void changeBranch(branch.id)}
                        >
                          <span className="orbix-branch-option-icon" aria-hidden="true">
                            <Building2 size={14} strokeWidth={2} />
                          </span>
                          <span>{branch.nombre}</span>
                          {selected && (
                            <span className="orbix-branch-option-active" aria-label="Sucursal activa">
                              Actual
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {branchContext?.consolidated && (
              <span
                className="hidden whitespace-nowrap text-[10px] text-amber-500 lg:inline"
                title="Vista consolidada: solo lectura. Elija una sucursal para vender, abrir caja o mover stock."
              >
                solo lectura
              </span>
            )}
            {branchContextError && (
              <span role="alert" className="hidden text-xs text-rose-700 md:inline">
                {branchContextError}
              </span>
            )}
            <span className="grid size-9 place-items-center rounded-full border border-white/30 bg-[var(--orbix-brand)] text-xs font-bold uppercase text-white">
              {userName.charAt(0)}
            </span>
            <span className="hidden max-w-40 truncate text-xs font-semibold md:inline">{userName}</span>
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
      {touchLayout === "mobile" && (
        <MobileNav pathname={pathname} allowedModules={allowedModules} menuOpen={mobileOpen} onOpenMenu={() => setMobileOpen(true)} />
      )}
    </div>
  );
}
