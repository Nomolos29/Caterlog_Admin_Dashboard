import { prisma } from "./prisma";
import type { UserRole } from "@prisma/client";

export interface ResolvedTargetUser {
  source: "ACCOUNT_USER" | "VENDOR_ONLY" | "LEGACY_USER";
  id: string;
  accountUserId: string | null;
  vendorId: string | null;
  legacyUserId: string | null;
  email: string;
  fullName: string;
  phone: string | null;
  businessName: string | null;
  role: UserRole;
  isActive: boolean;
  whatsappPhoneId: string | null;
  whatsappNumber: string | null;
  wabaId: string | null;
  trustLevel: number;
}

export function mapVendorRole(role: string | null | undefined): UserRole {
  const r = (role ?? "").toLowerCase();
  if (r === "vendor" || r === "supplier") return "VENDOR";
  if (r === "hybrid") return "HYBRID";
  return "DROPSHIPPER";
}

/**
 * Resolves any target ID (AccountUser.id, Vendor.id, or legacy User.id)
 * so admin mutations, impersonation, KYC, and WhatsApp pings never 404
 * on real platform merchants/dropshippers.
 */
export async function resolvePlatformOrStaffUser(
  id: string
): Promise<ResolvedTargetUser | null> {
  // 1. Check AccountUser (primary main-app merchant/reseller table)
  const accountUser = await prisma.accountUser.findUnique({ where: { id } });
  if (accountUser) {
    const vendor = accountUser.primaryVendorId
      ? await prisma.vendor.findUnique({ where: { id: accountUser.primaryVendorId } })
      : null;
    const isLocked =
      accountUser.lockedUntil !== null && accountUser.lockedUntil.getTime() > Date.now();
    return {
      source: "ACCOUNT_USER",
      id: accountUser.id,
      accountUserId: accountUser.id,
      vendorId: vendor?.id ?? null,
      legacyUserId: null,
      email: accountUser.email,
      fullName: accountUser.fullName,
      phone: accountUser.phone ?? vendor?.whatsappPhone ?? null,
      businessName: vendor?.businessName ?? null,
      role: mapVendorRole(vendor?.role),
      isActive: !isLocked,
      whatsappPhoneId: vendor?.whatsappPhoneId ?? null,
      whatsappNumber: vendor?.whatsappPhone ?? null,
      wabaId: vendor?.wabaId ?? null,
      trustLevel: vendor?.trustLevel ?? (vendor?.verificationStatus === "VERIFIED" ? 1 : 0),
    };
  }

  // 2. Check Vendor directly (e.g., from Channels or KYC queues where vendor.id is passed)
  const vendor = await prisma.vendor.findUnique({ where: { id } });
  if (vendor) {
    const owner = await prisma.accountUser.findFirst({
      where: { primaryVendorId: vendor.id },
    });
    const isLocked =
      owner?.lockedUntil !== null &&
      owner?.lockedUntil !== undefined &&
      owner.lockedUntil.getTime() > Date.now();
    return {
      source: owner ? "ACCOUNT_USER" : "VENDOR_ONLY",
      id: owner?.id ?? vendor.id,
      accountUserId: owner?.id ?? null,
      vendorId: vendor.id,
      legacyUserId: null,
      email: owner?.email ?? `${vendor.slug}@caterlog.app`,
      fullName: owner?.fullName ?? vendor.businessName,
      phone: owner?.phone ?? vendor.whatsappPhone ?? null,
      businessName: vendor.businessName,
      role: mapVendorRole(vendor.role),
      isActive: !isLocked,
      whatsappPhoneId: vendor.whatsappPhoneId ?? null,
      whatsappNumber: vendor.whatsappPhone ?? null,
      wabaId: vendor.wabaId ?? null,
      trustLevel: vendor.trustLevel ?? (vendor.verificationStatus === "VERIFIED" ? 1 : 0),
    };
  }

  // 3. Fallback to legacy User table (internal staff + legacy seeded records)
  const legacyUser = await prisma.user.findUnique({ where: { id } });
  if (legacyUser) {
    const linkedVendor =
      (legacyUser.whatsappPhoneId
        ? await prisma.vendor.findFirst({
            where: { whatsappPhoneId: legacyUser.whatsappPhoneId },
          })
        : null) ??
      (legacyUser.businessName
        ? await prisma.vendor.findFirst({
            where: {
              businessName: { equals: legacyUser.businessName, mode: "insensitive" },
            },
          })
        : null);

    return {
      source: "LEGACY_USER",
      id: legacyUser.id,
      accountUserId: null,
      vendorId: linkedVendor?.id ?? null,
      legacyUserId: legacyUser.id,
      email: legacyUser.email,
      fullName: legacyUser.fullName,
      phone: legacyUser.phone,
      businessName: legacyUser.businessName,
      role: legacyUser.role,
      isActive: legacyUser.isActive,
      whatsappPhoneId: legacyUser.whatsappPhoneId ?? linkedVendor?.whatsappPhoneId ?? null,
      whatsappNumber: legacyUser.whatsappNumber ?? linkedVendor?.whatsappPhone ?? null,
      wabaId: legacyUser.wabaId ?? linkedVendor?.wabaId ?? null,
      trustLevel: legacyUser.trustLevel,
    };
  }

  return null;
}

/**
 * Sends an in-app notification to a Vendor (visible in the main Caterlog app).
 */
export async function notifyVendor(params: {
  vendorId: string;
  category: string;
  title: string;
  message: string;
  linkText?: string;
  targetView?: string;
  targetRef?: string;
}) {
  try {
    const crypto = await import("node:crypto");
    await prisma.vendorNotification.create({
      data: {
        id: crypto.randomUUID(),
        vendorId: params.vendorId,
        notificationKey: `ADMIN_${params.category}_${Date.now()}_${Math.random()
          .toString(36)
          .slice(2, 7)}`,
        title: params.title,
        message: params.message,
        category: params.category,
        linkText: params.linkText ?? null,
        targetView: params.targetView ?? null,
        targetRef: params.targetRef ?? null,
      },
    });
  } catch {
    // Non-blocking notification failure should not roll back admin operations
  }
}
