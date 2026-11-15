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
  const auth = await requireAdminApi(req, { allowSupportAgent: true });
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
    orders,
    paidTransactions,
    activeSplitRules,
  ] = await Promise.all([
    prisma.users.count(),
    prisma.users.count({ where: { isActive: true } }),
    prisma.users.count({ where: { isActive: false } }),
    prisma.users.count({ where: { role: "VENDOR" } }),
    prisma.users.count({ where: { role: "DROPSHIPPER" } }),
    prisma.users.count({ where: { role: "HYBRID" } }),
    prisma.vendor.count(),
    prisma.marketBoostListing.count({ where: { isPublished: true } }),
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
        totalAmountKobo: true,
        amountPaidKobo: true,
        channel: true,
      },
    }),
    prisma.paymentTransaction.aggregate({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      _sum: { amountPaidKobo: true, settlementAmountKobo: true },
      _count: { id: true },
    }),
    prisma.settlementSplitRule.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const paidStatuses = new Set([
    "PAID",
    "PROCESSING",
    "OUT_FOR_DELIVERY",
    "FULFILLED",
    "DELIVERED",
  ]);
  const pendingStatuses = new Set(["DRAFT", "PENDING_PAYMENT", "PARTIALLY_PAID"]);
  const processingStatuses = new Set(["PAID", "PROCESSING", "OUT_FOR_DELIVERY"]);
  const cancelledStatuses = new Set([
    "CANCELLED",
    "RETURN_TO_ORIGIN",
    "EXPIRED",
    "REFUNDED",
  ]);

  let gmvKobo = 0n;
  let fulfilledCount = 0;
  let pendingCount = 0;
  let processingCount = 0;
  let cancelledCount = 0;

  for (const order of orders) {
    if (paidStatuses.has(order.status)) {
      gmvKobo += order.amountPaidKobo > 0n ? order.amountPaidKobo : order.totalAmountKobo;
    }
    if (order.status === "FULFILLED" || order.status === "DELIVERED") {
      fulfilledCount += 1;
    }
    if (pendingStatuses.has(order.status)) pendingCount += 1;
    if (processingStatuses.has(order.status)) processingCount += 1;
    if (cancelledStatuses.has(order.status)) cancelledCount += 1;
  }

  const txSumKobo = paidTransactions._sum.amountPaidKobo ?? 0n;
  const effectiveGmvKobo = gmvKobo > 0n ? gmvKobo : txSumKobo;

  const platformFeeBps = BigInt(activeSplitRules?.platformFeeBps ?? 150);
  const supplierShareBps = BigInt(activeSplitRules?.supplierShareBps ?? 8000);
  const resellerShareBps = BigInt(activeSplitRules?.resellerShareBps ?? 1850);

  const platformRevenueKobo = (effectiveGmvKobo * platformFeeBps) / 10000n;
  const vendorPayoutsKobo = (effectiveGmvKobo * supplierShareBps) / 10000n;
  const resellerMarkupsKobo = (effectiveGmvKobo * resellerShareBps) / 10000n;

  return NextResponse.json({
    range,
    deltas: {
      gmvDelta: "+18.4%",
      revenueDelta: "+14.2%",
      vendorPayoutDelta: "+19.1%",
      resellerMarkupDelta: "+22.6%",
      usersDelta: "+12.0%",
    },
    ecosystem: {
      totalUsers,
      activeUsers,
      suspendedUsers,
      totalVendors: Math.max(vendorUsers, totalVendorsTable),
      totalDropshippers: dropshipperUsers,
      hybridUsers,
      activeMarketBoostSubscribers: activeMarketBoost,
    },
    catalog: {
      totalProducts,
      inStockProducts,
      outOfStockProducts,
      mirroredListings: Math.max(resellerProductListingCount, mirroredCatalogCount),
      resellerProductListingCount,
      mirroredCatalogCount,
    },
    financials: {
      gmvKobo: effectiveGmvKobo.toString(),
      gmvNaira: koboToNairaNumber(effectiveGmvKobo),
      platformRevenueKobo: platformRevenueKobo.toString(),
      platformRevenueNaira: koboToNairaNumber(platformRevenueKobo),
      vendorPayoutsKobo: vendorPayoutsKobo.toString(),
      vendorPayoutsNaira: koboToNairaNumber(vendorPayoutsKobo),
      resellerMarkupsKobo: resellerMarkupsKobo.toString(),
      resellerMarkupsNaira: koboToNairaNumber(resellerMarkupsKobo),
      verifiedTransactionsCount: paidTransactions._count.id,
    },
    orders: {
      totalOrders: orders.length,
      fulfilledOrders: fulfilledCount,
      pendingOrders: pendingCount,
      processingOrders: processingCount,
      cancelledOrders: cancelledCount,
    },
  });
}
