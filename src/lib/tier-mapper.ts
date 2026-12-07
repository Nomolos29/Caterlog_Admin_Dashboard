export type NormalizedTier =
  | "RESELLER_5"
  | "STANDARD_10"
  | "GROWTH_15"
  | "PRO_CONCIERGE_20";

export function normalizeSubscriptionTier(
  plan: string | null | undefined
): NormalizedTier | null {
  if (!plan) return null;
  const p = plan.trim().toUpperCase();
  if (p.includes("PRO") || p.includes("CONCIERGE") || p === "20") {
    return "PRO_CONCIERGE_20";
  }
  if (p.includes("GROWTH") || p === "15") {
    return "GROWTH_15";
  }
  if (p.includes("STANDARD") || p === "10") {
    return "STANDARD_10";
  }
  if (p.includes("STARTER") || p.includes("RESELLER") || p === "5") {
    return "RESELLER_5";
  }
  return null;
}

export function normalizeVendorRole(
  role: string | null | undefined
): "VENDOR" | "DROPSHIPPER" | "HYBRID" {
  const r = (role ?? "vendor").trim().toLowerCase();
  if (r === "reseller" || r === "dropshipper") return "DROPSHIPPER";
  if (r === "hybrid") return "HYBRID";
  return "VENDOR";
}
