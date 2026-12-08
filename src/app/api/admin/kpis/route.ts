import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber } from "@/lib/money";
import { normalizeSubscriptionTier, normalizeVendorRole } from "@/lib/tier-mapper";

function getStartDate(range: string | null): Date | undefined {
  const now = new Date();
  if (range === "today") {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  if (range === "7d") {
    return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  }
  if (range === "30d") {
    return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  }
  return undefined;
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const range = req.nextUrl.searchParams.get("range") ?? "all";
  const startDate = getStartDate(range);
  const dateFilter = startDate ? { gte: startDate } : undefined;

  const [
    accountUsers,
    vendors,
    marketBoostListings,
    totalProducts,
    inStockProducts,
    outOfStockProducts,
    mirroredCatalogCount,
    resellerProductListingCount,
    orders,
    paidTransactions,
    treasuryAgg,
    platformSetting,
  ] = await Promise.all([
    prisma.accountUser.findMany({
      select: { id: true, lockedUntil: true, primaryVendorId: true },
    }),
    prisma.vendor.findMany({
      select: { id: true, role: true },
    }),
    prisma.marketBoostListing.findMany({
      select: { id: true, isPublished: true, subscriptionPlan: true },
    }),
    prisma.product.count(),
    prisma.product.count({ where: { stockTotal: { gt: 0 }, isActive: true } }),
    prisma.product.count({ where: { stockTotal: { lte: 0 } } }),
    prisma.resellerCatalogMirror.count({ where: { status: "ACTIVE" } }),
    prisma.resellerProductListing.count({ where: { isActive: true } }),
    prisma.order.findMany({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      select: {
        id: true,
        status: true,
        escrowStatus: true,
        totalAmountKobo: true,
        amountPaidKobo: true,
        platformFeeKobo: true,
      },
    }),
    prisma.paymentTransaction.aggregate({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      _sum: { amountPaidKobo: true, settlementAmountKobo: true },
      _count: { id: true },
    }),
    prisma.treasuryConversion.aggregate({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      _sum: { ngnAmountKobo: true, usdtAmount: true },
      _count: { id: true },
    }),
    prisma.platformSetting.findUnique({ where: { id: "default" } }),
  ]);

  const now = new Date();
  const totalRegisteredUsers = accountUsers.length;
  const suspendedUsers = accountUsers.filter(
    (u) => u.lockedUntil && u.lockedUntil > now
  ).length;
  const activeUsers = totalRegisteredUsers - suspendedUsers;

  let totalVendors = 0;
  let totalDropshippers = 0;
  let hybridUsers = 0;
  for (const v of vendors) {
    const nr = normalizeVendorRole(v.role);
    if (nr === "DROPSHIPPER") totalDropshippers += 1;
    else if (nr === "HYBRID") hybridUsers += 1;
    else totalVendors += 1;
  }

  const tierMap: Record<string, number> = {
    RESELLER_5: 0,
    STANDARD_10: 0,
    GROWTH_15: 0,
    PRO_CONCIERGE_20: 0,
  };
  let activeMarketBoost = 0;
  for (const mb of marketBoostListings) {
    if (mb.isPublished) activeMarketBoost += 1;
    const normalized = normalizeSubscriptionTier(mb.subscriptionPlan);
    if (normalized) {
      tierMap[normalized] += 1;
    }
  }
  const totalActiveSubscribers = Object.values(tierMap).reduce((a, b) => a + b, 0);

  const paidStatuses = new Set([
    "PAID",
    "PROCESSING",
    "OUT_FOR_DELIVERY",
    "FULFILLED",
    "DELIVERED",
  ]);
  const pendingStatuses = new Set(["DRAFT", "PENDING_PAYMENT", "PARTIALLY_PAID"]);
  const packingStatuses = new Set(["PAID", "PROCESSING"]);
  const inTransitStatuses = new Set(["OUT_FOR_DELIVERY"]);
  const deliveredStatuses = new Set(["FULFILLED", "DELIVERED"]);
  const cancelledStatuses = new Set([
    "CANCELLED",
    "RETURN_TO_ORIGIN",
    "EXPIRED",
    "REFUNDED",
  ]);

  const feeBps = BigInt(platformSetting?.platformFeeBps ?? 150);

  let gmvKobo = 0n;
  let splitRevenueKobo = 0n;
  let escrowHeldKobo = 0n;
  let escrowHeldCount = 0;

  let pendingCount = 0;
  let paidPackingCount = 0;
  let inTransitCount = 0;
  let deliveredCount = 0;
  let cancelledCount = 0;

  for (const order of orders) {
    const paidBase =
      order.amountPaidKobo > 0n ? order.amountPaidKobo : order.totalAmountKobo;

    if (paidStatuses.has(order.status)) {
      gmvKobo += paidBase;
      splitRevenueKobo +=
        order.platformFeeKobo !== null
          ? order.platformFeeKobo
          : (paidBase * feeBps) / 10000n;
    }

    if (
      order.escrowStatus === "HELD" ||
      order.escrowStatus === "FROZEN_DISPUTE"
    ) {
      escrowHeldKobo += paidBase;
      escrowHeldCount += 1;
    }

    if (pendingStatuses.has(order.status)) pendingCount += 1;
    else if (packingStatuses.has(order.status)) paidPackingCount += 1;
    else if (inTransitStatuses.has(order.status)) inTransitCount += 1;
    else if (deliveredStatuses.has(order.status)) deliveredCount += 1;
    else if (cancelledStatuses.has(order.status)) cancelledCount += 1;
  }

  const txSumKobo = paidTransactions._sum.amountPaidKobo ?? 0n;
  const effectiveGmvKobo = gmvKobo > 0n ? gmvKobo : txSumKobo;

  const [subInvoiceAgg, recent14dOrders] = await Promise.all([
    prisma.subscriptionInvoice.aggregate({
      where: {
        status: "PAID",
        ...(dateFilter ? { paidAt: dateFilter } : {}),
      },
      _sum: { amountNgnKobo: true },
    }),
    prisma.order.findMany({
      where: {
        createdAt: { gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000) },
      },
      select: { createdAt: true, totalAmountKobo: true, amountPaidKobo: true, status: true },
    }),
  ]);

  const subscriptionRevenueKobo = subInvoiceAgg._sum.amountNgnKobo ?? 0n;
  const totalPlatformRevenueKobo = splitRevenueKobo + subscriptionRevenueKobo;

  // Build 14-day daily GMV & Orders time series
  const dailyMap = new Map<string, { date: string; gmvNaira: number; orders: number }>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, { date: key, gmvNaira: 0, orders: 0 });
  }
  for (const o of recent14dOrders) {
    const key = o.createdAt.toISOString().slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) {
      bucket.orders += 1;
      if (paidStatuses.has(o.status)) {
        const base = o.amountPaidKobo > 0n ? o.amountPaidKobo : o.totalAmountKobo;
        bucket.gmvNaira += koboToNairaNumber(base);
      }
    }
  }

  return NextResponse.json({
    range,
    timeSeries: Array.from(dailyMap.values()),
    ecosystem: {
      totalUsers: totalRegisteredUsers,
      activeUsers,
      suspendedUsers,
      totalVendors,
      totalDropshippers,
      hybridUsers,
      activeMarketBoostSubscribers: activeMarketBoost,
      totalActiveSubscribers,
      subscribersByTier: tierMap,
    },
    catalog: {
      totalProducts,
      inStockProducts,
      outOfStockProducts,
      mirroredListings: Math.max(resellerProductListingCount, mirroredCatalogCount),
      marketBoostPool: activeMarketBoost,
    },
    financials: {
      gmvNaira: koboToNairaNumber(effectiveGmvKobo),
      platformRevenueNaira: koboToNairaNumber(totalPlatformRevenueKobo),
      splitFeeRevenueNaira: koboToNairaNumber(splitRevenueKobo),
      subscriptionRevenueNaira: koboToNairaNumber(subscriptionRevenueKobo),
      escrowHeldNaira: koboToNairaNumber(escrowHeldKobo),
      escrowHeldCount,
      treasuryNgnConvertedNaira: koboToNairaNumber(
        treasuryAgg._sum.ngnAmountKobo ?? 0n
      ),
      treasuryUsdtTotal: treasuryAgg._sum.usdtAmount ?? 0,
      treasuryConversionCount: treasuryAgg._count.id,
      verifiedTransactionsCount: paidTransactions._count.id,
      platformFeeBps: platformSetting?.platformFeeBps ?? 150,
    },
    orders: {
      totalCreated: orders.length,
      pendingPayment: pendingCount,
      paidAndPacking: paidPackingCount,
      inTransit: inTransitCount,
      deliveredCompleted: deliveredCount,
      cancelledRto: cancelledCount,
    },
  });
}
