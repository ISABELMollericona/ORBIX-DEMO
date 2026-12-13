export type PedidoItemInput = {
  productId: number;
  quantity: number;
  unitCost: number;
  expiryDate?: string | null;
};

export function isValidDateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isPedidoItemArray(value: unknown): value is PedidoItemInput[] {
  return Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 100 &&
    value.every((item) =>
      !!item &&
      typeof item === "object" &&
      !Array.isArray(item) &&
      "productId" in item &&
      typeof item.productId === "number" &&
      Number.isSafeInteger(item.productId) &&
      item.productId > 0 &&
      "quantity" in item &&
      typeof item.quantity === "number" &&
      Number.isSafeInteger(item.quantity) &&
      item.quantity > 0 &&
      item.quantity <= 100_000 &&
      "unitCost" in item &&
      typeof item.unitCost === "number" &&
      Number.isFinite(item.unitCost) &&
      item.unitCost >= 0 &&
      item.unitCost <= 1_000_000 &&
      Math.round(item.unitCost * 100) / 100 === item.unitCost &&
      (!("expiryDate" in item) ||
        item.expiryDate === null ||
        (typeof item.expiryDate === "string" && isValidDateOnly(item.expiryDate))),
    );
}

export function isValidOrderDiscount(value: unknown): value is number {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1_000_000 &&
    Math.round(value * 100) / 100 === value;
}
