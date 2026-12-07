import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber } from "@/lib/money";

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
    totalUsers,
    activeUsers,
    suspendedUsers,
    vendorUsers,
    dropshipperUsers,
    hybridUsers,
    totalVendorsTable,
    activeMarketBoost,
    totalProducts,
    inStockProducts,
    outOfStockProducts,
    mirroredCatalogCount,
    resellerProductListingCount,
    subscribersByTier,
    subscriptionNgnSum,
    orders,
    paidTransactions,
    treasuryAgg,
    platformSetting,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { isActive: true } }),
    prisma.user.count({ where: { isActive: false } }),
    prisma.user.count({ where: { role: "VENDOR" } }),
    prisma.user.count({ where: { role: "DROPSHIPPER" } }),
    prisma.user.count({ where: { role: "HYBRID" } }),
    prisma.vendor.count(),
    prisma.marketBoostListing.count({ where: { isPublished: true } }),
    prisma.product.count(),
    prisma.product.count({ where: { stockTotal: { gt: 0 }, isActive: true } }),
    prisma.product.count({ where: { stockTotal: { lte: 0 } } }),
    prisma.resellerCatalogMirror.count({ where: { status: "ACTIVE" } }),
    prisma.resellerProductListing.count({ where: { isActive: true } }),
    prisma.user.groupBy({
      by: ["subscriptionTier"],
      where: { subscriptionStatus: "ACTIVE", subscriptionTier: { not: null } },
      _count: { _all: true },
    }),
    prisma.user.aggregate({
      where: { subscriptionStatus: "ACTIVE" },
      _sum: { subscriptionPaidNgnKobo: true },
    }),
    prisma.order.findMany({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      select: {
        id: true,
        status: true,
        escrowStatus: true,
        totalAmountKobo: true,
        amountPaidKobo: true,
        platformFeeKobo: true,
        vendorSplitKobo: true,
        resellerSplitKobo: true,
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
  const subRevenueKobo = subscriptionNgnSum._sum.subscriptionPaidNgnKobo ?? 0n;
  const totalPlatformRevenueKobo = splitRevenueKobo + subRevenueKobo;

  const tierMap: Record<string, number> = {
    RESELLER_5: 0,
    STANDARD_10: 0,
    GROWTH_15: 0,
    PRO_CONCIERGE_20: 0,
  };
  for (const row of subscribersByTier) {
    if (row.subscriptionTier && row.subscriptionTier in tierMap) {
      tierMap[row.subscriptionTier] = row._count._all;
    }
  }
  const totalActiveSubscribers = Object.values(tierMap).reduce((a, b) => a + b, 0);

  return NextResponse.json({
    range,
    ecosystem: {
      totalUsers,
      activeUsers,
      suspendedUsers,
      totalVendors: Math.max(vendorUsers, totalVendorsTable),
      totalDropshippers: dropshipperUsers,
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
      subscriptionRevenueNaira: koboToNairaNumber(subRevenueKobo),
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
