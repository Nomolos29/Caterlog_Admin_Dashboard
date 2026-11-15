/**
 * Kobo-safe monetary helpers (₦1.00 = 100 kobo).
 * All financial fields in PostgreSQL are stored as BigInt kobo.
 */

export function koboToNairaNumber(kobo: bigint | number | string | null | undefined): number {
  if (kobo === null || kobo === undefined) return 0;
  return Number(BigInt(kobo)) / 100;
}

export function formatNairaFromKobo(kobo: bigint | number | string | null | undefined): string {
  const naira = koboToNairaNumber(kobo);
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(naira);
}

export function serializeBigInt<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (_key, v) => (typeof v === "bigint" ? v.toString() : v))
  ) as T;
}
