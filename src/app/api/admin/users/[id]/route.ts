import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber, serializeBigInt } from "@/lib/money";
import { normalizeVendorRole } from "@/lib/tier-mapper";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;

  // Check real main-app AccountUser first, then fallback to User (staff)
  const accountUser = await prisma.accountUser.findUnique({ where: { id } });

  if (accountUser) {
    const vendor = accountUser.primaryVendorId
      ? await prisma.vendor.findUnique({
          where: { id: accountUser.primaryVendorId },
          include: {
            MarketBoostListing: true,
            VendorKycSubmission: { orderBy: { submittedAt: "desc" } },
            PayoutWithdrawal: { orderBy: { createdAt: "desc" }, take: 10 },
            _count: { select: { Product: true, Order: true, Customer: true } },
          },
        })
      : null;

    let vendorGmvNaira = 0;
    if (vendor) {
      const orders = await prisma.order.findMany({
        where: {
          vendorId: vendor.id,
          status: { in: ["PAID", "PROCESSING", "OUT_FOR_DELIVERY", "FULFILLED", "DELIVERED"] },
        },
        select: { totalAmountKobo: true, amountPaidKobo: true },
      });
      const sumKobo = orders.reduce(
        (acc, o) => acc + (o.amountPaidKobo > 0n ? o.amountPaidKobo : o.totalAmountKobo),
        0n
      );
      vendorGmvNaira = koboToNairaNumber(sumKobo);
    }

    const now = new Date();
    return NextResponse.json(
      serializeBigInt({
        user: {
          id: accountUser.id,
          email: accountUser.email,
          phone: accountUser.phone ?? vendor?.whatsappPhone ?? "—",
          fullName: accountUser.fullName,
          businessName: vendor?.businessName ?? null,
          role: normalizeVendorRole(vendor?.role),
          isActive: !(accountUser.lockedUntil && accountUser.lockedUntil > now),
          isVerified:
            Boolean(accountUser.emailVerifiedAt) ||
            vendor?.verificationStatus === "VERIFIED",
          passwordStatus: accountUser.passwordHash ? "ENCRYPTED_SET" : "UNSET",
          lastLoginAt: accountUser.lastLoginAt,
          lastLoginIp: null,
          loginCount: accountUser.lastLoginAt ? 1 : 0,
          failedLoginAttempts: accountUser.failedLoginAttempts,
          whatsappNumber: vendor?.whatsappPhone ?? accountUser.phone,
          whatsappPhoneId: vendor?.whatsappPhoneId ?? null,
          wabaId: vendor?.wabaId ?? null,
          whatsappStatus: vendor?.whatsappPhoneId
            ? "CONNECTED"
            : vendor?.whatsappPhone
            ? "PENDING_SETUP"
            : "DISCONNECTED",
          lastWebhookAt: null,
          monnifyAccountRef: vendor?.monnifySubAccountCode ?? null,
          kycStatus: vendor?.verificationStatus ?? "UNVERIFIED",
          trustLevel: vendor?.verificationStatus === "VERIFIED" ? 1 : 0,
          createdAt: accountUser.createdAt,
        },
        vendor: vendor
          ? {
              id: vendor.id,
              slug: vendor.slug,
              businessName: vendor.businessName,
              role: vendor.role,
              baseCity: vendor.baseCity,
              baseState: vendor.baseState,
              cacNumber: vendor.cacNumber,
              tinNumber: vendor.tinNumber,
              instagramHandle: vendor.instagramHandle,
              copilotMode: vendor.copilotMode,
              copilotIdleSeconds: vendor.copilotIdleSeconds,
              reservationTtlMinutes: vendor.reservationTtlMinutes,
              verificationStatus: vendor.verificationStatus,
              verifiedAt: vendor.verifiedAt,
              settlementBankName: vendor.settlementBankName,
              settlementBankCode: vendor.settlementBankCode,
              settlementAccountNum: vendor.settlementAccountNum,
              settlementAccountName: vendor.settlementAccountName,
              monnifySubAccountCode: vendor.monnifySubAccountCode,
              marketBoostPublished: vendor.MarketBoostListing?.isPublished ?? false,
              marketBoostPlan: vendor.MarketBoostListing?.subscriptionPlan ?? null,
              counts: vendor._count,
              gmvNaira: vendorGmvNaira,
            }
          : null,
        kycSubmissions: vendor?.VendorKycSubmission ?? [],
        payouts: (vendor?.PayoutWithdrawal ?? []).map((p) => ({
          ...p,
          amountNaira: koboToNairaNumber(p.amountKobo),
          netAmountNaira: koboToNairaNumber(p.netAmountKobo),
        })),
        auditLogs: [],
      })
    );
  }

  // Fallback to internal staff / User table
  const row = await prisma.user.findUnique({
    where: { id },
    include: {
      impersonatedLogs: {
        orderBy: { createdAt: "desc" },
        take: 15,
        include: {
          admin: { select: { id: true, email: true, fullName: true } },
        },
      },
    },
  });

  if (!row) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const { passwordHash, impersonatedLogs, ...userSafe } = row;

  const vendor = await prisma.vendor.findFirst({
    where: {
      OR: [
        { whatsappPhone: row.phone },
        ...(row.whatsappPhoneId ? [{ whatsappPhoneId: row.whatsappPhoneId }] : []),
      ],
    },
    include: {
      MarketBoostListing: true,
      VendorKycSubmission: { orderBy: { submittedAt: "desc" } },
      PayoutWithdrawal: { orderBy: { createdAt: "desc" }, take: 10 },
      _count: { select: { Product: true, Order: true, Customer: true } },
    },
  });

  let vendorGmvNaira = 0;
  if (vendor) {
    const orders = await prisma.order.findMany({
      where: {
        vendorId: vendor.id,
        status: { in: ["PAID", "PROCESSING", "OUT_FOR_DELIVERY", "FULFILLED", "DELIVERED"] },
      },
      select: { totalAmountKobo: true, amountPaidKobo: true },
    });
    const sumKobo = orders.reduce(
      (acc, o) => acc + (o.amountPaidKobo > 0n ? o.amountPaidKobo : o.totalAmountKobo),
      0n
    );
    vendorGmvNaira = koboToNairaNumber(sumKobo);
  }

  return NextResponse.json(
    serializeBigInt({
      user: {
        ...userSafe,
        passwordStatus: passwordHash ? "ENCRYPTED_SET" : "UNSET",
      },
      vendor: vendor
        ? {
            id: vendor.id,
            slug: vendor.slug,
            businessName: vendor.businessName,
            role: vendor.role,
            baseCity: vendor.baseCity,
            baseState: vendor.baseState,
            cacNumber: vendor.cacNumber,
            tinNumber: vendor.tinNumber,
            instagramHandle: vendor.instagramHandle,
            copilotMode: vendor.copilotMode,
            copilotIdleSeconds: vendor.copilotIdleSeconds,
            reservationTtlMinutes: vendor.reservationTtlMinutes,
            verificationStatus: vendor.verificationStatus,
            verifiedAt: vendor.verifiedAt,
            settlementBankName: vendor.settlementBankName,
            settlementBankCode: vendor.settlementBankCode,
            settlementAccountNum: vendor.settlementAccountNum,
            settlementAccountName: vendor.settlementAccountName,
            monnifySubAccountCode: vendor.monnifySubAccountCode,
            marketBoostPublished: vendor.MarketBoostListing?.isPublished ?? false,
            marketBoostPlan: vendor.MarketBoostListing?.subscriptionPlan ?? null,
            counts: vendor._count,
            gmvNaira: vendorGmvNaira,
          }
        : null,
      kycSubmissions: vendor?.VendorKycSubmission ?? [],
      payouts: (vendor?.PayoutWithdrawal ?? []).map((p) => ({
        ...p,
        amountNaira: koboToNairaNumber(p.amountKobo),
        netAmountNaira: koboToNairaNumber(p.netAmountKobo),
      })),
      auditLogs: impersonatedLogs,
    })
  );
}
