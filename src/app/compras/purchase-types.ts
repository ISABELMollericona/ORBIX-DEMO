export type Product = {
  id: number;
  codigo: string | null;
  codigoBarras: string | null;
  nombre: string;
  marca: string | null;
  precioCompra: number;
  precioVenta: number;
  existencia: number;
};
export type Supplier = {
  id: number;
  nombreFiscal: string;
  numeroDocumento: string | null;
  telefono: string | null;
  email: string | null;
  contacto: string | null;
};
export type PurchaseSummary = {
  id: number;
  nroFactura: string | null;
  razonSocial: string | null;
  nitProveedor: string | null;
  fechaFactura: string | null;
  createdAt: string;
  estado: string;
  estadoEnvio: string | null;
  importeTotal: number;
};
export type OrderSummary = {
  id: number;
  nroPedido: string | null;
  proveedor: string;
  fechaPedido: string;
  estado: string;
  total: number;
  detalles: Array<{ idProducto: number; producto: string; cantidad: number; precioUnitario: number; pendiente?: number }>;
};
export type Lot = { number: string; expiryDate: string; quantity: number };
export type Line = {
  productId: number;
  name: string;
  brand: string;
  barcode: string;
  quantity: number;
  unitCost: number;
  salePrice: number;
  lots: Lot[];
};

const dayMs = 24 * 60 * 60 * 1000;

export const isActivePurchase = (purchase: PurchaseSummary) => purchase.estado.toUpperCase() === "ACTIVA";
export const isShippingPending = (purchase: PurchaseSummary) =>
  ["", "pendiente"].includes((purchase.estadoEnvio ?? "").trim().toLowerCase());
export const isWithinEditWindow = (purchase: PurchaseSummary) =>
  Date.now() - new Date(purchase.createdAt).getTime() <= dayMs;
