export type PurchaseCurrency = "BOB" | "USD";

export function isPurchaseCurrency(value: unknown): value is PurchaseCurrency {
  return value === "BOB" || value === "USD";
}

export function isValidPurchaseExchangeRate(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0.01 &&
    value <= 10_000 &&
    Math.round(value * 100) / 100 === value
  );
}

export function amountToBobCents(
  amount: number,
  currency: PurchaseCurrency,
  exchangeRate: number,
): number {
  const amountCents = Math.round(amount * 100);
  if (currency === "BOB") return amountCents;
  return Math.round((amountCents * Math.round(exchangeRate * 100)) / 100);
}

export function convertCurrencyAmount(
  amount: number,
  from: PurchaseCurrency,
  to: PurchaseCurrency,
  exchangeRate: number,
): number {
  const amountCents = Math.round(amount * 100);
  if (from === to) return amountCents / 100;

  const rateCents = Math.round(exchangeRate * 100);
  const convertedCents =
    from === "BOB"
      ? Math.round((amountCents * 100) / rateCents)
      : Math.round((amountCents * rateCents) / 100);
  return convertedCents / 100;
}
