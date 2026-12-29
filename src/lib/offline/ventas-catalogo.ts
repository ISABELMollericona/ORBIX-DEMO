// Copia en este equipo de lo necesario para vender sin internet. Solo se usa en el navegador.
import type { EmpresaCarta } from "@/lib/impresion/informe-carta";
import { fetchEmpresaImpresion } from "@/lib/impresion/empresa-cliente";
import { listarEnvios, recordarUsuario, usuarioActual } from "./cola";
import { comprobarConexion, estadoConexion } from "./sincronizar";

export type Lot = { id: number; numero: string; vence: string | null; cantidad: number };
export type Product = {
  id: number;
  codigo: string | null;
  codigoBarras: string | null;
  nombre: string;
  nombreGenerico: string | null;
  presentacion: string | null;
  ubicacion: string | null;
  peso: number | null;
  volumen: number | null;
  precioVenta: number;
  precioCompra: number;
  granel: boolean;
  controlInventario: boolean;
  disponible: number;
  perecedero: boolean;
  marca: string | null;
  categoria: string | null;
  subcategoria: string | null;
  vencimiento: string | null;
  lote: string;
  lotes: Lot[];
};
export type SalesConfiguration = {
  productDiscountEnabled: boolean;
  purchasePriceEnabled: boolean;
  sellExpired?: boolean;
  exchangeRate: number;
  company: { nombre: string; nit: string; direccion: string; telefono: string };
};
export type Customer = { id: number; nombre: string; tipoDocumento: string; nitCi: string | null; complemento?: string | null; correo?: string | null };
export type Catalogo = {
  usuarioId: number;
  actualizado: string;
  cajaCerrada: boolean;
  salesConfig: SalesConfiguration;
  products: Product[];
  customers: Customer[];
  empresa: EmpresaCarta | null;
};
export type SoldItem = { productId: number; quantity: number; lotId?: number };

export const catalogoEvento = "orbix-catalogo";
const store = "catalogo";
const key = "actual";

export const sinRed = () => !navigator.onLine || !estadoConexion().conectado;

/** GET normal. Devuelve null cuando no hay internet, para usar la copia del equipo. */
export async function pedir(url: string, milliseconds = 10_000): Promise<Response | null> {
  if (sinRed()) return null;
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(milliseconds) });
    if (response.status < 500) return response;
  } catch {
    // Sin señal: se usa la copia.
  }
  void comprobarConexion();
  return null;
}

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("orbix-ventas", 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(store); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Lee y, si `change` devuelve algo, lo guarda en la misma operación. */
async function transact(mode: IDBTransactionMode, change?: (current: Catalogo | undefined) => Catalogo | undefined) {
  const database = await open();
  try {
    return await new Promise<Catalogo | undefined>((resolve, reject) => {
      const transaction = database.transaction(store, mode);
      const objects = transaction.objectStore(store);
      const request = objects.get(key);
      let result: Catalogo | undefined;
      request.onsuccess = () => {
        result = request.result as Catalogo | undefined;
        const next = change?.(result);
        if (next) { objects.put(next, key); result = next; }
      };
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

/** La copia del usuario que está usando este equipo, o null. */
export async function leerCatalogo(): Promise<Catalogo | null> {
  try {
    const saved = await transact("readonly");
    const user = usuarioActual();
    return saved && (!user || saved.usuarioId === user) ? saved : null;
  } catch {
    return null;
  }
}

const round = (value: number) => Math.round(value * 1000) / 1000;
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());

export const loteVencido = (lot: Lot) => lot.vence !== null && lot.vence <= today();

/** Descuenta como el servidor: primero lo que no tiene lote y luego lo que vence antes (los vencidos, al final). */
export function sell(products: Product[], items: SoldItem[], sellExpired = false) {
  const byId = new Map(products.map((product) => [product.id, product]));
  for (const item of items) {
    const product = byId.get(item.productId);
    if (!product?.controlInventario) continue;
    const lots = product.lotes.map((lot) => ({ ...lot }));
    let pending = item.quantity;
    if (!item.lotId) pending -= Math.min(pending, Math.max(0, product.disponible - lots.reduce((sum, lot) => sum + lot.cantidad, 0)));
    for (const lot of [...lots].sort((left, right) => Number(loteVencido(left)) - Number(loteVencido(right)))) {
      if (pending <= 0) break;
      if (item.lotId ? lot.id !== item.lotId : !sellExpired && loteVencido(lot)) continue;
      const used = Math.min(lot.cantidad, pending);
      lot.cantidad = round(lot.cantidad - used);
      pending = round(pending - used);
    }
    const left = lots.filter((lot) => lot.cantidad > 0);
    byId.set(product.id, {
      ...product,
      disponible: round(Math.max(0, product.disponible - item.quantity)),
      lotes: left,
      vencimiento: left.find((lot) => lot.vence)?.vence ?? null,
      lote: left[0]?.numero ?? "SIN LOTE",
    });
  }
  return products.map((product) => byId.get(product.id)!);
}

export async function descontarStock(items: SoldItem[]) {
  try {
    await transact("readwrite", (saved) => saved && { ...saved, products: sell(saved.products, items, saved.salesConfig.sellExpired) });
  } catch {
    // La venta ya está guardada; la copia se corrige en la próxima descarga.
  }
}

/** Lo vendido que el servidor todavía no tiene. */
async function unsentItems(userId: number) {
  const items: SoldItem[] = [];
  for (const envio of await listarEnvios()) {
    if (envio.usuarioId !== userId || envio.url !== "/api/ventas" || (envio.estado !== "pendiente" && envio.estado !== "error")) continue;
    items.push(...((JSON.parse(envio.body) as { items: SoldItem[] }).items));
  }
  return items;
}

let downloading: Promise<void> | null = null;

async function download() {
  const response = await pedir("/api/offline/catalogo", 60_000);
  if (!response || (!response.ok && response.status !== 409)) return;
  const result = (await response.json()) as { userId?: number; salesConfig: SalesConfiguration; products: Product[]; customers: Customer[] };
  if (!result.userId) return;
  recordarUsuario(result.userId);
  if (response.status === 409) {
    await transact("readwrite", (saved) => saved && { ...saved, cajaCerrada: true });
  } else {
    const empresa = await fetchEmpresaImpresion();
    const products = sell(result.products, await unsentItems(result.userId), result.salesConfig.sellExpired);
    await transact("readwrite", (saved) => ({
      usuarioId: result.userId!,
      actualizado: new Date().toISOString(),
      cajaCerrada: false,
      salesConfig: result.salesConfig,
      products,
      customers: result.customers,
      empresa: empresa ?? saved?.empresa ?? null,
    }));
  }
  window.dispatchEvent(new Event(catalogoEvento));
}

/** Vuelve a bajar la copia. Si no se puede, queda la anterior. */
export function actualizarCatalogo() {
  downloading ??= download()
    .catch((error) => { console.error("No se pudo actualizar la copia para vender sin internet.", error); })
    .finally(() => { downloading = null; });
  return downloading;
}

/** La misma búsqueda que hace el servidor, sobre la copia. */
export function buscarProductos(products: Product[], search: string, column: string) {
  const text = search.trim().toLowerCase();
  if (text.length === 1) return [];
  const columns: Record<string, (product: Product) => Array<string | null>> = {
    codigo: (product) => [product.codigo, product.codigoBarras],
    nombre_comercial: (product) => [product.nombre],
    nombre_generico: (product) => [product.nombreGenerico],
    presentacion: (product) => [product.presentacion],
    marca: (product) => [product.marca],
  };
  const fields = columns[column] ?? ((product: Product) => [...Object.values(columns).flatMap((read) => read(product)), product.ubicacion]);
  return products.filter((product) => !text || fields(product).some((value) => value?.toLowerCase().includes(text))).slice(0, 100);
}
